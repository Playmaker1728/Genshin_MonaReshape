"""Offline recovery of a clean checkout. Verify resources before use."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import zipfile

TOOLS = Path(__file__).resolve().parent
HOST = TOOLS.parent
ROOT = HOST.parent
CHILD = HOST / "mona"
STORE = TOOLS / "recovery"


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def verify(path, expected):
    require(path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == expected,
            f"Missing or changed file: {path}")


def create(path, content):
    require(path.resolve().is_relative_to(ROOT), f"Outside project: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as stream:
        stream.write(content)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true", help="Only verify installed resources")
    check = parser.parse_args().check
    meta = json.loads((STORE / "manifest.json").read_bytes())
    verify(STORE / "runtime.zip", meta["hashes"]["runtime.zip"])
    verify(CHILD / "reshape/auto/skyline.exe", meta["skyline"])
    with zipfile.ZipFile(STORE / "runtime.zip") as archive:
        for name, digest in meta["assets"].items():
            target = HOST / name
            if not check and not target.exists():
                content = archive.read(name)
                require(hashlib.sha256(content).hexdigest() == digest, name)
                create(target, content)
            verify(target, digest)
    if not check:
        subprocess.run(["node", HOST / "scripts/init-data.js"], cwd=HOST, check=True)
    print(f"Verified {meta['runtime']} and {len(meta['assets'])} runtime files")


if __name__ == "__main__":
    main()
