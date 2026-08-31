#!/usr/bin/env bash
# Startet den Host-Agent und richtet beim ersten Mal alles ein.
set -euo pipefail
cd "$(dirname "$0")"

PYTHON="${PYTHON:-python3}"
if ! command -v "$PYTHON" >/dev/null 2>&1; then
  echo "Python 3.10 oder neuer wird benoetigt (https://www.python.org/downloads/)" >&2
  exit 1
fi

if [ ! -d ".venv" ]; then
  echo "Richte virtuelle Umgebung ein ..."
  "$PYTHON" -m venv .venv
  ./.venv/bin/python -m pip install --upgrade pip >/dev/null
  ./.venv/bin/pip install -r requirements.txt
fi

exec ./.venv/bin/python run_host.py "$@"
