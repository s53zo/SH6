#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
resolver="${root}/scripts/resolve-agent-browser.sh"
fixture="$(mktemp -d)"
trap 'rm -rf "${fixture}"' EXIT
mkdir "${fixture}/bin"
ln -s "$(command -v mkdir)" "${fixture}/bin/mkdir"
cat > "${fixture}/bin/npm" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
[[ "$1" == install && "$2" == --prefix && "$4" == --save-exact && "$5" == agent-browser@0.9.2 ]]
[[ "${npm_config_cache}" == "${NPM_CACHE_DIR}" ]]
mkdir -p "$3/node_modules/.bin"
/bin/ln -s "$0" "$3/node_modules/.bin/agent-browser"
STUB
chmod +x "${fixture}/bin/npm"
ln -s "${BASH}" "${fixture}/bin/bash"

resolve_browser() {
  PATH="${fixture}/bin" HOME="${fixture}/home" NPM_CACHE_DIR="${fixture}/cache" bash "${resolver}"
}
unset AGENT_BROWSER_TOOL_DIR AGENT_BROWSER_BIN
expected="${fixture}/home/.cache/sh6/agent-browser-0.9.2/node_modules/.bin/agent-browser"
[[ "$(resolve_browser)" == "${expected}" ]]
[[ "$(resolve_browser)" == "${expected}" ]]
[[ "$(AGENT_BROWSER_TOOL_DIR="${fixture}/tool path" resolve_browser)" == "${fixture}/tool path/node_modules/.bin/agent-browser" ]]
ln -s "${fixture}/bin/npm" "${fixture}/bin/agent-browser"
[[ "$(resolve_browser)" == "${fixture}/bin/agent-browser" ]]
[[ "$(AGENT_BROWSER_BIN="${expected}" resolve_browser)" == "${expected}" ]]
echo 'Agent Browser resolution and pinned fallback passed.'
