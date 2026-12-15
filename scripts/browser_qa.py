#!/usr/bin/env python3
"""Exercise the real Web Audio suite and UI using an installed Google Chrome.

QA-only dependency: playwright==1.66.0. No browser download or application
dependency is required. This starts and stops the lab's loopback-only server.
Run: python scripts/browser_qa.py --output qa-artifacts
"""

import argparse
import json
import pathlib
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from importlib.metadata import version

from playwright.sync_api import sync_playwright


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2) + "\n", encoding="utf-8")


def wait_for_server(process, url):
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        require(process.poll() is None, "Local server exited before it was ready.")
        try:
            with urllib.request.urlopen(url, timeout=1) as response:
                if response.status == 200:
                    return
        except (urllib.error.URLError, TimeoutError):
            pass
        time.sleep(0.1)
    raise TimeoutError("Local server was not ready within 15 seconds.")


def wait_for_render(page):
    page.wait_for_function(
        "document.getElementById('render-status').textContent.startsWith('Complete.')",
        timeout=20_000,
    )


def run_browser_checks(chrome, base_url, output, summary):
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=chrome, headless=True)
        summary["browser"] = browser.version
        page = None

        def observe(context):
            context.set_default_timeout(10_000)
            context.on("request", lambda request: summary["external_requests"].append(request.url)
                       if not request.url.startswith(base_url + "/") else None)
            context.on("page", lambda tab: tab.on(
                "pageerror", lambda error: summary["page_errors"].append(str(error))))
            context.on("console", lambda message: summary["console_errors"].append(message.text)
                       if message.type == "error" else None)

        try:
            desktop = browser.new_context(
                viewport={"width": 1440, "height": 1050}, locale="en-US", device_scale_factor=1)
            observe(desktop)
            page = desktop.new_page()
            page.goto(base_url + "/", wait_until="networkidle")
            wait_for_render(page)
            initial = {key: page.locator("#" + key).inner_text() for key in (
                "implicit-level", "explicit-level", "implicit-error", "explicit-error",
                "implicit-badge", "explicit-badge", "render-status")}
            summary["initial"] = initial
            require(initial["implicit-badge"] == "Differs", initial)
            require(initial["explicit-badge"] == "Matches", initial)
            require(initial["implicit-level"] == "+3.01 dB", initial)
            require(initial["explicit-error"] == "0", initial)
            require(not page.locator("#play-reference").is_disabled(), "Fresh results cannot be played.")
            summary["canvas"] = page.locator("#waveform").evaluate("""node => {
                const data = node.getContext('2d').getImageData(0, 0, node.width, node.height).data;
                let painted = 0;
                for (let i = 3; i < data.length; i += 4) if (data[i] > 0) painted++;
                return {width: node.width, height: node.height, painted};
            }""")
            require(summary["canvas"]["painted"] > 1000, "Waveform canvas was not painted.")
            page.screenshot(path=str(output / "desktop.png"), full_page=True)

            page.locator("#fixture").select_option("stereo-distinct")
            require(page.locator("#play-reference").is_disabled(), "Stale reference playback was enabled.")
            require(page.locator("#play-bypassed").is_disabled(), "Stale bypass playback was enabled.")
            page.locator("#run").click()
            wait_for_render(page)
            require(page.locator("#implicit-badge").inner_text() == "Matches", "Stereo control differs.")
            require(page.locator("#explicit-badge").inner_text() == "Matches", "Explicit stereo control differs.")
            page.locator("#fixture").select_option("silence")
            page.locator("#run").click()
            wait_for_render(page)
            require(page.locator("#explicit-level").inner_text() == "Silent", "Silence is mislabeled.")
            page.locator("#fixture").select_option("mono-tone")
            page.locator("#sample-rate").select_option("44100")
            page.locator("#run").click()
            wait_for_render(page)
            require("17,640 frames" in page.locator("#render-status").inner_text(), "44.1 kHz render length differs.")
            page.locator("#explicit-card").click()
            page.locator('[data-channel="1"]').click()
            require(page.locator("#scope-title").inner_text() == "Explicit stereo graph", "Graph selection failed.")
            require(page.locator('[data-channel="1"]').get_attribute("aria-pressed") == "true", "Channel selection failed.")
            require(page.locator("#channel-metrics tr").count() == 2, "Both output channels are not shown.")
            page.locator("#play-reference").click()
            page.wait_for_function("document.getElementById('play-status').textContent.startsWith('Playing reference')")
            page.locator("#stop").click()
            require(page.locator("#play-status").inner_text() == "Playback at 12% gain", "Stop control failed.")

            mobile = browser.new_context(
                viewport={"width": 390, "height": 844}, locale="en-US",
                device_scale_factor=1, is_mobile=True, has_touch=True)
            observe(mobile)
            page = mobile.new_page()
            page.goto(base_url + "/", wait_until="networkidle")
            wait_for_render(page)
            overflow = page.evaluate(
                "({scroll: document.documentElement.scrollWidth, viewport: window.innerWidth})")
            summary["mobile_layout"] = overflow
            require(overflow["scroll"] <= overflow["viewport"], "Mobile page overflows horizontally.")
            for selector in ("#fixture", "#run", "#implicit-card", "#explicit-card", "#waveform"):
                box = page.locator(selector).bounding_box()
                require(box and box["width"] > 0 and box["x"] >= -1
                        and box["x"] + box["width"] <= 391, f"Mobile control is clipped: {selector}")
            page.screenshot(path=str(output / "mobile.png"), full_page=True)
            page.locator("#explicit-card").tap()
            require(page.locator("#explicit-card").get_attribute("aria-pressed") == "true", "Mobile tap failed.")
            mobile.close()

            page = desktop.new_page()
            page.goto(base_url + "/tests/browser.html", wait_until="networkidle")
            page.locator("#run-tests").click()
            page.wait_for_function(
                "['passed', 'failed', 'error'].includes(document.documentElement.dataset.testState)",
                timeout=60_000,
            )
            report = json.loads(page.locator("#results").inner_text())
            write_json(output / "browser-results.json", report)
            summary["browser_suite"] = {key: report.get(key) for key in ("passed", "failed", "total", "sampleRates")}
            require(page.locator("html").get_attribute("data-test-state") == "passed", "Browser audio suite failed; see browser-results.json.")
            require(report.get("total") == 118 and report.get("passed") == 118
                    and report.get("failed") == 0, "Expected all 118 real browser audio checks to pass.")
            require(sorted(report.get("sampleRates", [])) == [44100, 48000], "Both sample rates were not exercised.")
            require(len(report.get("cases", [])) == 118
                    and all(case.get("pass") is True for case in report["cases"]), "Incomplete browser test evidence.")
            require(not summary["page_errors"], summary["page_errors"])
            require(not summary["console_errors"], summary["console_errors"])
            require(not summary["external_requests"], summary["external_requests"])
            summary["ui_checks"] = [
                "Mono mismatch and explicit fix", "Painted waveform", "Stale playback disabled",
                "Stereo and silence controls", "44.1 kHz render length", "Graph and channel selection",
                "Both-channel measurements", "User-initiated play and stop", "390px mobile layout and tap",
                "No external requests or browser errors",
            ]
        except Exception:
            if page and not page.is_closed():
                try:
                    page.screenshot(path=str(output / "failure.png"), full_page=True, timeout=5_000)
                except Exception:
                    pass
            raise
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=pathlib.Path, default=pathlib.Path("qa-artifacts"))
    parser.add_argument("--chrome", help="Optional path to an installed Google Chrome executable")
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    root = pathlib.Path(__file__).resolve().parents[1]
    summary = {"status": "failed", "playwright": version("playwright"), "page_errors": [],
               "console_errors": [], "external_requests": []}
    process = None
    try:
        chrome = args.chrome or shutil.which("google-chrome") or shutil.which("google-chrome-stable")
        require(chrome is not None, "Google Chrome is not installed; this QA script does not download browsers.")
        with (output / "server.log").open("w", encoding="utf-8") as server_log:
            process = subprocess.Popen(
                ["node", "scripts/serve.mjs", "--port", "4173"], cwd=root,
                stdout=server_log, stderr=subprocess.STDOUT,
            )
            base_url = "http://127.0.0.1:4173"
            wait_for_server(process, base_url + "/")
            run_browser_checks(chrome, base_url, output, summary)
        summary["status"] = "passed"
    except Exception as error:
        summary["error"] = str(error)
    finally:
        if process and process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)
        write_json(output / "summary.json", summary)
    print(json.dumps(summary, indent=2))
    return 0 if summary["status"] == "passed" else 1


if __name__ == "__main__":
    sys.exit(main())
