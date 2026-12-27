#!/bin/zsh
set -eu
cd "${0:A:h:h}"
# Use only the test profile. Never start or install a service automatically.
case "${1:-start}" in
  start) set -- gateway run --bind loopback --port 19789 --allow-unconfigured ;;
  ui) set -- dashboard ;;
  setup) set -- onboard --no-install-daemon ;;
  *) echo 'usage: fork-tools/local.zsh [start|ui|setup]' >&2; exit 2 ;;
esac
exec env -i HOME="$HOME" USER="$USER" PATH="$PATH" TERM="${TERM:-xterm}" LANG="${LANG:-en_US.UTF-8}" TMPDIR="${TMPDIR:-/tmp}" OPENCLAW_STATE_DIR="$HOME/.openclaw-oc-test" OPENCLAW_CONFIG_PATH="$HOME/.openclaw-oc-test/openclaw.json" OPENCLAW_GATEWAY_PORT=19789 node openclaw.mjs --profile oc-test "$@"
