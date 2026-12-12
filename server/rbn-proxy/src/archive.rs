//! Own every subprocess through exit, including early parser errors and timeouts.
use super::{CACHE_LOCK, TIMEOUT_SECS};
use std::io::BufReader;
use std::net::TcpStream;
use std::path::Path;
use std::process::{Child, ChildStdout, Command, ExitStatus, Stdio};
use std::sync::TryLockError;
use std::cell::Cell;
use std::thread;
use std::time::{Duration, Instant};

const POLL: Duration = Duration::from_millis(25);

pub(super) struct Budget<'a> {
    stream: Option<&'a TcpStream>,
    deadline: Instant,
    disconnected: Cell<bool>,
}

impl<'a> Budget<'a> {
    pub fn new(stream: Option<&'a TcpStream>, start: Instant) -> Self {
        Self { stream, disconnected: Cell::new(false), deadline: start + Duration::from_secs(TIMEOUT_SECS) }
    }

    pub fn check(&self) -> Result<(), String> {
        if Instant::now() >= self.deadline {
            return Err("Archive request deadline exceeded".into());
        }
        // A read-side EOF alone may be an intentional HTTP half-close.
        if let Some(stream) = self.stream {
            if self.disconnected.get() || !matches!(stream.take_error(), Ok(None)) {
                self.disconnected.set(true);
                return Err("Archive client disconnected".into());
            }
        }
        Ok(())
    }

    fn pause(&self) -> Result<(), String> {
        self.check()?;
        thread::sleep(POLL.min(self.deadline.saturating_duration_since(Instant::now())));
        Ok(())
    }
}

struct Process(Child);

impl Process {
    fn start(command: &mut Command, budget: &Budget) -> Result<Self, String> {
        budget.check()?;
        command.spawn().map(Self).map_err(|e| e.to_string())
    }

    fn wait(&mut self, budget: &Budget) -> Result<ExitStatus, String> {
        loop {
            budget.check()?;
            if let Some(status) = self.0.try_wait().map_err(|e| e.to_string())? {
                return Ok(status);
            }
            budget.pause()?;
        }
    }

    fn stdout(&mut self) -> Result<ChildStdout, String> {
        self.0.stdout.take().ok_or_else(|| "Missing archive pipe".into())
    }
}

impl Drop for Process {
    fn drop(&mut self) {
        if !matches!(self.0.try_wait(), Ok(Some(_))) {
            let _ = self.0.kill();
            let _ = self.0.wait();
        }
    }
}

pub(super) fn run(command: &mut Command, budget: &Budget) -> Result<bool, String> {
    let mut child = Process::start(command.stdin(Stdio::null()).stdout(Stdio::null()), budget)?;
    Ok(child.wait(budget)?.success())
}

// A successful decompressor exit verifies CRC, not the contents of the CSV.
// Validate the whole member before deeming a day covered, including rows that
// the later callsign prefilter would hide. Avoid allocating a Spot for each row.
fn valid_csv(mut reader: impl std::io::BufRead, day: &str, require_count: bool) -> bool {
    let date = format!("{}-{}-{} ", &day[..4], &day[4..6], &day[6..]);
    let mut line = String::new();
    let mut header_allowed = true;
    let mut declares_tx_mode = None;
    let mut saw_dated_spot = false;
    let mut rows = 0u64;
    let mut footer = false;
    loop {
        match super::read_record(&mut reader, &mut line) {
            Ok(0) => return saw_dated_spot && (!require_count || footer),
            Err(_) => return false,
            Ok(_) => {}
        }
        let row = line.trim();
        if row.is_empty() { continue; }
        if footer { return false; }
        // RBN exports include a trailing "(N rows)" line. A mismatch or
        // trailing data means the CSV cannot establish complete coverage.
        if let Some(value) = row.strip_prefix('(').and_then(|v| {
            v.strip_suffix(" rows)").or_else(|| v.strip_suffix(" row)"))
        }) {
            if value.parse::<u64>() != Ok(rows) { return false; }
            footer = true;
            continue;
        }
        if header_allowed && row.starts_with("callsign,") {
            header_allowed = false;
            declares_tx_mode = Some(row.ends_with(",tx_mode"));
            if !matches!(row,
                "callsign,de_pfx,de_cont,freq,band,dx,dx_pfx,dx_cont,mode,db,date,speed" |
                "callsign,de_pfx,de_cont,freq,band,dx,dx_pfx,dx_cont,mode,db,date,speed,tx_mode"
            ) { return false; }
            continue;
        }
        header_allowed = false;
        if row.contains('\0') { return false; }
        let mut cols = row.split(',');
        let rx = cols.next().unwrap_or("").trim();
        let freq = cols.nth(2).and_then(super::parse_float);
        let dx = cols.nth(1).unwrap_or("").trim();
        let timestamp = cols.nth(4).unwrap_or("").trim();
        let speed = cols.next();
        let has_tx_mode = cols.next().is_some();
        if declares_tx_mode.is_some_and(|expected| expected != has_tx_mode) {
            return false;
        }
        if rx.is_empty() || dx.is_empty() || !matches!(freq, Some(v) if v > 0.0)
            || speed.is_none() || cols.next().is_some() {
            return false;
        }
        rows += 1;
        if !timestamp.is_empty() {
            let Some(time) = timestamp.strip_prefix(&date) else { return false };
            let b = time.as_bytes();
            if b.len() != 8 || b[2] != b':' || b[5] != b':' ||
                ![0, 1, 3, 4, 6, 7].iter().all(|&i| b[i].is_ascii_digit()) ||
                &b[0..2] > b"23" || b[3] > b'5' || b[6] > b'5' {
                return false;
            }
            saw_dated_spot = true;
        }
    }
}

pub(super) fn validate(path: &Path, day: &str, budget: &Budget, require_count: bool) -> Result<bool, String> {
    thread::scope(|scope| {
        let mut unzip = Process::start(Command::new("unzip")
            .arg("-p").arg(path).arg(format!("{day}.csv"))
            .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()), budget)?;
        let reader = BufReader::new(unzip.stdout()?);
        let parser = thread::Builder::new().spawn_scoped(scope, move || valid_csv(reader, day, require_count))
            .map_err(|err| err.to_string())?;
        while !parser.is_finished() {
            budget.pause()?;
        }
        let valid = parser.join().map_err(|_| "CSV validator failed")?;
        Ok(valid && unzip.wait(budget)?.success())
    })
}

pub(super) fn scan<T: Send>(
    day: &str,
    pattern: &str,
    budget: &Budget,
    collect: impl FnOnce(BufReader<ChildStdout>) -> Result<T, String> + Send,
) -> Result<T, String> {
    let _guard = loop {
        budget.check()?;
        match CACHE_LOCK.try_lock() {
            Ok(guard) => break guard,
            Err(TryLockError::WouldBlock) => budget.pause()?,
            Err(TryLockError::Poisoned(_)) => return Err("Archive cache lock poisoned".into()),
        }
    };
    let path = super::fetch_zip(day, budget)?;
    scan_file(&path, day, pattern, budget, collect)
}

fn scan_file<T: Send>(
    path: &Path,
    day: &str,
    pattern: &str,
    budget: &Budget,
    collect: impl FnOnce(BufReader<ChildStdout>) -> Result<T, String> + Send,
) -> Result<T, String> {
    thread::scope(|scope| {
        // Both children belong to this closure. On cancellation they are reaped
        // before scope joins the parser, releasing a parser blocked in read().
        let mut unzip = Process::start(Command::new("unzip")
            .arg("-p").arg(path).arg(format!("{day}.csv"))
            .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()), budget)?;
        let mut rg = Process::start(Command::new("rg")
            .args(["--no-messages", "-e", pattern])
            .stdin(unzip.stdout()?).stdout(Stdio::piped()).stderr(Stdio::null()), budget)?;
        let reader = BufReader::new(rg.stdout()?);
        let parser = thread::Builder::new().spawn_scoped(scope, move || collect(reader))
            .map_err(|err| err.to_string())?;
        while !parser.is_finished() {
            budget.pause()?;
        }
        let rows = parser.join().map_err(|_| "Archive parser failed")??;
        let status = rg.wait(budget)?;
        if !status.success() && status.code() != Some(1) {
            return Err(format!("rg failed for {day}"));
        }
        if !unzip.wait(budget)?.success() {
            return Err(format!("Unzip failed for {day}"));
        }
        Ok(rows)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::io::{self, Read};

    #[test]
    fn stalled_process_is_reaped_on_deadline() {
        let budget = Budget { stream: None, disconnected: Cell::new(false), deadline: Instant::now() + Duration::from_millis(70) };
        let start = Instant::now();
        let error = run(Command::new("sleep").arg("10"), &budget).unwrap_err();
        assert!(error.contains("deadline"));
        assert!(start.elapsed() < Duration::from_secs(3));
    }

    #[test]
    fn archive_pipeline_checks_member_and_matches_exact_calls() -> io::Result<()> {
        let dir = std::env::temp_dir().join(format!("sh6-archive-test-{}", std::process::id()));
        fs::create_dir(&dir)?;
        let day = "20251129";
        let zip = dir.join("day.zip");
        let csv = "TK/K1AA-2,x,x,14,20m,DX1,x,x,CW,1,2025-11-29 12:00:00,30,CW\nK1AA,x,x,14,20m,DX2,x,x,CW,1,2025-11-29 12:00:00,30,CW\n";
        let header = "callsign,de_pfx,de_cont,freq,band,dx,dx_pfx,dx_cont,mode,db,date,speed";
        let legacy = csv.replace(",30,CW", ",30");
        for (columns, records, valid) in [
            ("", legacy.as_str(), true), (",tx_mode", csv, true),
            ("", csv, false), (",tx_mode", legacy.as_str(), false),
        ] {
            let input = format!("{header}{columns}\n{records}(2 rows)\n");
            assert_eq!(valid_csv(input.as_bytes(), day, true), valid);
        }
        assert!(valid_csv(csv.as_bytes(), day, false));
        assert!(!valid_csv(csv.as_bytes(), day, true));
        assert!(!valid_csv(format!("{csv}(3 rows)\n").as_bytes(), day, false));
        assert!(!valid_csv(format!("{csv}(2 rows)\n{csv}").as_bytes(), day, false));
        fs::write(dir.join("20251129.csv"), format!("{csv}(2 rows)\n"))?;
        assert!(Command::new("zip").current_dir(&dir).args(["-q", "day.zip", "20251129.csv"]).status()?.success());
        let budget = Budget::new(None, Instant::now());
        assert!(validate(&zip, day, &budget, true).unwrap());
        assert!(!validate(&zip, "20251130", &budget, false).unwrap());
        let pattern = super::super::archive_call_pattern(std::iter::once("TK/K1AA"));
        let matched = scan_file(&zip, day, &pattern, &budget, |mut reader| {
            let mut rows = String::new();
            reader.read_to_string(&mut rows).map_err(|e| e.to_string())?;
            Ok(rows)
        }).unwrap();
        assert_eq!(matched.trim(), csv.lines().next().unwrap());
        assert!(super::super::verified_zip(&zip, day, &budget).unwrap());
        // Replace a validated entry with a malformed valid-CRC
        // archive. The cache must not transfer its verdict to a new file.
        for malformed in ["", "not a csv", "callsign,de_pfx,de_cont,freq,band,dx,dx_pfx,dx_cont,mode,db,date,speed,tx_mode\n",
                          &csv.replace("2025-11-29", "2025-11-30"), &format!("{csv}broken\n")] {
            fs::write(dir.join("20251129.csv"), malformed)?;
            assert!(Command::new("zip").current_dir(&dir)
                .args(["-q", "replacement.zip", "20251129.csv"]).status()?.success());
            fs::rename(dir.join("replacement.zip"), &zip)?;
            assert!(!super::super::verified_zip(&zip, day, &budget).unwrap());
            let live = dir.join("yesterday.psv");
            fs::write(&live, b"still needed")?;
            assert!(!super::super::finalize_live(&live, &zip, day, &budget).unwrap());
            assert!(live.exists());
        }
        fs::write(&zip, b"not an archive")?;
        assert!(!validate(&zip, day, &budget, false).unwrap());
        fs::remove_dir_all(dir)
    }
}
