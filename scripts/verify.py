"""Run SH6 gates from any directory. Install toolchains and fixtures before going offline."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import re
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[1]


class QuietServer(SimpleHTTPRequestHandler):
    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError):
            # A browser can cancel outstanding resources on navigation.
            pass

    def log_message(self, *args):
        pass


def run(label, *command, **environment):
    start = time.monotonic()
    print(f"Running {label}", flush=True)
    with tempfile.TemporaryFile() as output:
        result = subprocess.run(command, cwd=ROOT, env={**os.environ, **environment},
                                stdout=output, stderr=subprocess.STDOUT)
        output.seek(0)
        data = output.read().decode(errors="replace")
    seconds = round(time.monotonic() - start, 2)
    entry = dict(check=label, seconds=seconds, exit=result.returncode)
    if label == "unit":
        summary = Path(temp_dir) / "unit.json"
        if summary.exists() and summary.stat().st_size:
            entry.update(json.loads(summary.read_text()))
    if label == "rust test":
        entry["failures"] = re.findall(r"^test ([a-zA-Z0-9_:]+) \.\.\. FAILED$", data, re.M)
        entry["passed"] = len(re.findall(r"^test [a-zA-Z0-9_:]+ \.\.\. ok$", data, re.M))
    if label == "fixtures":
        entry["incomplete"] = [line for line in data.splitlines() if line.startswith("INCOMPLETE ")]
    if label.startswith("browser"):
        entry["pages"] = [line for line in data.splitlines()
                          if line.startswith(("PASS ", "FAIL ", "INCOMPLETE ")) and "-smoke.html" in line]
        # Surface the runner's sanitized status in CI without printing browser output.
        for line in entry["pages"]:
            if result.returncode and re.fullmatch(r"FAIL [a-z0-9-]+-smoke\.html \d+ms (?:assertion failed|page exception|timeout|browser error)"
                            r"(?: at [a-zA-Z-]+)?(?: \(wait timed out\))?(?: line \d{1,5})?", line):
                print(line, flush=True)
    if label == "performance" and not result.returncode:
        stats = json.loads(data)
        entry["milliseconds"] = {
            size: {stage: sample[stage]["medianMs"] for stage in ("parse", "derive")}
            for size, sample in stats["synthetic"].items()
        }
        entry["comparison"] = stats["comparisonScaleGuard"]
    results.append(entry)
    print(f"{label} finished in {seconds}s, exit {result.returncode}", flush=True)
    if result.returncode:
        # Keep raw diagnostics on the developer machine only.
        if not os.environ.get("CI"):
            print(data[-4000:], file=sys.stderr)
        raise SystemExit(result.returncode)


def node_checks():
    run("asset versions", "node", "scripts/check-release.mjs")
    run("entry syntax", "node", "--check", "main.js")
    run("quality", "npm", "run", "quality")
    run("dependency tree", "npm", "ls", "--all", "--offline")
    tests = sorted(str(path.relative_to(ROOT)) for path in (ROOT / "tests").glob("*.test.mjs"))
    run("unit", "node", "--test", "--test-reporter=spec", "--test-reporter-destination=stdout",
        "--test-reporter=./scripts/verification-reporter.mjs",
        "--test-reporter-destination=" + str(Path(temp_dir) / "unit.json"), *tests)
    for name in ("analysis-core", "compare-core", "competitor-coach", "edi",
                 "multiplier-opportunities", "operating-style", "qtc", "radio"):
        run(name, "bash", f"scripts/run-{name}-regression.sh")
    run("session", "bash", "scripts/run-session-codec-smoke.sh")
    run("resolver", "bash", "tests/agent-browser-resolver.sh")
    for script in ("check-protected-scoring-baseline", "run-archive-callsign-regression",
                   "run-log-exchange-columns-regression", "run-permalink-size-diagnostics",
                   "benchmark-history"):
        run(script, "node", f"scripts/{script}.mjs")


def browser_checks(critical=False, engine=None):
    handler = partial(QuietServer, directory=str(ROOT))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            url = f"http://127.0.0.1:{server.server_port}/"
            if critical:
                browser = engine or os.environ.get("SH6_BROWSER", "chrome")
                for profile in ("desktop", "tablet", "mobile"):
                    run(f"browser {browser} {profile}", "node", "scripts/check-browser-reports.cjs",
                        "--critical", SH6_TEST_URL=url, SH6_VIEWPORT=profile, SH6_BROWSER=browser)
            else:
                run("browser", "node", "scripts/check-browser-reports.cjs", SH6_TEST_URL=url)
        finally:
            server.shutdown()
            thread.join()


def rust_checks():
    with tempfile.TemporaryDirectory() as output:
        for action in (["test"], ["build", "--release"]):
            run("rust " + action[0], "cargo", *action, "--locked", "--offline",
                "--manifest-path", "server/rbn-proxy/Cargo.toml", CARGO_TARGET_DIR=output)


def performance():
    run("performance", "node", "scripts/run-performance-benchmark.js", SH6_PERF_REAL_LOG="")


gates = dict(node=node_checks, rust=rust_checks, browser=browser_checks, performance=performance)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("gate", nargs="?", choices=[*gates, "all", "critical"], default="all")
parser.add_argument("--report", type=Path)
parser.add_argument("--prepare-fixtures", action="store_true", help="Allow the explicit fixture preparation step")
args = parser.parse_args()
results = []
try:
    with tempfile.TemporaryDirectory() as temp_dir:
        if args.gate in ("all", "node", "browser"):
            flags = [] if args.prepare_fixtures else ["--check"]
            run("fixtures", "node", "scripts/prepare-browser-fixtures.cjs", *flags)
        if args.gate == "critical":
            browser_checks(critical=True)
        for name, check in gates.items():
            if args.gate in ("all", name):
                check()
        if args.gate == "all":
            for browser in ("firefox", "webkit"):
                browser_checks(critical=True, engine=browser)
finally:
    if args.report:
        args.report.write_text(json.dumps(results, indent=2) + "\n")
