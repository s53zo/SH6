"""Visual regression test with synthetic contacts. Use the same Chromium build for both runs."""
import argparse
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:18743/")
parser.add_argument("--baseline", type=Path, help="Compare captures to a previous run")
args = parser.parse_args()
out = Path(tempfile.mkdtemp(prefix="sh6-visual-"))
print(out, flush=True)
errors = []


def load(page, slot, call):
    rows = ["START-OF-LOG: 3.0", "CONTEST: CQ-WW-CW", "CALLSIGN: " + call,
            "CATEGORY-OPERATOR: SINGLE-OP"]
    for i in range(60 if slot == "A" else 42):
        remote = ["K1AA", "S53M", "PY2AAA", "JA1ABC", "VE3DX", "VK2AB", "G3ABC"][i % 7]
        freq = [3505, 7040, 14020, 21020, 28010][i % 5]
        rows.append(f"QSO: {freq} CW 2026-11-28 {i*i//160:02}{i%60:02} {call} 599 15 {remote} 599 05")
    rows.append("END-OF-LOG:")
    page.locator("#fileInput" + ("" if slot == "A" else slot)).set_input_files(
        dict(name=call + ".log", mimeType="text/plain", buffer="\n".join(rows).encode()))
    page.wait_for_function("id => SH6.getSlotById(id)?.derived?.countrySummary?.length", arg=slot)


def capture(page, name, widths=(375, 768, 1440)):
    for width in widths:
        page.set_viewport_size(dict(width=width, height=960))
        page.evaluate("document.fonts.ready")
        page.evaluate("window.scrollTo(0,0)")
        page.mouse.move(0, 0)
        target = ".station-start" if name == "start" else ".station-progress"
        page.locator(target).wait_for()
        page.wait_for_function("!document.body.classList.contains('is-loading')")
        page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        file = out / f"{name}-{width}.png"
        # A background data request can refresh the dashboard during a resize.
        # Require two identical frames of the populated report.
        previous = None
        for _ in range(10):
            page.locator(target).wait_for()
            frame = page.screenshot(full_page=True, animations="disabled")
            if previous == frame and page.locator(target).is_visible():
                file.write_bytes(frame)
                break
            previous = frame
            page.wait_for_timeout(200)
        else:
            raise RuntimeError(f"{name} did not settle at {width}px")
        if page.evaluate("document.documentElement.scrollWidth > innerWidth + 1"):
            errors.append(f"{file.name} overflows")
        if args.baseline:
            original = args.baseline / file.name
            if not original.exists() or file.read_bytes() != original.read_bytes():
                errors.append(f"{file.name} differs or is missing from baseline")


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(reduced_motion="reduce", timezone_id="UTC", locale="en-US")
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(args.url) else route.abort())
    page.goto(args.url)
    page.locator(".station-land[d]").wait_for(state="attached")
    capture(page, "start")
    load(page, "A", "TK0C")
    search = page.locator("#navSearchInput")
    search.fill("dashboard")
    search.press("Enter")
    page.locator(".station-progress").wait_for()
    search.fill("")
    search.blur()
    capture(page, "main")
    page.locator(".pin-report").click()
    assert page.locator(".pin-report").get_attribute("aria-pressed") == "true"
    page.locator(".metric[data-report=countries]").click()
    page.locator(".country-explorer summary").click()
    page.get_by_label("Filter countries").fill("Canada")
    assert page.locator(".explore-list strong").all_text_contents() == ["Canada"]
    page.locator(".report-tools select").select_option("main")
    page.locator(".station-progress").wait_for()
    page.locator("#load-now").click()
    page.locator('[name=compareCount][value="4"]').evaluate("el=>el.click()")
    for slot, call in zip("BCD", ("9A1A", "DL1ABC", "OH2AA")):
        load(page, slot, call)
    page.locator(".report-tools select").select_option("main")
    page.locator("[data-map-slot=C]").click()
    page.wait_for_function("document.querySelector('.map-pane .meta')?.textContent.includes('DL1ABC')")
    assert page.locator(".station-row").count() == 4
    capture(page, "compare")
    page.locator("#shade").click()
    capture(page, "compare-dark")
    page.locator(".reach [data-entity]").first.press("Enter")
    page.locator(".log-table").first.wait_for()
    browser.close()
if errors:
    raise SystemExit("\n".join(errors))
print("Passed", len(list(out.glob("*.png"))), "captures")
