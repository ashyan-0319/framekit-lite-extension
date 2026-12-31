"""Create a portable Chrome extension ZIP from a fresh dist build."""
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

dist = Path("dist")
ext = dist / "Framekit-Lite"
manifest = json.loads((ext / "manifest.json").read_text())
version = manifest["version"]
if version != json.loads(Path("package.json").read_text())["version"]:
    raise SystemExit("Extension and package versions differ")

files = [
    "NOTICES.txt", "manifest.json", "panel.html", "panel.css", "panel.js",
    "worker.js", "parser.js", "pick.js", "icons/16.png", "icons/32.png",
    "icons/48.png", "icons/128.png",
]
payload = {}

for name in sorted(files):
    path = ext / name
    if not path.is_file() or path.is_symlink():
        raise SystemExit(f"Invalid build file: {name}")
    data = path.read_bytes()
    key = "Framekit-Lite/" + name
    payload[key] = data

for doc in ("INSTALL-CODEX.md", "README.txt"):
    payload[doc] = Path(doc).read_text(encoding="utf-8").encode()
    if version.encode() not in payload[doc]:
        raise SystemExit(f"Update version in {doc}")

for name in ("PRIVACY.md", "examples/palette.json", "examples/playground.html"):
    payload[name] = Path(name).read_bytes()
payload["SHA256SUMS.txt"] = "".join(
    f"{hashlib.sha256(data).hexdigest()}  {key}\n"
    for key, data in sorted(payload.items())
).encode()

root = f"Framekit-Lite-{version}-Codex"
target = dist / (root + ".zip")
with ZipFile(target, "w") as archive:
    for name, data in payload.items():
        item = ZipInfo(root + "/" + name)
        item.create_system = 3
        item.external_attr = 0o100644 << 16
        archive.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=9)
print(hashlib.sha256(target.read_bytes()).hexdigest(), target)
