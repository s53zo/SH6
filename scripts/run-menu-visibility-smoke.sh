#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${MENU_VISIBILITY_SMOKE_PORT:-8805}"
URL="http://127.0.0.1:${PORT}/tests/menu-visibility-smoke.html"
SESSION="sh6-menu-visibility-smoke-$RANDOM-$RANDOM"
SERVER_LOG="${MENU_VISIBILITY_SMOKE_SERVER_LOG:-/tmp/sh6-menu-visibility-smoke-server.log}"
AGENT_BROWSER_BIN="$(bash "${ROOT_DIR}/scripts/resolve-agent-browser.sh")"
HTTP_PID=""

cleanup() {
  if [[ -n "${HTTP_PID}" ]]; then
    kill "${HTTP_PID}" >/dev/null 2>&1 || true
  fi
  if [[ -n "${AGENT_BROWSER_BIN}" ]]; then
    "${AGENT_BROWSER_BIN}" --session "${SESSION}" close >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

run_ab() {
  "${AGENT_BROWSER_BIN}" "$@"
}

echo "[menu-visibility-smoke] Starting static server at ${URL}"
python3 -m http.server "${PORT}" --bind 127.0.0.1 --directory "${ROOT_DIR}" >"${SERVER_LOG}" 2>&1 &
HTTP_PID="$!"
sleep 1

if ! kill -0 "${HTTP_PID}" >/dev/null 2>&1; then
  echo "[menu-visibility-smoke] Failed to start local server. See ${SERVER_LOG}" >&2
  exit 1
fi

run_ab install >/dev/null 2>&1 || true
run_ab --session "${SESSION}" open "${URL}" >/dev/null
run_ab --session "${SESSION}" wait "#status" >/dev/null

deadline=$((SECONDS + 90))
status=""
while (( SECONDS < deadline )); do
  status="$(run_ab --session "${SESSION}" get text "#status" 2>/dev/null | tr -d '\r' | tail -n 1 | sed -E 's/^[[:space:]]+|[[:space:]]+$//g')"
  if [[ "${status}" == "PASS" || "${status}" == "FAIL" ]]; then
    break
  fi
  sleep 1
done

result_json="$(run_ab --session "${SESSION}" get text "#result" 2>/dev/null | tr -d '\r')"
echo "[menu-visibility-smoke] status=${status}"
echo "${result_json}"

if [[ "${status}" != "PASS" ]]; then
  echo "[menu-visibility-smoke] Browser smoke test failed." >&2
  exit 1
fi

echo "[menu-visibility-smoke] PASS"
