#!/usr/bin/env bash
# Print only the executable path on stdout, so callers can capture it safely.
set -euo pipefail

if [[ -n "${AGENT_BROWSER_BIN:-}" ]]; then
  command -v "${AGENT_BROWSER_BIN}" || {
    echo 'AGENT_BROWSER_BIN must name an executable.' >&2
    exit 1
  }
  exit 0
fi
if command -v agent-browser; then
  exit 0
fi

version=0.9.2
tool_dir="${AGENT_BROWSER_TOOL_DIR:-${HOME}/.cache/sh6/agent-browser-${version}}"
binary="${tool_dir}/node_modules/.bin/agent-browser"
umask 077
mkdir -p "${tool_dir}"
if [[ ! -O "${tool_dir}" || -L "${tool_dir}" ]]; then
  echo 'Set AGENT_BROWSER_TOOL_DIR to a directory you own.' >&2
  exit 1
fi
if [[ ! -x "${binary}" ]]; then
  if ! command -v npm >/dev/null; then
    echo 'Install agent-browser or npm, or set AGENT_BROWSER_BIN to a trusted executable.' >&2
    exit 1
  fi
  npm_config_cache="${NPM_CACHE_DIR:-${npm_config_cache:-${tool_dir}/npm-cache}}" \
    npm install --prefix "${tool_dir}" --save-exact "agent-browser@${version}" >&2
fi
if [[ ! -x "${binary}" ]]; then
  echo "Missing browser executable at ${binary}" >&2
  exit 1
fi
printf '%s\n' "${binary}"
