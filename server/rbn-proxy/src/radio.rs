pub(crate) fn base_call(call: &str) -> String {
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
pub(crate) fn receiver_call(raw: &str) -> String {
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

pub(crate) fn is_valid_call(call: &str) -> bool {
    let len = call.len();
    if len < 3 || len > 20 {
        return false;
    }
    call.chars()
        .all(|ch| ch.is_ascii_uppercase() || ch.is_ascii_digit() || ch == '/' || ch == '-')
}

pub(crate) fn band_from_freq_khz(freq_khz: f64) -> String {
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

#[test]
fn band_limits_match_shared_contract() {
    for row in include_str!("../../../tests/fixtures/band-limits-khz.txt").lines() {
        let mut fields = row.split_whitespace();
        let label = fields.next().unwrap();
        let min: f64 = fields.next().unwrap().parse().unwrap();
        let max: f64 = fields.next().unwrap().parse().unwrap();
        let expected = match fields.next().unwrap() {
            "shared" => label,
            "browser-only" => "",
            other => panic!("Unknown band coverage {}", other),
        };
        assert_ne!(band_from_freq_khz(min - 0.001), label);
        assert_eq!(band_from_freq_khz(min), expected);
        assert_eq!(band_from_freq_khz(max - 0.001), expected);
        assert_ne!(band_from_freq_khz(max), label);
    }
}
