mod archive;
use archive::Budget;
mod opportunity_filter;
use opportunity_filter::OpportunityFilter;
mod scan_queue;
use scan_queue::{ScanPermit, ScanQueue};
use lazy_static::lazy_static;
use std::collections::HashMap;
use std::fmt::Write as _;
use std::fs::{self, OpenOptions};
use std::io::{self, BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Mutex, MutexGuard};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const CACHE_DIR: &str = "/tmp/rbn_cache_rs";
const LIVE_DIR: &str = "/tmp/rbn_live_rs";
const BASE_URL: &str = "https://data.reversebeacon.net/rbn_history";
const MAX_DAYS: usize = 2;
const TIMEOUT_SECS: u64 = 90;
const MAX_CACHE_BYTES: u64 = 3 * 1024 * 1024 * 1024;
const MAX_CACHE_AGE_SECONDS: u64 = 60 * 60;
const MAX_SPOTS_PER_SIDE: usize = 100_000;
const MAX_CONNECTIONS: usize = 64;
const HEALTH_RESERVE: usize = 2;
const LIVE_PAGE_BYTES: u64 = 4 * 1024 * 1024;
const LIVE_PAGE_TIME: Duration = Duration::from_secs(1);
const LIVE_HISTORY_BYTES: u64 = 512 * 1024 * 1024;
const MAX_RECORD_BYTES: usize = 4096;
const MAX_HTTP_HEADER_BYTES: usize = 16 * 1024;
const HTTP_READ_DEADLINE: Duration = Duration::from_secs(5);
const HTTP_WRITE_DEADLINE: Duration = Duration::from_secs(30);

const TELNET_HOST: &str = "telnet.reversebeacon.net";
const TELNET_PORT: u16 = 7000;
const TELNET_LOGIN: &str = "S53M-17";
const TELNET_RECONNECT_SECS: u64 = 5;
const LIVE_FINALIZE_CHECK_SECS: u64 = 300;
const DEFAULT_LIVE_LIMIT: usize = 1_000;
const MAX_LIVE_LIMIT: usize = 5_000;
const DEFAULT_LIVE_LOOKBACK_SECONDS: u64 = 900;
const MAX_LIVE_LOOKBACK_SECONDS: u64 = 3_600;

lazy_static! {
    static ref SCAN_QUEUE: ScanQueue = ScanQueue::default();
    static ref CACHE_LOCK: Mutex<()> = Mutex::new(());
    static ref LIVE_LOCK: Mutex<()> = Mutex::new(());
}

#[derive(Clone)]
struct Spot {
    spotter: String,
    spotterRaw: String,
    dxCall: String,
    freqKHz: Option<f64>,
    band: String,
    mode: String,
    snr: Option<f64>,
    speed: Option<f64>,
    txMode: String,
    ts: Option<i64>,
}

struct DayError {
    day: String,
    error: String,
}

struct LiveBatch {
    since_ms: Option<i64>,
    day: String,
    next_offset: u64,
    spots: Vec<Spot>,
    has_more: bool,
    malformed: usize,
}

fn base_call(call: &str) -> String {
    let mut normalized = call.trim().to_uppercase();
    if normalized.is_empty() {
        return String::new();
    }
    if let Some(idx) = normalized.find('-') {
        normalized.truncate(idx);
    }
    let parts: Vec<&str> = normalized.split('/').collect();
    if parts.len() == 1 {
        return parts[0].to_string();
    }
    let mut best = "";
    for part in &parts {
        if part.is_empty() {
            continue;
        }
        if part.chars().any(|ch| ch.is_ascii_digit()) && part.len() > best.len() {
            best = part;
        }
    }
    if !best.is_empty() {
        return best.to_string();
    }
    parts[0].to_string()
}

// RBN uses -# on the live feed and one- or two-digit skimmer IDs in daily CSVs.
fn receiver_call(raw: &str) -> String {
    let call = raw.trim().to_ascii_uppercase();
    if let Some((station, suffix)) = call.rsplit_once('-') {
        if matches!(suffix, "#" | "U")
            || (!suffix.is_empty() && suffix.len() <= 2 && suffix.bytes().all(|byte| byte.is_ascii_digit()))
        {
            return station.to_string();
        }
    }
    call
}

fn archive_call_pattern<'a>(calls: impl Iterator<Item = &'a str>) -> String {
    let names = calls.map(regex_escape).collect::<Vec<_>>().join("|");
    format!(
        r"(?i)(^\s*(?:{})(?:-(?:#|U|[0-9]{{1,2}}))?\s*,|^(?:[^,]*,){{5}}\s*(?:{})\s*(?:,|$))",
        names, names
    )
}

fn is_valid_call(call: &str) -> bool {
    let len = call.len();
    if len < 3 || len > 20 {
        return false;
    }
    call.chars()
        .all(|ch| ch.is_ascii_uppercase() || ch.is_ascii_digit() || ch == '/' || ch == '-')
}

fn json_escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 8);
    for ch in value.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() => out.push_str(&format!("\\u{:04x}", c as u32)),
            _ => out.push(ch),
        }
    }
    out
}

fn json_string(value: &str) -> String {
    format!("\"{}\"", json_escape(value))
}

fn json_opt_f64(value: Option<f64>) -> String {
    match value {
        Some(num) if num.is_finite() => num.to_string(),
        _ => "null".to_string(),
    }
}

fn json_opt_i64(value: Option<i64>) -> String {
    match value {
        Some(num) => num.to_string(),
        None => "null".to_string(),
    }
}

fn append_spot_json(out: &mut String, spot: &Spot) {
    out.push('{');
    out.push_str("\"spotter\":");
    out.push_str(&json_string(&spot.spotter));
    out.push_str(",\"spotterRaw\":");
    out.push_str(&json_string(&spot.spotterRaw));
    out.push_str(",\"dxCall\":");
    out.push_str(&json_string(&spot.dxCall));
    out.push_str(",\"freqKHz\":");
    out.push_str(&json_opt_f64(spot.freqKHz));
    out.push_str(",\"band\":");
    out.push_str(&json_string(&spot.band));
    out.push_str(",\"mode\":");
    out.push_str(&json_string(&spot.mode));
    out.push_str(",\"snr\":");
    out.push_str(&json_opt_f64(spot.snr));
    out.push_str(",\"speed\":");
    out.push_str(&json_opt_f64(spot.speed));
    out.push_str(",\"txMode\":");
    out.push_str(&json_string(&spot.txMode));
    out.push_str(",\"ts\":");
    out.push_str(&json_opt_i64(spot.ts));
    out.push('}');
}

fn append_spots_json(out: &mut String, spots: &[Spot]) {
    out.push('[');
    for (idx, spot) in spots.iter().enumerate() {
        if idx > 0 {
            out.push(',');
        }
        append_spot_json(out, spot);
    }
    out.push(']');
}

fn errors_to_json(errors: &[DayError]) -> String {
    let mut out = String::from("[");
    for (idx, err) in errors.iter().enumerate() {
        if idx > 0 {
            out.push(',');
        }
        out.push_str("{\"day\":");
        out.push_str(&json_string(&err.day));
        out.push_str(",\"error\":");
        out.push_str(&json_string(&err.error));
        out.push('}');
    }
    out.push(']');
    out
}

fn ensure_cache_dir() -> io::Result<()> {
    fs::create_dir_all(CACHE_DIR)
}

fn ensure_live_dir() -> io::Result<()> {
    fs::create_dir_all(LIVE_DIR)
}

fn prune_cache(keep: Option<&Path>) {
    if ensure_cache_dir().is_err() {
        return;
    }
    let mut entries: Vec<(SystemTime, PathBuf, u64)> = Vec::new();
    let mut total: u64 = 0;
    let now = SystemTime::now();
    let keep_path = keep.and_then(|p| fs::canonicalize(p).ok());

    let dir = match fs::read_dir(CACHE_DIR) {
        Ok(dir) => dir,
        Err(_) => return,
    };
    for entry in dir.flatten() {
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) != Some("zip") {
            continue;
        }
        let meta = match fs::metadata(&path) {
            Ok(meta) => meta,
            Err(_) => continue,
        };
        let modified = meta.modified().unwrap_or(now);
        let age = now.duration_since(modified).unwrap_or(Duration::from_secs(0));
        let canonical = fs::canonicalize(&path).ok();
        if age.as_secs() > MAX_CACHE_AGE_SECONDS && canonical != keep_path {
            let _ = fs::remove_file(&path);
            continue;
        }
        total += meta.len();
        entries.push((modified, path, meta.len()));
    }
    if total <= MAX_CACHE_BYTES {
        return;
    }
    entries.sort_by_key(|(modified, _, _)| *modified);
    for (_, path, size) in entries {
        if total <= MAX_CACHE_BYTES {
            break;
        }
        let canonical = fs::canonicalize(&path).ok();
        if canonical == keep_path {
            continue;
        }
        if fs::remove_file(&path).is_ok() {
            total = total.saturating_sub(size);
        }
    }
}

// CACHE_LOCK serializes publication and verification. Limit the memo even when
// the cache is pruned or replaced externally.
fn verified_zip(path: &Path, day: &str, budget: &Budget) -> Result<bool, String> {
    lazy_static! {
        static ref VERIFIED: Mutex<HashMap<String, (u64, u64, i64, i64, u64)>> = Mutex::new(HashMap::new());
    }
    let metadata = fs::metadata(path).map_err(|e| e.to_string())?;
    if metadata.len() == 0 || metadata.len() > MAX_CACHE_BYTES {
        return Ok(false);
    }
    // A replacement may preserve both size and mtime. The Unix change time
    // also invalidates a successful check after in-place writes or rename.
    use std::os::unix::fs::MetadataExt;
    let stamp = (metadata.dev(), metadata.ino(), metadata.ctime(), metadata.ctime_nsec(), metadata.len());
    let mut verified = VERIFIED.lock().map_err(|_| "Archive verification lock poisoned")?;
    if verified.get(day) == Some(&stamp) {
        return Ok(true);
    }
    if !archive::validate(path, day, budget, false)? {
        return Ok(false);
    }
    if verified.len() >= 256 { verified.clear(); }
    verified.insert(day.to_string(), stamp);
    Ok(true)
}

fn fetch_zip(day: &str, budget: &Budget) -> Result<PathBuf, String> {
    ensure_cache_dir().map_err(|e| e.to_string())?;
    let path = PathBuf::from(CACHE_DIR).join(format!("{}.zip", day));
    prune_cache(Some(&path));
    if path.exists() && verified_zip(&path, day, budget)? {
        return Ok(path);
    }
    let url = format!("{}/{}.zip", BASE_URL, day);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::from_secs(0))
        .as_nanos();
    let tmp_path = PathBuf::from(CACHE_DIR).join(format!("{}.{}.part", day, nanos));
    let download = || -> Result<(), String> {
        let fetched = archive::run(Command::new("curl")
            .args(["-fL", "-sS", "--connect-timeout", "30", "--max-time"])
            .arg(TIMEOUT_SECS.to_string())
            .arg("--max-filesize").arg(MAX_CACHE_BYTES.to_string())
            .arg("-o").arg(&tmp_path).arg(&url), budget)?;
        if !fetched || !verified_zip(&tmp_path, day, budget)? {
            return Err("Archive fetch or validation failed".into());
        }
        fs::rename(&tmp_path, &path).map_err(|e| e.to_string())
    };
    if let Err(error) = download() {
        let _ = fs::remove_file(&tmp_path);
        return Err(error);
    }
    prune_cache(Some(&path));
    Ok(path)
}

fn is_leap(year: i32) -> bool {
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}

fn days_in_month(year: i32, month: i32) -> i32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap(year) {
                29
            } else {
                28
            }
        }
        _ => 0,
    }
}

fn days_since_epoch(year: i32, month: i32, day: i32) -> Option<i64> {
    if !(1970..=9999).contains(&year) || day < 1 || day > days_in_month(year, month) {
        return None;
    }
    let mut days: i64 = 0;
    for y in 1970..year {
        days += if is_leap(y) { 366 } else { 365 };
    }
    for m in 1..month {
        days += i64::from(days_in_month(year, m));
    }
    days += i64::from(day - 1);
    Some(days)
}

fn ymd_from_days_since_epoch(mut days: i64) -> Option<(i32, i32, i32)> {
    if days < 0 {
        return None;
    }
    let mut year: i32 = 1970;
    loop {
        let year_days = if is_leap(year) { 366 } else { 365 };
        if days >= i64::from(year_days) {
            days -= i64::from(year_days);
            year += 1;
            continue;
        }
        break;
    }

    let mut month: i32 = 1;
    loop {
        let dim = days_in_month(year, month);
        if dim <= 0 {
            return None;
        }
        if days >= i64::from(dim) {
            days -= i64::from(dim);
            month += 1;
            continue;
        }
        break;
    }

    let day = (days + 1) as i32;
    Some((year, month, day))
}

fn ts_millis_now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or(Duration::from_secs(0))
        .as_millis() as i64
}

fn utc_day_from_ts_ms(ts_ms: i64) -> Option<String> {
    let total_seconds = ts_ms.div_euclid(1000);
    let days = total_seconds.div_euclid(86_400);
    let (year, month, day) = ymd_from_days_since_epoch(days)?;
    Some(format!("{:04}{:02}{:02}", year, month, day))
}

fn current_utc_day() -> String {
    utc_day_from_ts_ms(ts_millis_now()).unwrap_or_else(|| "19700101".to_string())
}

fn yesterday_utc_day() -> String {
    let yesterday_ts = ts_millis_now().saturating_sub(86_400_000);
    utc_day_from_ts_ms(yesterday_ts).unwrap_or_else(|| "19700101".to_string())
}

fn parse_ts(date_str: &str) -> Option<i64> {
    let mut parts = date_str.split_whitespace();
    let date_part = parts.next()?;
    let time_part = parts.next()?;
    let date_bits: Vec<&str> = date_part.split('-').collect();
    let time_bits: Vec<&str> = time_part.split(':').collect();
    if date_bits.len() != 3 || time_bits.len() != 3 {
        return None;
    }
    let year: i32 = date_bits[0].parse().ok()?;
    let month: i32 = date_bits[1].parse().ok()?;
    let day: i32 = date_bits[2].parse().ok()?;
    let hour: i32 = time_bits[0].parse().ok()?;
    let minute: i32 = time_bits[1].parse().ok()?;
    let second: i32 = time_bits[2].parse().ok()?;
    if hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59 {
        return None;
    }
    let days = days_since_epoch(year, month, day)?;
    let total_seconds = days * 86_400 + i64::from(hour * 3600 + minute * 60 + second);
    Some(total_seconds * 1000)
}

fn parse_float(value: &str) -> Option<f64> {
    value.trim().parse::<f64>().ok().filter(|v| v.is_finite())
}

fn regex_escape(value: &str) -> String {
    let mut out = String::with_capacity(value.len() * 2);
    for ch in value.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
        } else {
            out.push('\\');
            out.push(ch);
        }
    }
    out
}

fn band_from_freq_khz(freq_khz: f64) -> String {
    if !freq_khz.is_finite() || freq_khz <= 0.0 {
        return String::new();
    }
    let mhz = freq_khz / 1000.0;
    if mhz >= 0.1357 && mhz < 0.1378 {
        return "2190M".to_string();
    }
    if mhz >= 0.472 && mhz < 0.479 {
        return "630M".to_string();
    }
    if mhz >= 0.5 && mhz < 0.51 {
        return "560M".to_string();
    }
    if mhz >= 1.8 && mhz < 2.0 {
        return "160M".to_string();
    }
    if mhz >= 3.4 && mhz < 4.0 {
        return "80M".to_string();
    }
    if mhz >= 5.0 && mhz < 5.5 {
        return "60M".to_string();
    }
    if mhz >= 6.9 && mhz < 7.5 {
        return "40M".to_string();
    }
    if mhz >= 10.0 && mhz < 10.2 {
        return "30M".to_string();
    }
    if mhz >= 13.9 && mhz < 15.0 {
        return "20M".to_string();
    }
    if mhz >= 18.0 && mhz < 18.2 {
        return "17M".to_string();
    }
    if mhz >= 20.8 && mhz < 22.0 {
        return "15M".to_string();
    }
    if mhz >= 24.8 && mhz < 25.0 {
        return "12M".to_string();
    }
    if mhz >= 27.9 && mhz < 29.8 {
        return "10M".to_string();
    }
    if mhz >= 50.0 && mhz < 54.0 {
        return "6M".to_string();
    }
    if mhz >= 70.0 && mhz < 71.0 {
        return "4M".to_string();
    }
    if mhz >= 144.0 && mhz < 148.0 {
        return "2M".to_string();
    }
    if mhz >= 222.0 && mhz < 225.0 {
        return "1.25M".to_string();
    }
    if mhz >= 420.0 && mhz < 450.0 {
        return "70CM".to_string();
    }
    if mhz >= 902.0 && mhz < 928.0 {
        return "33CM".to_string();
    }
    if mhz >= 1240.0 && mhz < 1300.0 {
        return "23CM".to_string();
    }
    if mhz >= 2300.0 && mhz < 2450.0 {
        return "13CM".to_string();
    }
    if mhz >= 3300.0 && mhz < 3500.0 {
        return "9CM".to_string();
    }
    if mhz >= 5650.0 && mhz < 5925.0 {
        return "6CM".to_string();
    }
    if mhz >= 10_000.0 && mhz < 10_500.0 {
        return "3CM".to_string();
    }
    if mhz >= 24_000.0 && mhz < 24_250.0 {
        return "1.25CM".to_string();
    }
    if mhz >= 47_000.0 && mhz < 47_200.0 {
        return "6MM".to_string();
    }
    if mhz >= 75_500.0 && mhz < 81_000.0 {
        return "4MM".to_string();
    }
    if mhz >= 122_000.0 && mhz < 123_000.0 {
        return "2.5MM".to_string();
    }
    if mhz >= 134_000.0 && mhz < 141_000.0 {
        return "2MM".to_string();
    }
    if mhz >= 241_000.0 && mhz < 250_000.0 {
        return "1MM".to_string();
    }
    String::new()
}

fn scan_day(
    budget: &Budget,
    day: &str,
    call: &str,
    cap_of_us: usize,
    cap_by_us: usize,
) -> Result<(Vec<Spot>, Vec<Spot>, usize, usize, usize, bool, bool), String> {
    let pattern = archive_call_pattern(std::iter::once(call));
    archive::scan(day, &pattern, budget, |reader| {
        collect_single(reader, parse_archive_spot, call, cap_of_us, cap_by_us)
    })
}

fn read_record(reader: &mut impl BufRead, line: &mut String) -> io::Result<usize> {
    line.clear();
    let bytes = reader.take((MAX_RECORD_BYTES + 1) as u64).read_line(line)?;
    if bytes > MAX_RECORD_BYTES {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "RBN record exceeds size limit"));
    }
    Ok(bytes)
}

fn records(mut reader: impl BufRead) -> impl Iterator<Item = io::Result<String>> {
    std::iter::from_fn(move || {
        let mut line = String::new();
        match read_record(&mut reader, &mut line) {
            Ok(0) => None,
            Ok(_) => Some(Ok(line)),
            Err(error) => Some(Err(error)),
        }
    })
}

fn parse_archive_spot(line: &str) -> Option<Spot> {
    let cols: Vec<_> = line.splitn(14, ',').collect();
    if cols.len() < 12 || line.starts_with("callsign,") {
        return None;
    }
    let spotter = receiver_call(cols[0]);
    let dx_call = cols[5].trim().to_uppercase();
    if spotter.is_empty() || dx_call.is_empty() {
        return None;
    }
    Some(Spot {
        spotter,
        spotterRaw: cols[0].trim().to_string(),
        dxCall: dx_call,
        freqKHz: parse_float(cols[3]),
        band: cols[4].trim().to_string(),
        mode: cols[8].trim().to_string(),
        snr: parse_float(cols[9]),
        speed: parse_float(cols[11]),
        txMode: cols.get(12).unwrap_or(&"").trim().to_string(),
        ts: parse_ts(cols[10].trim()),
    })
}

fn collect_single<R: BufRead>(
    reader: R,
    parse: fn(&str) -> Option<Spot>,
    call: &str,
    cap_of_us: usize,
    cap_by_us: usize,
) -> Result<(Vec<Spot>, Vec<Spot>, usize, usize, usize, bool, bool), String> {
    let (mut of_us, mut by_us) = (Vec::new(), Vec::new());
    let (mut total, mut total_of, mut total_by) = (0, 0, 0);
    for line in records(reader) {
        let Some(spot) = parse(&line.map_err(|err| err.to_string())?) else { continue };
        let of = spot.dxCall == call;
        let by = spot.spotter == call;
        if of || by { total += 1; }
        if of {
            total_of += 1;
            if of_us.len() < cap_of_us { of_us.push(spot.clone()); }
        }
        if by {
            total_by += 1;
            if by_us.len() < cap_by_us { by_us.push(spot); }
        }
    }
    Ok((of_us, by_us, total, total_of, total_by, total_of > cap_of_us, total_by > cap_by_us))
}

fn live_day_path(day: &str) -> PathBuf {
    PathBuf::from(LIVE_DIR).join(format!("{}.psv", day))
}

fn sanitize_live_field(value: &str) -> String {
    value
        .replace('|', "/")
        .replace('\n', " ")
        .replace('\r', " ")
        .trim()
        .to_string()
}

fn append_live_spot(spot: &Spot) -> Result<(), String> {
    let _guard = LIVE_LOCK.lock().map_err(|_| "Live shard lock poisoned".to_string())?;
    ensure_live_dir().map_err(|e| e.to_string())?;
    let ts = match spot.ts {
        Some(ts) => ts,
        None => return Ok(()),
    };
    let day = utc_day_from_ts_ms(ts).ok_or_else(|| "Invalid UTC day".to_string())?;
    let record = encode_live_record(spot, ts)?;
    let path = live_day_path(&day);
    let needs_header = match fs::metadata(&path) {
        Ok(meta) => meta.len() == 0,
        Err(_) => true,
    };

    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| e.to_string())?;

    if needs_header {
        writeln!(file, "ts|spotterRaw|dxCall|freqKHz|band|mode|snr").map_err(|e| e.to_string())?;
    }

    file.write_all(record.as_bytes()).map_err(|e| e.to_string())
}

fn encode_live_record(spot: &Spot, ts: i64) -> Result<String, String> {
    let freq = spot.freqKHz.map(|v| v.to_string()).unwrap_or_default();
    let snr = spot.snr.map(|v| v.to_string()).unwrap_or_default();
    let record = format!(
        "{}|{}|{}|{}|{}|{}|{}\n",
        ts,
        sanitize_live_field(&spot.spotterRaw),
        sanitize_live_field(&spot.dxCall),
        sanitize_live_field(&freq),
        sanitize_live_field(&spot.band),
        sanitize_live_field(&spot.mode),
        sanitize_live_field(&snr),
    );
    // The timestamp, inferred band and expanded numbers can make a stored
    // row longer than its source. Never append a row our readers reject.
    if record.len() > MAX_RECORD_BYTES {
        return Err("Encoded live record exceeds size limit".into());
    }
    Ok(record)
}

fn parse_live_record(line: &str) -> Option<Spot> {
    if line.is_empty() || line.starts_with("ts|") {
        return None;
    }
    let cols: Vec<&str> = line.trim_end().split('|').collect();
    if cols.len() < 7 {
        return None;
    }

    let ts = cols[0].trim().parse::<i64>().ok()?;
    let spotter_raw = cols[1].trim().to_string();
    let dx_call = cols[2].trim().to_uppercase();
    let freq_khz = parse_float(cols[3]);
    let mut band = cols[4].trim().to_uppercase();
    let mode = cols[5].trim().to_uppercase();
    let snr = parse_float(cols[6]);

    if spotter_raw.is_empty() || dx_call.is_empty() {
        return None;
    }
    let spotter = receiver_call(&spotter_raw);
    if spotter.is_empty() {
        return None;
    }
    if band.is_empty() {
        if let Some(freq) = freq_khz {
            band = band_from_freq_khz(freq);
        }
    }

    Some(Spot {
        spotter,
        spotterRaw: spotter_raw,
        dxCall: dx_call,
        freqKHz: freq_khz,
        band,
        mode: mode.clone(),
        snr,
        speed: None,
        txMode: mode,
        ts: Some(ts),
    })
}

fn parse_live_cursor(value: &str) -> Option<(String, u64, Option<i64>)> {
    let mut parts = value.split(':');
    let day = parts.next()?.trim();
    let offset = parts.next()?.trim().parse::<u64>().ok()?;
    if !valid_day(day) {
        return None;
    }
    let cutoff = match parts.next() {
        Some(value) => Some(value.parse::<i64>().ok().filter(|n| *n >= 0)?),
        None => None,
    };
    if parts.next().is_some() { return None; }
    Some((day.to_string(), offset, cutoff))
}

fn scan_live_cursor(
    path: &Path,
    day: &str,
    offset: u64,
    since_ms: Option<i64>,
    band_filter: Option<&str>,
    limit: usize,
) -> Result<LiveBatch, String> {
    let (mut file, file_len) = match live_snapshot(path) {
        Ok(snapshot) => snapshot,
        Err(err) if err.kind() == io::ErrorKind::NotFound => {
            return Ok(LiveBatch {
                day: day.to_string(), next_offset: 0, spots: Vec::new(), since_ms: None,
                has_more: false, malformed: 0,
            });
        }
        Err(err) => return Err(err.to_string()),
    };
    if offset > file_len {
        return Err("Cursor offset exceeds live shard size".to_string());
    }
    file.seek(SeekFrom::Start(offset)).map_err(|e| e.to_string())?;
    let mut reader = BufReader::new(file.take(file_len - offset));

    let normalized_band = band_filter.map(|value| value.trim().to_uppercase());
    let mut spots = Vec::new();
    let mut malformed = 0usize;
    let mut line = String::new();
    let mut next_offset = offset;

    let deadline = Instant::now() + LIVE_PAGE_TIME;
    while spots.len() < limit {
        if next_offset > offset && (next_offset - offset >= LIVE_PAGE_BYTES || Instant::now() >= deadline) {
            break;
        }
        let read = read_record(&mut reader, &mut line).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        next_offset += read as u64;
        if line.starts_with("ts|") || line.trim().is_empty() {
            continue;
        }
        let spot = match parse_live_record(&line) {
            Some(spot) => spot,
            None => {
                malformed += 1;
                continue;
            }
        };
        if let Some(cutoff) = since_ms {
            if spot.ts.unwrap_or(0) < cutoff {
                continue;
            }
        }
        if let Some(ref wanted_band) = normalized_band {
            if !wanted_band.is_empty() && spot.band != *wanted_band {
                continue;
            }
        }
        spots.push(spot);
    }

    Ok(LiveBatch {
        since_ms: since_ms.filter(|_| next_offset < file_len),
        day: day.to_string(),
        next_offset,
        spots,
        has_more: next_offset < file_len,
        malformed,
    })
}

fn live_batch_to_json(batch: &LiveBatch, reset: bool) -> String {
    let mut cursor = format!("{}:{}", batch.day, batch.next_offset);
    if let Some(cutoff) = batch.since_ms {
        cursor.push_str(&format!(":{cutoff}"));
    }
    let mut out = String::from("{");
    out.push_str("\"cursor\":");
    out.push_str(&json_string(&cursor));
    out.push_str(",\"reset\":");
    out.push_str(if reset { "true" } else { "false" });
    out.push_str(",\"hasMore\":");
    out.push_str(if batch.has_more { "true" } else { "false" });
    out.push_str(",\"malformed\":");
    out.push_str(&batch.malformed.to_string());
    out.push_str(",\"spots\":");
    append_spots_json(&mut out, &batch.spots);
    out.push('}');
    out
}

fn scan_live_day(
    budget: &Budget,
    day: &str,
    call: &str,
    cap_of_us: usize,
    cap_by_us: usize,
) -> Result<(Vec<Spot>, Vec<Spot>, usize, usize, usize, bool, bool), String> {
    collect_single(live_reader(&live_day_path(day), budget)?, parse_live_record, call, cap_of_us, cap_by_us)
}

// Snapshot the append-only shard between writes. Never hold the ingest lock while scanning.
fn live_snapshot(path: &Path) -> io::Result<(fs::File, u64)> {
    let _guard = LIVE_LOCK.lock().map_err(|_| io::Error::other("Live shard lock poisoned"))?;
    let file = fs::File::open(path)?;
    let len = file.metadata()?.len();
    Ok((file, len))
}

struct HistoryReader<'a> {
    input: io::Take<fs::File>,
    budget: &'a Budget<'a>,
}

impl Read for HistoryReader<'_> {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        self.budget.check().map_err(io::Error::other)?;
        self.input.read(buf)
    }
}

fn live_reader<'a>(path: &Path, budget: &'a Budget<'a>) -> Result<BufReader<HistoryReader<'a>>, String> {
    let (file, len) = live_snapshot(path).map_err(|e| format!("Live shard unavailable: {e}"))?;
    if len > LIVE_HISTORY_BYTES {
        return Err("Live shard exceeds history scan limit".into());
    }
    Ok(BufReader::new(HistoryReader { input: file.take(len), budget }))
}

fn parse_telnet_spot_line(line: &str, ts_ms: i64) -> Option<Spot> {
    let trimmed = line.trim();
    if !trimmed.starts_with("DX de ") {
        return None;
    }

    let parts: Vec<&str> = trimmed.split_whitespace().collect();
    if parts.len() < 8 || parts[0] != "DX" || parts[1] != "de" {
        return None;
    }

    let spotter_raw = parts[2].trim_end_matches(':').trim();
    let spotter = receiver_call(spotter_raw);
    if spotter.is_empty() {
        return None;
    }

    let freq_khz = parts[3].trim().parse::<f64>().ok()?;
    let dx_call = parts[4].trim().to_uppercase();
    if dx_call.is_empty() {
        return None;
    }

    let mode = parts[5].trim().to_uppercase();
    let snr = parts[6].trim().parse::<f64>().ok();
    let band = band_from_freq_khz(freq_khz);

    Some(Spot {
        spotter,
        spotterRaw: spotter_raw.to_string(),
        dxCall: dx_call,
        freqKHz: Some(freq_khz),
        band,
        mode: mode.clone(),
        snr,
        speed: None,
        txMode: mode,
        ts: Some(ts_ms),
    })
}

fn send_telnet_login(writer: &mut TcpStream) -> Result<(), String> {
    let mut login = String::from(TELNET_LOGIN);
    login.push('\n');
    writer
        .write_all(login.as_bytes())
        .and_then(|_| writer.flush())
        .map_err(|e| e.to_string())
}

fn run_telnet_ingest_session() -> Result<(), String> {
    ensure_live_dir().map_err(|e| e.to_string())?;
    let addr = format!("{}:{}", TELNET_HOST, TELNET_PORT);
    let stream = TcpStream::connect(&addr).map_err(|e| e.to_string())?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(300)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));

    let mut writer = stream.try_clone().map_err(|e| e.to_string())?;
    send_telnet_login(&mut writer)?;

    let mut reader = BufReader::new(stream);
    let mut line = String::new();

    loop {
        let read = read_record(&mut reader, &mut line).map_err(|e| e.to_string())?;
        if read == 0 {
            return Err("telnet stream closed".to_string());
        }

        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }

        if trimmed.contains("Please enter your call") {
            let _ = send_telnet_login(&mut writer);
            continue;
        }

        if let Some(spot) = parse_telnet_spot_line(trimmed, ts_millis_now()) {
            if let Err(err) = append_live_spot(&spot) {
                eprintln!("rbn-live append error: {}", err);
            }
        }
    }
}

fn start_telnet_ingest_thread() {
    thread::spawn(|| loop {
        if let Err(err) = run_telnet_ingest_session() {
            eprintln!("rbn-live ingest disconnected: {}", err);
        }
        thread::sleep(Duration::from_secs(TELNET_RECONNECT_SECS));
    });
}

fn maybe_finalize_yesterday_live() {
    let day = yesterday_utc_day();
    let live_path = live_day_path(&day);
    if !live_path.exists() {
        return;
    }

    let _guard = match CACHE_LOCK.try_lock() {
        Ok(guard) => guard,
        Err(_) => return,
    };
    let budget = Budget::new(None, Instant::now());
    let Ok(zip) = fetch_zip(&day, &budget) else { return };
    match finalize_live(&live_path, &zip, &day, &budget) {
        Ok(true) => eprintln!("rbn-live finalized {} and removed live shard", day),
        Ok(false) => eprintln!("rbn-live retaining {} pending a verified row count", day),
        Err(err) => eprintln!("rbn-live finalize failed for {}: {}", day, err),
    }
}

// Destructive cleanup requires a fresh check and a matching upstream row count,
// even when the file has already passed ordinary cache validation.
fn finalize_live(live: &Path, zip: &Path, day: &str, budget: &Budget) -> Result<bool, String> {
    if !archive::validate(zip, day, budget, true)? {
        return Ok(false);
    }
    fs::remove_file(live).map_err(|e| e.to_string())?;
    Ok(true)
}

fn start_live_finalize_thread() {
    thread::spawn(|| loop {
        maybe_finalize_yesterday_live();
        thread::sleep(Duration::from_secs(LIVE_FINALIZE_CHECK_SECS));
    });
}

fn percent_decode(value: &str) -> Option<String> {
    let mut bytes = value.bytes();
    let mut out = Vec::with_capacity(value.len());
    while let Some(byte) = bytes.next() {
        out.push(match byte {
            b'%' => {
                let hi = (bytes.next()? as char).to_digit(16)?;
                let lo = (bytes.next()? as char).to_digit(16)?;
                (hi * 16 + lo) as u8
            }
            b'+' => b' ',
            other => other,
        });
    }
    String::from_utf8(out).ok()
}

fn parse_query(url: &str) -> Option<(String, HashMap<String, String>)> {
    let (path, query) = url.split_once('?').unwrap_or((url, ""));
    let mut params = HashMap::new();
    for pair in query.split('&').filter(|pair| !pair.is_empty()) {
        let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
        params.entry(percent_decode(key)?).or_insert(percent_decode(value)?);
    }
    Some((path.to_string(), params))
}

fn valid_day(day: &str) -> bool {
    if day.len() != 8 || !day.bytes().all(|byte| byte.is_ascii_digit()) {
        return false;
    }
    let year = day[..4].parse::<i32>().unwrap_or(0);
    let month = day[4..6].parse::<i32>().unwrap_or(0);
    let date = day[6..].parse::<i32>().unwrap_or(0);
    year >= 1970 && (1..=days_in_month(year, month)).contains(&date)
}

fn request_days(params: &HashMap<String, String>) -> Result<Vec<String>, &'static str> {
    let input = params.get("days").or_else(|| params.get("date")).ok_or("Missing days")?;
    let mut days = Vec::new();
    for day in input.split(',').map(str::trim) {
        if !valid_day(day) {
            return Err("Invalid date");
        }
        if !days.iter().any(|existing| existing == day) {
            if days.len() >= MAX_DAYS {
                return Err("Too many days (max 2)");
            }
            days.push(day.to_owned());
        }
    }
    Ok(days)
}

fn remaining_time(deadline: Instant) -> io::Result<Duration> {
    deadline.checked_duration_since(Instant::now())
        .filter(|remaining| !remaining.is_zero())
        .ok_or_else(|| io::Error::new(io::ErrorKind::TimedOut, "HTTP deadline exceeded"))
}

struct HttpResponseWriter<'a> {
    stream: &'a mut TcpStream,
    deadline: Instant,
}

impl<'a> HttpResponseWriter<'a> {
    fn new(stream: &'a mut TcpStream) -> Self {
        Self { stream, deadline: Instant::now() + HTTP_WRITE_DEADLINE }
    }
}

impl Write for HttpResponseWriter<'_> {
    fn write(&mut self, data: &[u8]) -> io::Result<usize> {
        self.stream.set_write_timeout(Some(remaining_time(self.deadline)?))?;
        self.stream.write(data)
    }

    fn flush(&mut self) -> io::Result<()> {
        self.stream.flush()
    }
}

fn send_response(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    content_type: &str,
    body: &str,
    items: Option<usize>,
) {
    let body_bytes = body.as_bytes();
    let mut header = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n",
        status,
        reason,
        content_type,
        body_bytes.len()
    );
    if let Some(n) = items {
        header.push_str(&format!("X-SH6-Items: {}\r\n", n));
    }
    header.push_str("\r\n");
    let mut writer = HttpResponseWriter::new(stream);
    if writer.write_all(header.as_bytes()).is_ok() {
        let _ = writer.write_all(body_bytes);
    }
}

fn respond_json(stream: &mut TcpStream, status: u16, reason: &str, body: &str) {
    send_response(stream, status, reason, "application/json", body, None);
}

fn respond_json_items(stream: &mut TcpStream, status: u16, reason: &str, body: &str, items: usize) {
    send_response(stream, status, reason, "application/json", body, Some(items));
}

fn respond_text(stream: &mut TcpStream, status: u16, reason: &str, body: &str) {
    send_response(stream, status, reason, "text/plain", body, None);
}

fn parse_live_number(
    params: &HashMap<String, String>,
    name: &str,
    default: u64,
    maximum: u64,
) -> Result<u64, String> {
    let value = match params.get(name) {
        Some(value) if !value.trim().is_empty() => value,
        _ => return Ok(default),
    };
    let parsed = value
        .trim()
        .parse::<u64>()
        .map_err(|_| format!("Invalid {}", name))?;
    if parsed > maximum {
        return Err(format!("{} exceeds maximum {}", name, maximum));
    }
    Ok(parsed)
}

fn handle_live_request(params: &HashMap<String, String>, stream: &mut TcpStream) {
    let limit = match parse_live_number(
        params,
        "limit",
        DEFAULT_LIVE_LIMIT as u64,
        MAX_LIVE_LIMIT as u64,
    ) {
        Ok(0) => {
            respond_json(stream, 400, "Bad Request", r#"{"error":"limit must be positive"}"#);
            return;
        }
        Ok(value) => value as usize,
        Err(error) => {
            respond_json(
                stream,
                400,
                "Bad Request",
                &format!(r#"{{"error":{}}}"#, json_string(&error)),
            );
            return;
        }
    };
    let lookback_seconds = match parse_live_number(
        params,
        "lookbackSeconds",
        DEFAULT_LIVE_LOOKBACK_SECONDS,
        MAX_LIVE_LOOKBACK_SECONDS,
    ) {
        Ok(value) => value,
        Err(error) => {
            respond_json(
                stream,
                400,
                "Bad Request",
                &format!(r#"{{"error":{}}}"#, json_string(&error)),
            );
            return;
        }
    };
    let band = params.get("band").map(|value| value.trim().to_uppercase());
    if let Some(ref value) = band {
        if value.len() > 8 || !value.chars().all(|ch| ch.is_ascii_alphanumeric()) {
            respond_json(stream, 400, "Bad Request", r#"{"error":"Invalid band"}"#);
            return;
        }
    }

    let now_ms = ts_millis_now();
    let today = current_utc_day();
    let cursor_param = params.get("cursor").map(|value| value.trim()).filter(|value| !value.is_empty());
    let mut reset = false;
    let (mut day, mut offset, mut since_ms) = match cursor_param {
        Some(value) => match parse_live_cursor(value) {
            Some(cursor) => cursor,
            None => {
                respond_json(stream, 400, "Bad Request", r#"{"error":"Invalid cursor"}"#);
                return;
            }
        },
        None => (
            today.clone(),
            0,
            Some(now_ms.saturating_sub((lookback_seconds as i64).saturating_mul(1000))),
        ),
    };

    let requested_path = live_day_path(&day);
    if day != today && !requested_path.exists() {
        day = today.clone();
        offset = 0;
        since_ms = Some(now_ms.saturating_sub((lookback_seconds as i64).saturating_mul(1000)));
        reset = true;
    }

    let mut batch = match scan_live_cursor(
        &live_day_path(&day),
        &day,
        offset,
        since_ms,
        band.as_deref(),
        limit,
    ) {
        Ok(batch) => batch,
        Err(_) if cursor_param.is_some() => {
            day = today.clone();
            reset = true;
            match scan_live_cursor(
                &live_day_path(&day),
                &day,
                0,
                Some(now_ms.saturating_sub((lookback_seconds as i64).saturating_mul(1000))),
                band.as_deref(),
                limit,
            ) {
                Ok(batch) => batch,
                Err(error) => {
                    respond_json(
                        stream,
                        503,
                        "Service Unavailable",
                        &format!(r#"{{"error":{}}}"#, json_string(&error)),
                    );
                    return;
                }
            }
        }
        Err(error) => {
            respond_json(
                stream,
                503,
                "Service Unavailable",
                &format!(r#"{{"error":{}}}"#, json_string(&error)),
            );
            return;
        }
    };

    if batch.day != today && !batch.has_more {
        batch.day = today;
        batch.next_offset = 0;
        batch.has_more = true;
    }
    let body = live_batch_to_json(&batch, reset);
    respond_json_items(stream, 200, "OK", &body, batch.spots.len());
}

fn try_history_lock<'a>(lock: &'a Mutex<()>, stream: &mut TcpStream) -> Option<MutexGuard<'a, ()>> {
    match lock.try_lock() {
        Ok(guard) => Some(guard),
        Err(_) => {
            respond_json(
                stream,
                503,
                "Service Unavailable",
                r#"{"error":"Historical RBN service is busy"}"#,
            );
            None
        }
    }
}

fn handle_archive_request(day: &str, stream: &mut TcpStream) {
    if !valid_day(day) {
        respond_json(stream, 400, "Bad Request", r#"{"error":"Invalid date"}"#);
        return;
    }
    if day >= current_utc_day().as_str() {
        respond_json(stream, 404, "Not Found", r#"{"error":"Daily archive is not available yet"}"#);
        return;
    }

    // Keep the cache entry protected until the file is open. Streaming an
    // open file still works if a later cache prune unlinks it.
    let archive = {
        let _guard = match try_history_lock(&CACHE_LOCK, stream) {
            Some(guard) => guard,
            None => return,
        };
        fetch_zip(day, &Budget::new(Some(stream), Instant::now())).and_then(|path| fs::File::open(path).map_err(|err| err.to_string()))
    };
    let (mut archive, length) = match archive.and_then(|file| {
        let length = file.metadata().map_err(|err| err.to_string())?.len();
        Ok((file, length))
    }) {
        Ok(archive) => archive,
        Err(_) => {
            respond_json(stream, 502, "Bad Gateway", r#"{"error":"Could not retrieve daily archive"}"#);
            return;
        }
    };

    let header = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: application/zip\r\nContent-Length: {length}\r\n\
         Content-Disposition: attachment; filename=\"{day}.zip\"\r\n\
         Cache-Control: public, max-age=86400\r\nConnection: close\r\n\r\n"
    );
    // Allow a progressing archive transfer to take longer than a JSON response.
    if stream.set_write_timeout(Some(HTTP_WRITE_DEADLINE)).is_ok()
        && stream.write_all(header.as_bytes()).is_ok()
    {
        let _ = io::copy(&mut archive, stream);
    }
}

// A two-day scan takes about eight seconds on the production two-vCPU host.
const SCAN_WAITERS: usize = 2;
const SCAN_WAIT: Duration = Duration::from_secs(15);

fn acquire_scan(stream: &mut TcpStream) -> Option<ScanPermit<'static>> {
    let permit = SCAN_QUEUE.acquire_while(SCAN_WAITERS, SCAN_WAIT, || {
        matches!(stream.take_error(), Ok(None))
    });
    if permit.is_none() {
        respond_json(stream, 503, "Service Unavailable", r#"{"error":"Historical RBN service is busy"}"#);
    }
    permit
}

fn handle_request(method: &str, url: &str, stream: &mut TcpStream) {
    if method != "GET" {
        respond_text(stream, 405, "Method Not Allowed", "method not allowed");
        return;
    }
    let Some((path, params)) = parse_query(url) else {
        respond_json(stream, 400, "Bad Request", r#"{"error":"Invalid query encoding"}"#);
        return;
    };
    if path == "/health" {
        respond_text(stream, 200, "OK", "ok");
        return;
    }
    if path == "/rbn/live" {
        handle_live_request(&params, stream);
        return;
    }
    if path != "/rbn" {
        respond_text(stream, 404, "Not Found", "not found");
        return;
    }

    if let Some(day) = params.get("archive") {
        handle_archive_request(day, stream);
        return;
    }

    if params.contains_key("calls") {
        handle_batch_request(&params, stream);
        return;
    }

    let call_raw = params
        .get("call")
        .cloned()
        .unwrap_or_default()
        .trim()
        .to_uppercase();
    if call_raw.is_empty() || !is_valid_call(&call_raw) {
        respond_json(stream, 400, "Bad Request", r#"{"error":"Invalid call"}"#);
        return;
    }

    if base_call(&call_raw).is_empty() {
        respond_json(stream, 400, "Bad Request", r#"{"error":"Invalid call"}"#);
        return;
    }

    let call = call_raw;
    let days = match request_days(&params) {
        Ok(days) => days,
        Err(error) => {
            respond_json(stream, 400, "Bad Request", &format!(r#"{{"error":{}}}"#, json_string(error)));
            return;
        }
    };
    let mut of_us: Vec<Spot> = Vec::new();
    let mut by_us: Vec<Spot> = Vec::new();
    let mut total = 0usize;
    let mut total_of_us = 0usize;
    let mut total_by_us = 0usize;
    let mut truncated_of_us = false;
    let mut truncated_by_us = false;
    let mut errors: Vec<DayError> = Vec::new();

    let today_utc = current_utc_day();

    let start = Instant::now();
    let _guard = match acquire_scan(stream) {
        Some(guard) => guard,
        None => return,
    };
    let budget = Budget::new(Some(stream), start);
    for day in &days {
        let cap_of_us = MAX_SPOTS_PER_SIDE.saturating_sub(of_us.len());
        let cap_by_us = MAX_SPOTS_PER_SIDE.saturating_sub(by_us.len());

        let result = if let Err(error) = budget.check() {
            Err(error)
        } else if day == &today_utc {
            scan_live_day(&budget, day, &call, cap_of_us, cap_by_us)
        } else {
            scan_day(&budget, day, &call, cap_of_us, cap_by_us)
        };

        match result {
            Ok((day_of_us, day_by_us, day_total, day_total_of_us, day_total_by_us, trunc_of, trunc_by)) => {
                of_us.extend(day_of_us);
                by_us.extend(day_by_us);
                total += day_total;
                total_of_us += day_total_of_us;
                total_by_us += day_total_by_us;
                truncated_of_us = truncated_of_us || trunc_of;
                truncated_by_us = truncated_by_us || trunc_by;
            }
            Err(err) => {
                errors.push(DayError {
                    day: day.to_string(),
                    error: err,
                });
            }
        }
    }

    let mut body = String::from("{");
    body.push_str("\"call\":");
    body.push_str(&json_string(&call));
    body.push_str(",\"days\":[");
    for (idx, day) in days.iter().enumerate() {
        if idx > 0 {
            body.push(',');
        }
        body.push_str(&json_string(day));
    }
    body.push_str("],\"total\":");
    body.push_str(&total.to_string());
    body.push_str(",\"totalOfUs\":");
    body.push_str(&total_of_us.to_string());
    body.push_str(",\"totalByUs\":");
    body.push_str(&total_by_us.to_string());
    body.push_str(",\"capPerSide\":");
    body.push_str(&MAX_SPOTS_PER_SIDE.to_string());
    body.push_str(",\"truncatedOfUs\":");
    body.push_str(if truncated_of_us { "true" } else { "false" });
    body.push_str(",\"truncatedByUs\":");
    body.push_str(if truncated_by_us { "true" } else { "false" });
    body.push_str(",\"ofUsSpots\":");
    append_spots_json(&mut body, &of_us);
    body.push_str(",\"byUsSpots\":");
    append_spots_json(&mut body, &by_us);
    body.push_str(",\"errors\":");
    body.push_str(&errors_to_json(&errors));
    body.push('}');
    let items = of_us.len() + by_us.len();
    drop(of_us);
    drop(by_us);
    respond_json_items(stream, 200, "OK", &body, items);
}


const MAX_BATCH_CALLS: usize = 32;
const MAX_BATCH_SPOTS: usize = 100_000;

#[derive(Default)]
struct BatchCall {
    skip_by: bool,
    of_us: Vec<Spot>, by_us: Vec<Spot>, total: usize,
    total_of: usize, total_by: usize, trunc_of: bool, trunc_by: bool,
}

fn record_spotted_call(result: &mut BatchCall, spot: &Spot, stored: &mut usize) {
    result.total += 1;
    result.total_of += 1;
    if *stored < MAX_BATCH_SPOTS {
        result.of_us.push(spot.clone());
        *stored += 1;
    } else {
        result.trunc_of = true;
    }
}

fn record_batch_spot(filter: Option<&OpportunityFilter>, results: &mut HashMap<String, BatchCall>, spot: Spot, stored: &mut usize) {
    if let Some(selection) = filter {
        if let Some(result) = results.get_mut(&spot.dxCall) {
            if selection.accepts(&spot.dxCall, &spot) {
                record_spotted_call(result, &spot, stored);
            }
        }
        return;
    }
    let dx = spot.dxCall.clone();
    let rx = spot.spotter.clone();
    if let Some(result) = results.get_mut(&dx) {
        record_spotted_call(result, &spot, stored);
    }
    if let Some(result) = results.get_mut(&rx) {
        if rx != dx { result.total += 1; }
        result.total_by += 1;
        if result.skip_by { return; }
        if *stored < MAX_BATCH_SPOTS { result.by_us.push(spot); *stored += 1; }
        else { result.trunc_by = true; }
    }
}

fn collect_batch_csv<R: BufRead>(reader: R, filter: Option<&OpportunityFilter>, results: &mut HashMap<String, BatchCall>, stored: &mut usize) -> Result<(), String> {
    for line in records(reader) {
        let line = line.map_err(|e| e.to_string())?;
        let Some(spot) = parse_archive_spot(&line) else { continue };
        record_batch_spot(filter, results, spot, stored);
    }
    Ok(())
}

// A failed day must not publish partial rows or consume another day's budget.
fn commit_batch_day(
    results: &mut HashMap<String, BatchCall>,
    stored: &mut usize,
    scan: impl FnOnce(&mut HashMap<String, BatchCall>, &mut usize) -> Result<(), String>,
) -> Result<(), String> {
    let mut staged = results.iter().map(|(call, current)| {
        (call.clone(), BatchCall { skip_by: current.skip_by, ..BatchCall::default() })
    }).collect();
    let mut count = *stored;
    scan(&mut staged, &mut count)?;
    for (call, mut part) in staged {
        let result = results.get_mut(&call).expect("same batch calls");
        result.of_us.append(&mut part.of_us);
        result.by_us.append(&mut part.by_us);
        result.total += part.total;
        result.total_of += part.total_of;
        result.total_by += part.total_by;
        result.trunc_of |= part.trunc_of;
        result.trunc_by |= part.trunc_by;
    }
    *stored = count;
    Ok(())
}

fn scan_batch_day(budget: &Budget, day: &str, filter: Option<&OpportunityFilter>, results: &mut HashMap<String, BatchCall>, stored: &mut usize) -> Result<(), String> {
    if day == current_utc_day() {
        let reader = live_reader(&live_day_path(day), budget)?;
        for line in records(reader) {
            if let Some(spot) = parse_live_record(&line.map_err(|e| e.to_string())?) {
                record_batch_spot(filter, results, spot, stored);
            }
        }
        return Ok(());
    }
    let pattern = archive_call_pattern(results.keys().map(String::as_str));
    archive::scan(day, &pattern, budget, |reader| {
        collect_batch_csv(reader, filter, results, stored)
    })
}

fn parse_batch_calls(value: &str) -> Result<Vec<String>, String> {
    let mut calls = Vec::new();
    for raw in value.split(',') {
        let call=raw.trim().to_uppercase();
        if !is_valid_call(&call) || base_call(&call).is_empty() { return Err("Invalid callsign in calls".to_string()); }
        if !calls.contains(&call) { calls.push(call); }
        if calls.len()>MAX_BATCH_CALLS { return Err(format!("Too many calls (max {})",MAX_BATCH_CALLS)); }
    }
    Ok(calls)
}

fn append_batch_call_json(
    body: &mut String,
    call: &str,
    days_json: &str,
    result: &BatchCall,
    errors_json: &str,
    remaining: &mut usize,
) {
    // The output budget is shared across all requested stations.
    let of_len = result.of_us.len().min(*remaining);
    *remaining -= of_len;
    let by_len = result.by_us.len().min(*remaining);
    *remaining -= by_len;
    write!(
        body,
        r#"{{"call":{},"baseCall":{},"byUsIncluded":{},"days":[{}],"total":{},"totalOfUs":{},"totalByUs":{},"capPerSide":{},"truncatedOfUs":{},"truncatedByUs":{},"ofUsSpots":"#,
        json_string(call),
        json_string(&base_call(call)),
        !result.skip_by,
        days_json,
        result.total,
        result.total_of,
        result.total_by,
        MAX_BATCH_SPOTS,
        result.trunc_of || of_len < result.of_us.len(),
        result.trunc_by || by_len < result.by_us.len(),
    )
    .expect("writing to a String");
    append_spots_json(body, &result.of_us[..of_len]);
    body.push_str(",\"byUsSpots\":");
    append_spots_json(body, &result.by_us[..by_len]);
    body.push_str(",\"errors\":");
    body.push_str(errors_json);
    body.push('}');
}

fn handle_batch_request(params: &HashMap<String,String>, stream: &mut TcpStream) {
    let calls = match parse_batch_calls(params.get("calls").map(String::as_str).unwrap_or("")) {
        Ok(calls)=>calls, Err(error)=>{respond_json(stream,400,"Bad Request",&format!(r#"{{"error":{}}}"#,json_string(&error)));return;}
    };
    let days = match request_days(params) {
        Ok(days) => days,
        Err(error) => {
            respond_json(stream, 400, "Bad Request", &format!(r#"{{"error":{}}}"#, json_string(error)));
            return;
        }
    };
    let of_us_only=match params.get("ofUsOnly").map(String::as_str) {
        None|Some("0")|Some("false")=>false,Some("1")|Some("true")=>true,
        _=>{respond_json(stream,400,"Bad Request",r#"{"error":"Invalid ofUsOnly"}"#);return;}
    };
    let filter = match OpportunityFilter::parse(params, &calls, of_us_only) {
        Ok(filter) => filter,
        Err(error) => {
            respond_json(stream, 400, "Bad Request", &format!(r#"{{"error":{}}}"#, json_string(&error)));
            return;
        }
    };
    let mut results:HashMap<String,BatchCall>=calls.iter().map(|call|(call.clone(),BatchCall{skip_by:of_us_only,..BatchCall::default()})).collect();
    let mut errors=Vec::new(); let mut stored=0;
    let start = Instant::now();
    let _guard = match acquire_scan(stream) {
        Some(guard) => guard,
        None => return,
    };
    let budget = Budget::new(Some(stream), start);
    for day in &days {
        if let Err(error) = commit_batch_day(&mut results, &mut stored, |part, count| {
            budget.check()?;
            scan_batch_day(&budget, day, filter.as_ref(), part, count)
        }) {
            errors.push(DayError { day: day.clone(), error });
        }
    }
    let mut output_remaining = MAX_BATCH_SPOTS;
    let mut body = format!(
        r#"{{"batchVersion":1,"exactCallsigns":true,{}"maxCalls":{},"maxDays":{},"maxSpots":{},"results":["#,
        if filter.is_some() { r#""filterVersion":1,"# } else { "" },
        MAX_BATCH_CALLS, MAX_DAYS, MAX_BATCH_SPOTS,
    );
    let days_json = days.iter().map(|d| json_string(d)).collect::<Vec<_>>().join(",");
    let errors_json = errors_to_json(&errors);
    for (index, call) in calls.iter().enumerate() {
        if index != 0 {
            body.push(',');
        }
        append_batch_call_json(
            &mut body, call, &days_json, &results[call], &errors_json,
            &mut output_remaining,
        );
    }
    body.push_str("]}");
    drop(results);
    respond_json_items(stream, 200, "OK", &body, stored);
}

fn read_request_line(stream: &mut TcpStream, deadline: Instant) -> Option<(String, String)> {
    let mut buffer = [0u8; 4096];
    let mut data = Vec::new();
    loop {
        let remaining = MAX_HTTP_HEADER_BYTES - data.len();
        if remaining == 0 {
            return None;
        }
        stream.set_read_timeout(Some(remaining_time(deadline).ok()?)).ok()?;
        let chunk = remaining.min(buffer.len());
        let read = match stream.read(&mut buffer[..chunk]) {
            Ok(0) => return None,
            Ok(read) => read,
            Err(error) if error.kind() == io::ErrorKind::Interrupted => continue,
            Err(_) => return None,
        };
        let check_from = data.len().saturating_sub(3);
        data.extend_from_slice(&buffer[..read]);
        if data[check_from..].windows(4).any(|w| w == b"\r\n\r\n") {
            break;
        }
    }
    if data.is_empty() {
        return None;
    }
    let request_line = std::str::from_utf8(data.split(|&byte| byte == b'\r').next()?).ok()?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let url = parts.next().unwrap_or("").to_string();
    if method.is_empty() || url.is_empty() {
        return None;
    }
    Some((method, url))
}

fn handle_connection(mut stream: TcpStream, health_only: bool) {
    let timeout = if health_only { Duration::from_millis(500) } else { HTTP_READ_DEADLINE };
    if let Some((method, url)) = read_request_line(&mut stream, Instant::now() + timeout) {
        if health_only && url.split('?').next() != Some("/health") {
            respond_json(&mut stream, 503, "Service Unavailable", r#"{"error":"RBN service busy"}"#);
            return;
        }
        handle_request(&method, &url, &mut stream);
    } else {
        respond_text(&mut stream, 400, "Bad Request", "bad request");
    }
}

struct ConnectionPermit(&'static AtomicUsize);

impl ConnectionPermit {
    fn acquire(active: &'static AtomicUsize, cap: usize) -> Option<Self> {
        let previous = active.fetch_add(1, Ordering::Relaxed);
        // Dropping a refused permit immediately returns its counter slot.
        (previous < cap).then_some(Self(active))
    }
}

impl Drop for ConnectionPermit {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::Relaxed);
    }
}

fn main() {
    ensure_cache_dir().ok();
    ensure_live_dir().ok();
    if std::env::var("RBN_PROXY_DISABLE_INGEST").ok().as_deref() != Some("1") {
        start_telnet_ingest_thread();
        start_live_finalize_thread();
    }

    let listen_address = std::env::var("RBN_PROXY_LISTEN")
        .unwrap_or_else(|_| "127.0.0.1:8095".to_string());
    let listener = TcpListener::bind(&listen_address)
        .unwrap_or_else(|_| panic!("Failed to bind {}", listen_address));
    static ACTIVE: AtomicUsize = AtomicUsize::new(0);
    static PROBES: AtomicUsize = AtomicUsize::new(0);
    for incoming in listener.incoming() {
        let Ok(mut stream) = incoming else {
            thread::sleep(Duration::from_millis(50));
            continue;
        };
        let ordinary = ConnectionPermit::acquire(&ACTIVE, MAX_CONNECTIONS);
        let health_only = ordinary.is_none();
        let Some(permit) = ordinary.or_else(|| ConnectionPermit::acquire(&PROBES, HEALTH_RESERVE)) else {
            // The accept loop must not block behind an overloaded connection.
            if stream.set_nonblocking(true).is_ok() {
                let _ = stream.write_all(b"HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
            }
            continue;
        };
        if let Err(error) = thread::Builder::new().spawn(move || {
            let _permit = permit;
            handle_connection(stream, health_only);
        }) {
            eprintln!("rbn-proxy connection worker failed: {error}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static FIXTURE_SEQUENCE: AtomicU64 = AtomicU64::new(0);

    fn tcp_pair() -> (TcpStream, TcpStream) {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind test socket");
        let client = TcpStream::connect(listener.local_addr().unwrap()).expect("connect test socket");
        let (server, _) = listener.accept().expect("accept test socket");
        (client, server)
    }

    #[test]
    fn connection_capacity_returns_on_drop() {
        static ACTIVE: AtomicUsize = AtomicUsize::new(0);
        let mut permits: Vec<_> = (0..MAX_CONNECTIONS)
            .map(|_| ConnectionPermit::acquire(&ACTIVE, MAX_CONNECTIONS).unwrap()).collect();
        assert!(ConnectionPermit::acquire(&ACTIVE, MAX_CONNECTIONS).is_none());
        permits.pop();
        assert!(ConnectionPermit::acquire(&ACTIVE, MAX_CONNECTIONS).is_some());
        drop(permits);
        assert_eq!(ACTIVE.load(Ordering::Relaxed), 0);
    }

    #[test]
    fn record_size_is_bounded_even_without_a_newline() {
        let input = vec![b'x'; MAX_RECORD_BYTES * 3];
        let mut reader = &input[..];
        let mut line = String::new();
        assert_eq!(read_record(&mut reader, &mut line).unwrap_err().kind(), io::ErrorKind::InvalidData);
        assert_eq!(line.len(), MAX_RECORD_BYTES + 1);
        assert_eq!(records(&input[..MAX_RECORD_BYTES]).count(), 1);
    }

    #[test]
    fn encoded_live_records_fit_the_reader_limit() {
        let ts = 1_767_225_600_000;
        let normal = "DX de RX1: 14025 DX1 CW 10 dB\n";
        let spot = parse_telnet_spot_line(normal, ts).unwrap();
        let record = encode_live_record(&spot, ts).unwrap();
        assert_eq!(parse_live_record(&record).unwrap().dxCall, "DX1");
        let spare = MAX_RECORD_BYTES - record.len();
        for extra in [0, 1] {
            let input = normal.replace("DX1", &format!("DX1{}", "A".repeat(spare + extra)));
            let mut line = String::new();
            read_record(&mut input.as_bytes(), &mut line).unwrap();
            let spot = parse_telnet_spot_line(&line, ts).unwrap();
            let encoded = encode_live_record(&spot, ts);
            if extra == 0 {
                let row = encoded.unwrap();
                assert_eq!(read_record(&mut row.as_bytes(), &mut line).unwrap(), MAX_RECORD_BYTES);
                assert_eq!(parse_live_record(&line).unwrap().dxCall, spot.dxCall);
            } else {
                assert!(encoded.is_err());
            }
        }
    }

    #[test]
    fn history_overload_leaves_live_requests_available() {
        let scan_guard = SCAN_QUEUE.acquire(SCAN_WAITERS, SCAN_WAIT).unwrap();
        let mut waiters = Vec::new();
        for n in 1..=SCAN_WAITERS {
            waiters.push(thread::spawn(|| { SCAN_QUEUE.acquire(SCAN_WAITERS, SCAN_WAIT).unwrap(); }));
            let deadline = Instant::now() + SCAN_WAIT;
            while SCAN_QUEUE.waiting() != n {
                assert!(Instant::now() < deadline);
                thread::yield_now();
            }
        }
        let cache_guard = CACHE_LOCK.lock().unwrap();
        for url in [
            "/rbn?call=K1AA&date=20251129",
            "/rbn?calls=K1AA,K2AA&date=20251129",
            "/rbn?archive=20251129",
            "/rbn/live?limit=0",
        ] {
            let (mut client, mut server) = tcp_pair();
            handle_request("GET", url, &mut server);
            drop(server);
            let mut response = String::new();
            client.read_to_string(&mut response).unwrap();
            if url.starts_with("/rbn/live") {
                assert!(response.starts_with("HTTP/1.1 400 Bad Request"));
                assert!(response.contains("limit must be positive"));
            } else {
                assert!(response.starts_with("HTTP/1.1 503 Service Unavailable"));
            }
        }
        drop(cache_guard);
        drop(scan_guard);
        for waiter in waiters { waiter.join().unwrap(); }
    }

    #[test]
    fn query_decoding_and_calendar_dates_are_strict() {
        for url in ["/rbn?x=%", "/rbn?x=%FF", "/rbn?x=%2é", "/rbn?%xx=y"] {
            assert!(parse_query(url).is_none());
        }
        let (_, params) = parse_query("/rbn?call=TK%2FS53F&days=20240229,20240229,20240301").unwrap();
        assert_eq!(params["call"], "TK/S53F");
        assert_eq!(request_days(&params).unwrap(), ["20240229", "20240301"]);
        for value in ["20250229", "20250431", "20250001", "20250101,bad", "20250101,20250102,20250103"] {
            assert!(request_days(&parse_query(&format!("/rbn?days={value}")).unwrap().1).is_err());
        }
        assert!(parse_ts("2026-02-29 12:00:00").is_none());
        assert!(parse_live_cursor("20260001:0").is_none());
    }

    #[test]
    fn nonfinite_numbers_never_reach_json() {
        for value in ["NaN", "inf", "-inf", "1e400"] {
            assert!(parse_float(value).is_none());
            assert_eq!(json_opt_f64(value.parse().ok()), "null");
        }
        assert_eq!(json_opt_f64(parse_float("7.5")), "7.5");
    }

    #[test]
    fn request_header_requires_terminator() {
        let (mut client, mut server) = tcp_pair();
        client.write_all(b"GET /health HTTP/1.1\r\n").unwrap();
        client.shutdown(std::net::Shutdown::Write).unwrap();
        assert!(read_request_line(&mut server, Instant::now() + HTTP_READ_DEADLINE).is_none());
    }

    #[test]
    fn request_header_is_bounded() {
        let (mut client, mut server) = tcp_pair();
        let mut request = b"GET /health HTTP/1.1\r\nX-Test: ".to_vec();
        request.resize(MAX_HTTP_HEADER_BYTES, b'a');
        request.extend_from_slice(b"\r\n\r\n");
        client.write_all(&request).unwrap();
        assert!(read_request_line(&mut server, Instant::now() + HTTP_READ_DEADLINE).is_none());
    }

    #[test]
    fn socket_reads_and_writes_respect_deadlines() {
        let (mut client, mut server) = tcp_pair();
        client.write_all(b"GET /health HTTP/1.1\r\n").unwrap();
        assert!(read_request_line(&mut server, Instant::now() + Duration::from_millis(30)).is_none());

        let mut writer = HttpResponseWriter { stream: &mut server, deadline: Instant::now() };
        let error = writer.write_all(b"late response").unwrap_err();
        assert_eq!(error.kind(), io::ErrorKind::TimedOut);
    }

    fn live_fixture(contents: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!(
            "rbn-proxy-live-test-{}-{}.psv",
            std::process::id(),
            FIXTURE_SEQUENCE.fetch_add(1, Ordering::Relaxed)
        ));
        fs::write(&path, contents).expect("write live fixture");
        path
    }

    #[test]
    fn history_reads_require_a_shard_and_stop_at_snapshot_length() {
        let path = live_fixture("1000|RX1|DX1|14025|20M|CW|10\n");
        let budget = Budget::new(None, Instant::now());
        let reader = live_reader(&path, &budget).unwrap();
        writeln!(OpenOptions::new().append(true).open(&path).unwrap(),
                 "2000|RX2|DX1|14025|20M|CW|10").unwrap();
        assert_eq!(reader.lines().count(), 1);
        assert_eq!(live_reader(&path, &budget).unwrap().lines().count(), 2);
        fs::remove_file(&path).unwrap();
        assert!(live_reader(&path, &budget).is_err());
        assert!(scan_live_cursor(&path, "20260807", 0, None, None, 1).unwrap().spots.is_empty());
    }

    #[test]
    fn failed_batch_day_discards_partial_rows_counts_and_quota() {
        let mut results = HashMap::new();
        results.insert("DX1".to_string(), BatchCall::default());
        let mut stored = MAX_BATCH_SPOTS - 1;
        let row = "RX1,x,x,14025,20m,DX1,x,x,CW,1,2025-03-01 10:00:00,30,CW\n";
        let mut broken = row.repeat(2).into_bytes();
        broken.extend_from_slice(b"\xff\n");
        assert!(commit_batch_day(&mut results, &mut stored, |part, count| {
            collect_batch_csv(&broken[..], None, part, count)
        }).is_err());
        assert_eq!(stored, MAX_BATCH_SPOTS - 1);
        assert_eq!(results["DX1"].total, 0);
        assert!(results["DX1"].of_us.is_empty());
        assert!(!results["DX1"].trunc_of);
        commit_batch_day(&mut results, &mut stored, |part, count| {
            collect_batch_csv(row.as_bytes(), None, part, count)
        }).unwrap();
        assert_eq!(stored, MAX_BATCH_SPOTS);
        assert_eq!(results["DX1"].total, 1);
        assert_eq!(results["DX1"].of_us.len(), 1);
        assert!(!results["DX1"].trunc_of);
        assert!(collect_single(&broken[..], parse_archive_spot, "DX1", 1, 1).is_err());
    }

    #[test]
    fn history_limits_fail_closed_and_cursor_keeps_lookback() {
        let old = "1000|RX1|DX1|14025|20M|CW|10\n";
        let mut contents = old.repeat((LIVE_PAGE_BYTES as usize / old.len()) + 10);
        contents.push_str("3000|RX2|DX2|14025|20M|CW|10\n");
        let path = live_fixture(&contents);
        let first = scan_live_cursor(&path, "20260807", 0, Some(2000), None, 10).unwrap();
        assert!(first.has_more && first.spots.is_empty());
        assert!(first.next_offset <= LIVE_PAGE_BYTES + MAX_RECORD_BYTES as u64);
        let cursor = format!("20260807:{}:2000", first.next_offset);
        assert!(live_batch_to_json(&first, false).contains(&cursor));
        let (_, offset, since) = parse_live_cursor(&cursor).unwrap();
        let mut current = offset;
        loop {
            let next = scan_live_cursor(&path, "20260807", current, since, None, 10).unwrap();
            assert!(next.next_offset > current);
            if !next.has_more {
                assert_eq!(next.spots.len(), 1);
                assert_eq!(next.spots[0].dxCall, "DX2");
                break;
            }
            assert!(next.spots.is_empty());
            current = next.next_offset;
        }
        let expired = Budget::new(None, Instant::now() - Duration::from_secs(TIMEOUT_SECS + 1));
        assert!(live_reader(&path, &expired).unwrap().lines().next().unwrap().is_err());
        fs::File::create(&path).unwrap().set_len(LIVE_HISTORY_BYTES + 1).unwrap();
        assert!(live_reader(&path, &Budget::new(None, Instant::now())).is_err());
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn health_reserve_serves_only_probes() {
        for (url, status) in [("/health", 200), ("/rbn/live", 503)] {
            let (mut client, server) = tcp_pair();
            write!(client, "GET {url} HTTP/1.1\r\n\r\n").unwrap();
            handle_connection(server, true);
            let mut response = String::new();
            client.read_to_string(&mut response).unwrap();
            assert!(response.starts_with(&format!("HTTP/1.1 {status}")));
        }
    }

    #[test]
    fn live_cursor_is_strict() {
        assert_eq!(
            parse_live_cursor("20260807:123"),
            Some(("20260807".to_string(), 123, None))
        );
        assert!(parse_live_cursor("2026-08-07:123").is_none());
        assert!(parse_live_cursor("20260807:-1").is_none());
        assert!(parse_live_cursor("20260807").is_none());
    }

    #[test]
    fn cursor_scan_resumes_without_duplicates_and_honors_filters() {
        let path = live_fixture(concat!(
            "ts|spotterRaw|dxCall|freqKHz|band|mode|snr\n",
            "1000|RX1-#|DX1AA|14025.0|20M|CW|10\n",
            "2000|RX2-#|DX2BB|14026.0|20M|CW|15\n",
            "3000|RX3-#|DX3CC|7025.0|40M|CW|20\n",
            "4000|RX4-#|DX4DD|14027.0|20M|CW|25\n",
        ));

        let first = scan_live_cursor(&path, "20260807", 0, Some(1500), Some("20m"), 1)
            .expect("first batch");
        assert_eq!(first.spots.len(), 1);
        assert_eq!(first.spots[0].dxCall, "DX2BB");
        assert!(first.has_more);

        let second = scan_live_cursor(
            &path,
            "20260807",
            first.next_offset,
            None,
            Some("20M"),
            10,
        )
        .expect("second batch");
        assert_eq!(second.spots.len(), 1);
        assert_eq!(second.spots[0].dxCall, "DX4DD");
        assert!(!second.has_more);

        fs::remove_file(path).expect("remove live fixture");
    }

    #[test]
    fn cursor_scan_rejects_offsets_beyond_file() {
        let path = live_fixture("ts|spotterRaw|dxCall|freqKHz|band|mode|snr\n");
        let file_len = fs::metadata(&path).expect("fixture metadata").len();
        let error = scan_live_cursor(&path, "20260807", file_len + 1, None, None, 10)
            .err()
            .expect("offset error");
        assert!(error.contains("exceeds"));
        fs::remove_file(path).expect("remove live fixture");
    }
}

#[cfg(test)]
mod batch_tests {
 use super::*;
 #[test] fn calls_are_bounded_and_validated() {
  assert_eq!(parse_batch_calls("dl1aa,DL1AA,s53m").unwrap(),vec!["DL1AA","S53M"]);
  assert!(parse_batch_calls("DL1AA,$(evil)").is_err());
  assert!(parse_batch_calls("").is_err());assert!(parse_batch_calls("///").is_err());
  assert!(parse_batch_calls(&(0..33).map(|i|format!("K{}AA",i)).collect::<Vec<_>>().join(",")).is_err());
 }
 #[test]
 fn full_calls_partition_archive_and_live_spots_in_both_directions() {
     let calls = parse_batch_calls("TK/S53F,S53F,RA0LQ/MM,RA0LQ").unwrap();
     let mut results: HashMap<_, _> = calls.iter().cloned()
         .map(|call| (call, BatchCall::default())).collect();
     let mut csv = String::new();
     for call in &calls {
         csv.push_str(&format!("{call}-2,x,x,14020,20m,{call},x,x,CW,10,2026-11-28 00:00:00,30,CW\n"));
     }
     let mut stored = 0;
     collect_batch_csv(BufReader::new(csv.as_bytes()), None, &mut results, &mut stored).unwrap();
     for call in &calls {
         let label = format!("{call}-#");
         let record = format!("1000|{label}|{call}|14020|20M|CW|10");
         let spot = parse_live_record(&record).unwrap();
         record_batch_spot(None, &mut results, spot, &mut stored);
         let result = &results[call];
         assert_eq!(result.total, 2);
         assert_eq!(result.total_of, 2);
         assert_eq!(result.total_by, 2);
         assert!(result.of_us.iter().all(|spot| spot.dxCall == *call));
         assert!(result.by_us.iter().all(|spot| spot.spotter == *call));
         assert_eq!(result.by_us[1].spotterRaw, label);
     }
     for row in include_str!("../../../tests/fixtures/rbn-receivers.txt").lines() {
         let mut fields = row.split_whitespace();
         assert_eq!(receiver_call(fields.next().unwrap()), fields.next().unwrap());
     }
     assert_eq!(receiver_call("TK/S53F-OTHER"), "TK/S53F-OTHER");
     assert_eq!(receiver_call("TK/S53F-U"), "TK/S53F");
     assert_eq!(receiver_call("DL/OK2-31097"), "DL/OK2-31097");
     assert_eq!(receiver_call("DL/OK2-31097-2"), "DL/OK2-31097");
 }

 #[test] fn one_csv_pass_partitions_calls_and_both_directions() {
  let mut results:HashMap<String,BatchCall>=["DL1AA","S53M"].iter().map(|c|(c.to_string(),BatchCall::default())).collect();
  let csv="RX1-#,x,x,14020,20m,DL1AA,x,x,CW,10,2025-11-29 00:00:00,30,CW\nS53M-#,x,x,7020,40m,DL1AA,x,x,CW,20,2025-11-29 00:01:00,32,CW\nRX2-#,x,x,14020,20m,NO1AA,x,x,CW,10,2025-11-29 00:02:00,30,CW\n";
  let mut count=0;collect_batch_csv(BufReader::new(csv.as_bytes()),None,&mut results,&mut count).unwrap();
  let mut remaining=1;
  let mut limited = String::new();
  append_batch_call_json(&mut limited, "DL1AA", "\"20251129\"", &results["DL1AA"], "[]", &mut remaining);
  assert_eq!(remaining,0);assert!(limited.contains("\"truncatedOfUs\":true"));
  let mut alias = String::new();
  append_batch_call_json(&mut alias, "EA8/DL1AA", "\"20251129\"", &results["DL1AA"], "[]", &mut remaining);
  assert!(alias.contains("\"ofUsSpots\":[]"));
  assert_eq!(results["DL1AA"].of_us.len(),2);assert_eq!(results["S53M"].by_us.len(),1);assert_eq!(count,3);
  let mut count=MAX_BATCH_SPOTS;collect_batch_csv(BufReader::new(csv.as_bytes()),None,&mut results,&mut count).unwrap();
  assert!(results["DL1AA"].trunc_of);assert!(results["S53M"].trunc_by);assert_eq!(count,MAX_BATCH_SPOTS);
 }
}

#[cfg(test)]
mod direction_tests {
 use super::*;
 #[test] fn omitted_spotter_records_do_not_exhaust_dx_budget() {
  let mut results=HashMap::new();results.insert("RX1".to_string(),BatchCall{skip_by:true,..BatchCall::default()});results.insert("DX1AA".to_string(),BatchCall{skip_by:true,..BatchCall::default()});
  let mut count=0;let csv="RX1-#,x,x,14020,20m,DX1AA,x,x,CW,10,2025-11-29 00:00:00,30,CW\n";
  collect_batch_csv(BufReader::new(csv.as_bytes()),None,&mut results,&mut count).unwrap();
  assert_eq!(count,1);assert_eq!(results["RX1"].total_by,1);assert!(results["RX1"].by_us.is_empty());assert!(!results["RX1"].trunc_by);assert_eq!(results["DX1AA"].of_us.len(),1);
 }
}
