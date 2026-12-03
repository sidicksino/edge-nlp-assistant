"""The version must be the same in the 4 places that show it (and match the git tag).

    python packaging/check_version.py [v0.2.0]
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
found = {
    "backend/__init__.py": re.search(r'VERSION = "([^"]+)"', (ROOT / "backend/__init__.py").read_text())[1],
    "desktop/package.json": json.loads((ROOT / "desktop/package.json").read_text())["version"],
    "desktop/src-tauri/tauri.conf.json": json.loads((ROOT / "desktop/src-tauri/tauri.conf.json").read_text())["version"],
    "desktop/src-tauri/Cargo.toml": re.search(r'^version = "([^"]+)"', (ROOT / "desktop/src-tauri/Cargo.toml").read_text(), re.M)[1],
}
if len(sys.argv) > 1:
    found["git tag"] = sys.argv[1].removeprefix("refs/tags/").lstrip("v")
for where, v in found.items():
    print(f"{v:>10}  {where}")
if len(set(found.values())) != 1:
    sys.exit("Versions differ: update them all to the same number.")
print("OK: one version everywhere")
