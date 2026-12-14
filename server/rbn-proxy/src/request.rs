use super::{days_in_month, MAX_DAYS};
use std::collections::HashMap;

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

pub(crate) fn parse_query(url: &str) -> Option<(String, HashMap<String, String>)> {
    let (path, query) = url.split_once('?').unwrap_or((url, ""));
    let mut params = HashMap::new();
    for pair in query.split('&').filter(|pair| !pair.is_empty()) {
        let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
        params.entry(percent_decode(key)?).or_insert(percent_decode(value)?);
    }
    Some((path.to_string(), params))
}

pub(crate) fn valid_day(day: &str) -> bool {
    if day.len() != 8 || !day.bytes().all(|byte| byte.is_ascii_digit()) {
        return false;
    }
    let year = day[..4].parse::<i32>().unwrap_or(0);
    let month = day[4..6].parse::<i32>().unwrap_or(0);
    let date = day[6..].parse::<i32>().unwrap_or(0);
    year >= 1970 && (1..=days_in_month(year, month)).contains(&date)
}

pub(crate) fn request_days(params: &HashMap<String, String>) -> Result<Vec<String>, &'static str> {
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
