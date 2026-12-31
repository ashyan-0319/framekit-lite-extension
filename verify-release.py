"""Offline release checks. Run in the repository root after npm run package."""
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZipFile


def require(condition, message):
    if not condition:
        raise SystemExit(message)


version = json.loads(Path("package.json").read_text())["version"]
name = f"Framekit-Lite-{version}-Codex"
root = name + "/"
with ZipFile(Path("dist", name + ".zip")) as z:
    require(z.testzip() is None, "Corrupt archive")
    entries = z.namelist()
    require(len(entries) == len(set(entries)), "Duplicate ZIP entry")
    paths = set()
    for entry in entries:
        require(entry.startswith(root), "Unexpected top-level folder")
        path = entry[len(root):]
        require(re.fullmatch(r"[a-zA-Z0-9_./-]+", path) and not path.startswith("/")
                and ".." not in path.split("/"), f"Invalid ZIP path {path}")
        paths.add(path)

    payload = {p for p in paths if p.startswith("Framekit-Lite/")}
    require(len(payload) == 12, "Unexpected runtime file count")
    require(paths - payload == {"README.txt", "INSTALL-CODEX.md", "PRIVACY.md",
                               "examples/playground.html", "examples/palette.json",
                               "SHA256SUMS.txt"}, "Unexpected package documents")
    expected = []
    for key in sorted(paths - {"SHA256SUMS.txt"}):
        raw = z.read(root + key)
        source = Path("dist", key) if key in payload else Path(key)
        require(raw == source.read_bytes(), f"Content mismatch {key}")
        expected.append(f"{hashlib.sha256(raw).hexdigest()}  {key}\n")
    require(z.read(root + "SHA256SUMS.txt") == "".join(expected).encode(), "Checksum mismatch")
    manifest = json.loads(z.read(root + "Framekit-Lite/manifest.json"))
    require(manifest["version"] == version and manifest["manifest_version"] == 3, "Version mismatch")
    require(set(manifest["permissions"]) == {"activeTab", "scripting", "sidePanel"}
            and set(manifest["optional_host_permissions"]) == {"https://*/*", "http://*/*"}
            and not any(manifest.get(k) for k in ("host_permissions", "content_scripts", "optional_permissions")),
            "Review extension permission changes before packaging")
    notices = z.read(root + "Framekit-Lite/NOTICES.txt")
    for license_file in ("LICENSE", "vendor/LICENSE.devstyle", "node_modules/lucide/LICENSE",
                         "node_modules/parse5/LICENSE", "node_modules/entities/LICENSE"):
        require(Path(license_file).read_bytes().replace(b"\r\n", b"\n") in notices.replace(b"\r\n", b"\n"),
                f"Missing notice for {license_file}")

for md in [*Path(".").glob("*.md"), *Path("docs").glob("*.md")]:
    for url in re.findall(r"\]\(([^)]+)\)", md.read_text(encoding="utf-8")):
        if not url.startswith(("https://", "http://", "#")):
            require((md.parent / url.split("#")[0]).is_file(), f"Broken link in {md}: {url}")
print("Release files, permissions, checksums, third-party notices and local links passed")
