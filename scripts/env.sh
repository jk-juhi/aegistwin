# Source this file: `source scripts/env.sh`
# Puts user-level toolchains (node, uv, postgres) on PATH for this shell.
export PATH="$HOME/.local/bin:$HOME/.local/opt/node/bin:$HOME/.local/opt/pg17/bin:$PATH"
export AEGIS_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
