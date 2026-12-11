#!/usr/bin/env bash
# Run pipeline steps for one area, in order; block steps run once per processing block (areas.json -> lidar_blocks).
#   gis/tools/run_area.sh <area> [step ...]
# Without steps it runs the whole pipeline below. QGIS steps go through tools/run_qgis_step.sh (Flatpak QGIS),
# venv steps through gis/.venv-icesat2. Stops at the first failure. Logs: DIVESPOT_LOG_DIR (default ~/divespot_logs).
set -o pipefail
AREA="${1:?usage: run_area.sh <area> [step ...]}"; shift
GIS="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOGDIR="${DIVESPOT_LOG_DIR:-$HOME/divespot_logs}"; mkdir -p "$LOGDIR"
ALL=(water_products fetch_icesat2_atl24 calibrate_sdb lidar_rasters fetch_pnoa_ortho ortho_rocks seabed_type
     cliff_analysis merge_blocks wave_exposure osm_access s2_timeseries export_app export_tiles export_layers)
BLOCK_STEPS=" lidar_rasters fetch_pnoa_ortho ortho_rocks seabed_type cliff_analysis "
VENV_STEPS=" fetch_icesat2_atl24 s2_timeseries export_tiles "
STEPS=("$@"); [ ${#STEPS[@]} -eq 0 ] && STEPS=("${ALL[@]}")
for s in "${STEPS[@]}"; do [[ " ${ALL[*]} " == *" $s "* ]] || { echo "unknown step: $s (steps: ${ALL[*]})" >&2; exit 2; }; done
NB=$(cd "$GIS" && python3 -B -c "import sys; sys.path.insert(0, 'scripts'); import area_config as a; print(a.load('.', '$AREA').n_blocks)" | tail -1) \
  || { echo "area config error (see above)" >&2; exit 2; }
echo "area $AREA: $NB block(s); steps: ${STEPS[*]}"
export DIVESPOT_AREA="$AREA"
T0=$(date +%s)
run_qgis() { "$GIS/tools/run_qgis_step.sh" "$1" | sed 's/^/  /'; }
run_venv() {
  local log="$LOGDIR/$1_${AREA}_$(date +%Y%m%d_%H%M%S).log"; echo "  log: $log"
  (cd "$GIS" && .venv-icesat2/bin/python -u "scripts/$1.py" > "$log" 2>&1)
}
for s in "${STEPS[@]}"; do
  t=$(date +%s)
  if [ "$s" = fetch_icesat2_atl24 ] && [ -z "${SLIDERULE_GITHUB_TOKEN:-}" ]; then
    echo "STOP before $s: SLIDERULE_GITHUB_TOKEN is not set (SlideRule needs a GitHub login token; export it in"
    echo "     your shell, never write it into a file), then rerun from this step."; exit 3
  fi
  if [[ "$BLOCK_STEPS" == *" $s "* ]]; then
    for b in $(seq 1 "$NB"); do
      echo "$s (block $b/$NB)"; DIVESPOT_BLOCK=$b run_qgis "$s" || { echo "FAILED $s block $b"; exit 1; }
    done
  elif [[ "$VENV_STEPS" == *" $s "* ]]; then
    echo "$s"; run_venv "$s" || { echo "FAILED $s"; exit 1; }
  else
    echo "$s"; run_qgis "$s" || { echo "FAILED $s"; exit 1; }
  fi
  echo "  $s ok in $(( $(date +%s) - t )) s"
done
echo "ALL OK in $(( $(date +%s) - T0 )) s"
