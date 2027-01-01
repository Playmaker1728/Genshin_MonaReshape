"""Install only the pinned Windows GNU Rust components, without rustup or PATH changes."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "tools"
DEST = TOOLS / "rustlocal"
PIN = ROOT / "config/rust-gnu.json"


def verify(toolchain):
    for name in ("rustc", "cargo"):
        text = subprocess.check_output([toolchain / "bin" / (name + ".exe"), "--version"], text=True)
        if text.split()[:2] != [name, "1.87.0"]:
            raise RuntimeError(text)
        print(text.strip())


def unpack(package, source, output):
    component = "rust-std-x86_64-pc-windows-gnu" if package == "rust-std" else package
    prefix = source.name.removesuffix(".tar.xz") + "/" + component + "/"
    with tarfile.open(source, "r|xz") as tar:
        for member in tar:
            if not member.isfile() or not member.name.startswith(prefix):
                continue
            parts = member.name[len(prefix):].split("/")
            if parts[0] not in ("bin", "lib", "etc", "share", "libexec"):
                continue
            target = output.joinpath(*parts)
            if not target.resolve().is_relative_to(output):
                raise ValueError(member.name)
            target.parent.mkdir(parents=True, exist_ok=True)
            with tar.extractfile(member) as src, target.open("xb") as dst:
                shutil.copyfileobj(src, dst)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--online", action="store_true", help="Download from static.rust-lang.org")
    mode.add_argument("--from-dir", type=Path, help="Read the three pinned tar.xz archives")
    args = parser.parse_args()
    if os.name != "nt" or TOOLS.resolve().parent != ROOT:
        raise SystemExit("Requires a local Windows x64 project directory")
    if DEST.exists():
        verify(DEST)
        return
    with tempfile.TemporaryDirectory(dir=TOOLS, prefix=".rust-") as temp:
        output = Path(temp) / "toolchain"
        for name, pin in json.loads(PIN.read_bytes()).items():
            url = pin["url"]
            if not url.startswith("https://static.rust-lang.org/dist/"):
                raise ValueError("Unknown distribution URL")
            source = (args.from_dir or Path(temp)) / url.rsplit("/", 1)[-1]
            if args.online:
                with urllib.request.urlopen(url, timeout=90) as response, source.open("xb") as dst:
                    shutil.copyfileobj(response, dst)
            with source.open("rb") as f:
                if hashlib.file_digest(f, "sha256").hexdigest() != pin["sha256"]:
                    raise ValueError("Checksum mismatch: " + str(source))
            unpack(name, source, output)
        verify(output)
        output.rename(DEST)
    print("Installed project-local Rust. Build with scripts/build-core.ps1.")


if __name__ == "__main__":
    main()
