#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${COMPARE_INSIGHTS_VIEW_SMOKE_PORT:-8822}"
URL="http://127.0.0.1:${PORT}/tests/compare-insights-view-smoke.html"
SESSION="sh6-compare-insights-view-smoke-$RANDOM-$RANDOM"
SERVER_LOG="${COMPARE_INSIGHTS_VIEW_SMOKE_SERVER_LOG:-/tmp/sh6-compare-insights-view-smoke-server.log}"
AGENT_BROWSER_BIN="$(bash "${ROOT_DIR}/scripts/resolve-agent-browser.sh")"
HTTP_PID=""

cleanup() {
  [[ -z "${HTTP_PID}" ]] || kill "${HTTP_PID}" >/dev/null 2>&1 || true
  [[ -z "${AGENT_BROWSER_BIN}" ]] || "${AGENT_BROWSER_BIN}" --session "${SESSION}" close >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[compare-insights-view-smoke] Starting static server at ${URL}"
python3 -m http.server "${PORT}" --bind 127.0.0.1 --directory "${ROOT_DIR}" >"${SERVER_LOG}" 2>&1 &
HTTP_PID="$!"
sleep 1
kill -0 "${HTTP_PID}" >/dev/null 2>&1 || { echo "Server failed; see ${SERVER_LOG}" >&2; exit 1; }

"${AGENT_BROWSER_BIN}" --session "${SESSION}" open "${URL}" >/dev/null
"${AGENT_BROWSER_BIN}" --session "${SESSION}" wait "#status" >/dev/null
"${AGENT_BROWSER_BIN}" --session "${SESSION}" wait 250 >/dev/null

for width in 375 768 1024 1440; do
  "${AGENT_BROWSER_BIN}" --session "${SESSION}" set viewport "${width}" 900 >/dev/null
  "${AGENT_BROWSER_BIN}" --session "${SESSION}" wait 100 >/dev/null
  viewport_result="$("${AGENT_BROWSER_BIN}" --session "${SESSION}" eval "window.recordCompareInsightsViewport(${width})" 2>/dev/null | tr -d '\r')"
  echo "[compare-insights-view-smoke] viewport=${width} result=${viewport_result}"
done

"${AGENT_BROWSER_BIN}" --session "${SESSION}" eval "window.finishCompareInsightsViewSmoke()" >/dev/null
status="$("${AGENT_BROWSER_BIN}" --session "${SESSION}" get text "#status" 2>/dev/null | tr -d '\r' | tail -n 1 | sed -E 's/^[[:space:]]+|[[:space:]]+$//g')"
result_json="$("${AGENT_BROWSER_BIN}" --session "${SESSION}" get text "#result" 2>/dev/null | tr -d '\r')"
echo "[compare-insights-view-smoke] status=${status}"
echo "${result_json}"
[[ "${status}" == "PASS" ]] || { echo "[compare-insights-view-smoke] FAIL" >&2; exit 1; }
echo "[compare-insights-view-smoke] PASS"
