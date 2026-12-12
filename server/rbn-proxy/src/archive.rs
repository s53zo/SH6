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

pub(super) fn validate(path: &Path, day: &str, budget: &Budget) -> Result<bool, String> {
    run(Command::new("unzip").arg("-tqq").arg(path).arg(format!("{day}.csv"))
        .stderr(Stdio::null()), budget)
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
        let csv = "TK/K1AA-2,x,x,14,20m,DX1,x,x,CW,1,x,30,CW\nK1AA,x,x,14,20m,DX2,x,x,CW,1,x,30,CW\n";
        fs::write(dir.join("20251129.csv"), csv)?;
        assert!(Command::new("zip").current_dir(&dir).args(["-q", "day.zip", "20251129.csv"]).status()?.success());
        let budget = Budget::new(None, Instant::now());
        assert!(validate(&zip, day, &budget).unwrap());
        assert!(!validate(&zip, "20251130", &budget).unwrap());
        let pattern = super::super::archive_call_pattern(std::iter::once("TK/K1AA"));
        let matched = scan_file(&zip, day, &pattern, &budget, |mut reader| {
            let mut rows = String::new();
            reader.read_to_string(&mut rows).map_err(|e| e.to_string())?;
            Ok(rows)
        }).unwrap();
        assert_eq!(matched.trim(), csv.lines().next().unwrap());
        fs::write(&zip, b"not an archive")?;
        assert!(!validate(&zip, day, &budget).unwrap());
        fs::remove_dir_all(dir)
    }
}
