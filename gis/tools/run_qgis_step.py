"""Run one Dive Spot Finder pipeline step headless inside the Flatpak QGIS, like the Python console.

Usage (from the host):
    gis/tools/run_qgis_step.sh <script name without .py>   (see gis/README.md)

Starts QgsApplication, initialises Processing (checks the PDAL provider), opens the project, then runs
    exec(open(QgsProject.instance().homePath() + "/scripts/<script>.py", encoding="utf-8").read())
in a namespace that mimics the QGIS Python console (qgis.core / qgis.gui / PyQt star imports, processing).
A background thread logs memory (process RSS and system MemAvailable) every 15 s and keeps the peaks.
"""
import os
import sys
import threading
import time
import traceback

PROJECT, SCRIPT = sys.argv[1], sys.argv[2]

_mem = {"peak_rss": 0, "min_avail": 1 << 62, "stop": False}


def _read_kb(path, key):
    with open(path) as f:
        for line in f:
            if line.startswith(key):
                return int(line.split()[1])
    return 0


def _monitor():
    last = 0.0
    while not _mem["stop"]:
        rss = _read_kb("/proc/self/status", "VmRSS:")
        avail = _read_kb("/proc/meminfo", "MemAvailable:")
        _mem["peak_rss"] = max(_mem["peak_rss"], rss)
        _mem["min_avail"] = min(_mem["min_avail"], avail)
        if time.time() - last >= 15:
            print(f"[mem] {time.strftime('%H:%M:%S')} rss {rss / 1e6:.2f} GB, system available {avail / 1e6:.2f} GB",
                  flush=True)
            last = time.time()
        time.sleep(1)


threading.Thread(target=_monitor, daemon=True).start()
t0 = time.time()

from qgis.core import QgsApplication, QgsProject  # noqa: E402

QgsApplication.setPrefixPath("/app", True)
app = QgsApplication([], False)
app.initQgis()

sys.path.append("/app/share/qgis/python/plugins")
from processing.core.Processing import Processing  # noqa: E402

Processing.initialize()
pdal = QgsApplication.processingRegistry().providerById("pdal")
print(f"[runner] QGIS {__import__('qgis.core').core.Qgis.version()}, PDAL provider: {pdal is not None}", flush=True)

if not QgsProject.instance().read(PROJECT):
    print("[runner] could not open project", PROJECT, flush=True)
    sys.exit(2)
home = QgsProject.instance().homePath()
print(f"[runner] project home: {home}", flush=True)

# namespace like the QGIS Python console
ns = {"__name__": "__main__", "__builtins__": __builtins__}
exec("from qgis.core import *\nfrom qgis.gui import *\nfrom qgis.PyQt.QtCore import *\n"
     "from qgis.PyQt.QtGui import *\nfrom qgis.PyQt.QtWidgets import *\nimport processing\n", ns)
ns["iface"] = None  # no GUI; none of the pipeline steps use iface

code = 0
print(f"[runner] start {SCRIPT}.py at {time.strftime('%H:%M:%S')}", flush=True)
try:
    exec(open(QgsProject.instance().homePath() + f"/scripts/{SCRIPT}.py", encoding="utf-8").read(), ns)
except SystemExit as e:
    code = e.code if isinstance(e.code, int) else 1
except Exception:  # noqa: BLE001
    traceback.print_exc()
    code = 1
_mem["stop"] = True
print(f"[runner] {SCRIPT}.py {'OK' if code == 0 else 'FAILED'} in {time.time() - t0:.0f} s; "
      f"peak rss {_mem['peak_rss'] / 1e6:.2f} GB, min system available {_mem['min_avail'] / 1e6:.2f} GB", flush=True)
app.exitQgis()
os._exit(code)
