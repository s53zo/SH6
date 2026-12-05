use super::{base_call, Spot};
use std::collections::{HashMap, HashSet};

/// Optional v1 selection for an ofUsOnly archive/live batch. Aliases can share a
/// base callsign in the archive and still request different band coverage.
pub(crate) struct OpportunityFilter {
    pub(crate) aliases: HashMap<String, Vec<String>>,
    bands: HashMap<String, HashSet<String>>,
    from: Option<i64>,
    to: Option<i64>,
    mode: Option<String>,
}

fn timestamp(value: Option<&String>) -> Result<Option<i64>, String> {
    value
        .map(|s| {
            s.parse::<i64>()
                .ok()
                .filter(|n| *n >= 0)
                .ok_or_else(|| "Filter time must be UTC milliseconds since the epoch".to_owned())
        })
        .transpose()
}

fn canonical_band(band: &str) -> bool {
    if band.len() > 12 {
        return false;
    }
    let digits = match band
        .strip_suffix("CM")
        .or_else(|| band.strip_suffix("MM"))
        .or_else(|| band.strip_suffix('M'))
    {
        Some(number) => number,
        None => return false,
    };
    let (whole, fraction) = digits.split_once('.').unwrap_or((digits, ""));
    !whole.is_empty()
        && whole.bytes().all(|c| c.is_ascii_digit())
        && !(whole.len() > 1 && whole.starts_with('0'))
        && !digits.ends_with('.')
        && !fraction.ends_with('0')
        && fraction.bytes().all(|c| c.is_ascii_digit())
}

fn mode_family(mode: &str) -> Option<&'static str> {
    match mode.trim().to_ascii_uppercase().as_str() {
        "CW" => Some("CW"),
        "SSB" | "PH" | "PHONE" | "LSB" | "USB" | "AM" | "FM" => Some("SSB"),
        "RTTY" | "RY" => Some("RTTY"),
        _ => None,
    }
}

impl OpportunityFilter {
    pub(crate) fn parse(
        params: &HashMap<String, String>,
        calls: &[String],
        of_us_only: bool,
    ) -> Result<Option<Self>, String> {
        match params.get("filterVersion").map(String::as_str) {
            None if ["bands", "from", "to", "txMode"]
                .iter()
                .any(|key| params.contains_key(*key)) =>
            {
                return Err("Selection parameters require filterVersion=1".into())
            }
            None => return Ok(None),
            Some("1") if of_us_only => (),
            _ => return Err("Filtered batches require filterVersion=1 and ofUsOnly=1".into()),
        }
        let from = timestamp(params.get("from"))?;
        let to = timestamp(params.get("to"))?;
        if matches!((from,to), (Some(f),Some(t)) if f > t) {
            return Err("from exceeds to".into());
        }
        let mode = params.get("txMode").map(|m| m.trim().to_ascii_uppercase());
        if let Some(ref m) = mode {
            if !matches!(m.as_str(), "CW" | "SSB" | "RTTY") {
                return Err("txMode must be CW, SSB or RTTY".into());
            }
        }
        let mut bands = HashMap::new();
        if let Some(encoded) = params.get("bands") {
            if encoded.len() > 4096 {
                return Err("bands exceeds 4096 bytes".into());
            }
            for item in encoded.split(';') {
                let (raw_call, list) = item.split_once(':').ok_or("Malformed bands selection")?;
                let call = raw_call.trim().to_ascii_uppercase();
                if !calls.contains(&call) || bands.contains_key(&call) {
                    return Err("bands contains an unknown or duplicate callsign".into());
                }
                let mut selected = HashSet::new();
                for token in list.split(',') {
                    let band = token.trim().to_ascii_uppercase();
                    if !canonical_band(&band) {
                        return Err("Invalid band in selection".into());
                    }
                    selected.insert(band);
                    if selected.len() > 32 {
                        return Err("Too many bands for one callsign".into());
                    }
                }
                bands.insert(call, selected);
            }
        }
        let mut aliases = HashMap::<_, Vec<_>>::new();
        for call in calls {
            aliases
                .entry(base_call(call))
                .or_default()
                .push(call.clone());
        }
        Ok(Some(Self {
            aliases,
            bands,
            from,
            to,
            mode,
        }))
    }

    pub(crate) fn accepts(&self, call: &str, spot: &Spot) -> bool {
        if let Some(ts) = spot.ts {
            if self.from.map_or(false, |f| ts < f) || self.to.map_or(false, |t| ts > t) {
                return false;
            }
        }
        if let (Some(expected), Some(actual)) = (self.mode.as_deref(), mode_family(&spot.txMode)) {
            if expected != actual {
                return false;
            }
        }
        if let Some(allowed) = self.bands.get(call) {
            let band = spot.band.trim().to_ascii_uppercase();
            // The browser also understands frequency strings and missing-band
            // inference. Leave noncanonical metadata for its authoritative pass.
            if canonical_band(&band) && !allowed.contains(&band) {
                return false;
            }
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        collect_batch_csv, parse_batch_calls, parse_live_record, parse_query, parse_ts,
        record_batch_spot, BatchCall, MAX_BATCH_SPOTS,
    };
    use std::io::Cursor;

    fn select(query: &str, calls: &[String]) -> Result<Option<OpportunityFilter>, String> {
        OpportunityFilter::parse(&parse_query(&format!("/rbn?{}", query)).1, calls, true)
    }

    #[test]
    fn filter_is_opt_in_validated_and_bounded() {
        let calls = parse_batch_calls("DX1AA").unwrap();
        assert!(select("ofUsOnly=1", &calls).unwrap().is_none());
        assert!(
            select("filterVersion=1&bands=DX1AA%3A1.25M%2C15m%2C23cm", &calls)
                .unwrap()
                .is_some()
        );
        assert!(
            OpportunityFilter::parse(&parse_query("/rbn?filterVersion=1").1, &calls, false)
                .is_err()
        );
        for query in [
            "filterVersion=0",
            "from=0",
            "filterVersion=1&from=x",
            "filterVersion=1&from=-1",
            "filterVersion=1&from=201&to=200",
            "filterVersion=1&bands=DX2AA:20M",
            "filterVersion=1&bands=DX1AA:",
            "filterVersion=1&bands=DX1AA:20M;DX1AA:40M",
            "filterVersion=1&bands=DX1AA:bad",
            "filterVersion=1&txMode=CQ",
        ] {
            assert!(select(query, &calls).is_err(), "accepted {}", query);
        }
        let bands: Vec<String> = (1..=33).map(|i| format!("{}M", i)).collect();
        assert!(select(
            &format!("filterVersion=1&bands=DX1AA:{}", bands.join(",")),
            &calls
        )
        .is_err());
    }

    #[test]
    fn archive_selection_preserves_unknowns_and_filters_each_alias_before_quota() {
        let calls = parse_batch_calls("DX1AA,EA8/DX1AA,DX2AA").unwrap();
        let boundary = parse_ts("2026-11-28 06:26:00").unwrap();
        let f = select(
            &format!(
                "filterVersion=1&bands=DX1AA:20M;EA8/DX1AA:40M&from={}&to={}&txMode=CW",
                boundary, boundary
            ),
            &calls,
        )
        .unwrap()
        .unwrap();
        let mut results: HashMap<_, _> = calls
            .iter()
            .map(|c| {
                (
                    c.clone(),
                    BatchCall {
                        skip_by: true,
                        ..BatchCall::default()
                    },
                )
            })
            .collect();
        let mut csv = String::new();
        for (dx, band, t, mode) in [
            ("DX1AA", "20m", "06:25:59", "CW"),
            ("DX1AA", "20m", "06:26:01", "CW"),  // out of range
            ("DX1AA", "20m", "06:26:00", "USB"), // wrong mode, should consume no quota
            ("DX1AA", "20m", "06:26:00", "CW"),
            ("DX1AA", "40m", "06:26:00", "CW"),        // one each
            ("DX2AA", "15m", "06:26:00", "CW"),        // no band restriction
            ("DX1AA", "", "06:26:00", ""), // browser can infer archived band, uncertain TX mode
            ("DX1AA", "20 meters", "06:26:00", "DIG"), // browser knows this alias
            ("NO1AA", "20m", "06:26:00", "CW"), // DX2AA reporting an irrelevant transmission
        ] {
            csv.push_str(&format!(
                "DX2AA-#,x,x,14012,{}, {},x,x,CQ,10,2026-11-28 {},30,{}\n",
                band, dx, t, mode
            ));
        }
        let mut stored = MAX_BATCH_SPOTS - 3;
        collect_batch_csv(Cursor::new(csv), Some(&f), &mut results, &mut stored).unwrap();
        assert_eq!(stored, MAX_BATCH_SPOTS);
        for (name, band) in [("DX1AA", "20m"), ("EA8/DX1AA", "40m"), ("DX2AA", "15m")] {
            let r = &results[name];
            assert_eq!(r.of_us.len(), 1);
            assert_eq!(r.of_us[0].band, band);
            assert_eq!(r.total, r.total_of);
            assert_eq!(r.total_by, 0);
        }
        assert_eq!(results["DX1AA"].total_of, 3);
        assert_eq!(results["EA8/DX1AA"].total_of, 3);
        assert!(results["DX1AA"].trunc_of && results["EA8/DX1AA"].trunc_of);
        assert!(!results["DX2AA"].trunc_of);
    }

    #[test]
    fn live_spots_use_the_same_selection_and_phone_aliases() {
        let calls = parse_batch_calls("DX1AA").unwrap();
        let f = select(
            "filterVersion=1&bands=DX1AA:20M&txMode=SSB&from=1000&to=2000",
            &calls,
        )
        .unwrap()
        .unwrap();
        let mut results = HashMap::from([(
            "DX1AA".to_owned(),
            BatchCall {
                skip_by: true,
                ..BatchCall::default()
            },
        )]);
        let mut stored = 0;
        for (t, freq, band, mode) in [
            (1000, 14012, "20M", "USB"),
            (2000, 14100, "", "LSB"),
            (1500, 7100, "", "USB"),
            (1500, 14012, "20M", "CW"),
            (999, 14012, "20M", "SSB"),
            (2001, 14012, "20M", "SSB"),
        ] {
            let spot =
                parse_live_record(&format!("{}|RX1-#|DX1AA|{}|{}|{}|14", t, freq, band, mode))
                    .unwrap();
            record_batch_spot(Some(&f), &mut results, spot, &mut stored);
        }
        assert_eq!(stored, 2);
        assert_eq!(
            results["DX1AA"]
                .of_us
                .iter()
                .map(|s| s.ts)
                .collect::<Vec<_>>(),
            [Some(1000), Some(2000)]
        );
    }
}
