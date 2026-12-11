#!/usr/bin/env bash
# Run one pipeline step headless in the Flatpak QGIS 4.4 (org.qgis.qgis), like the QGIS Python console.
#   gis/tools/run_qgis_step.sh <script name without .py>          e.g. cliff_analysis
#   DIVESPOT_AREA=porto_cristo gis/tools/run_qgis_step.sh water_products
# Options (environment): DIVESPOT_AREA (default from areas.json), DIVESPOT_BLOCK (block steps), DIVESPOT_PYLIB (default gis/tools/pylib-flatpak),
# DIVESPOT_LOG_DIR (default ~/divespot_logs). The log is <step>_<area>_<time>.log; the exit code is the step's.
set -o pipefail
STEP="${1:?usage: run_qgis_step.sh <script name without .py>}"
STEP="${STEP%.py}"
GIS="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYLIB="${DIVESPOT_PYLIB:-$GIS/tools/pylib-flatpak}"
LOGDIR="${DIVESPOT_LOG_DIR:-$HOME/divespot_logs}"
[ -f "$GIS/scripts/$STEP.py" ] || { echo "no such step: $GIS/scripts/$STEP.py" >&2; exit 2; }
flatpak info org.qgis.qgis >/dev/null 2>&1 || { echo "Flatpak QGIS (org.qgis.qgis) is not installed" >&2; exit 2; }
[ -d "$PYLIB/scipy" ] || echo "warning: no scipy in $PYLIB (see gis/README.md -> Running steps headless)" >&2
ENVS=(--env=PYTHONPATH="/app/share/qgis/python:$PYLIB" --env=QT_QPA_PLATFORM=offscreen --env=PYTHONUNBUFFERED=1
      --env=MPLBACKEND=Agg)
[ -n "${DIVESPOT_AREA:-}" ] && ENVS+=(--env=DIVESPOT_AREA="$DIVESPOT_AREA")
[ -n "${DIVESPOT_BLOCK:-}" ] && ENVS+=(--env=DIVESPOT_BLOCK="$DIVESPOT_BLOCK")
[ -n "${DIVESPOT_ROOT:-}" ] && ENVS+=(--env=DIVESPOT_ROOT="$DIVESPOT_ROOT")
mkdir -p "$LOGDIR"
LOG="$LOGDIR/${STEP}_${DIVESPOT_AREA:-default}${DIVESPOT_BLOCK:+_b$DIVESPOT_BLOCK}_$(date +%Y%m%d_%H%M%S).log"
echo "log: $LOG"
flatpak run "${ENVS[@]}" --command=python3 org.qgis.qgis "$GIS/tools/run_qgis_step.py" \
  "$GIS/cliff_dive_spot_finder.qgz" "$STEP" 2>&1 \
  | grep --line-buffered -vE '^(Gtk|libEGL|MESA|QStandardPaths)' > "$LOG"
rc=${PIPESTATUS[0]}
echo "exit $rc" >> "$LOG"
exit $rc
