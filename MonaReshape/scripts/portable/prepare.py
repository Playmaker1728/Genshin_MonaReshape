"""Prepare pinned portable inputs without an existing installation."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from tempfile import NamedTemporaryFile
from urllib.parse import urlparse
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
VENDOR = ROOT / 'tools/portable'
CACHE = ROOT / 'cache/downloads'
PINS = json.loads((HERE / 'vendor.json').read_bytes())
VERSION = '45.8.3'
ZIP_SHA = 'ecd177071a451c969516cc945187ea1c9dcd5c95804c852081e8d36a994c7600'


def valid(data, digest):
    return sha256(data).hexdigest() == digest.lower()


def download(url, digest):
    with NamedTemporaryFile(dir=CACHE, delete=False) as tmp:
        path = Path(tmp.name)
    try:
        subprocess.run(['curl.exe', '-fsSL', '--proto', '=https', '--retry', '1',
                        '--max-time', '300' if digest == ZIP_SHA else '25',
                        '--output', path, url], check=True, stderr=subprocess.PIPE)
        data = path.read_bytes()
        if not valid(data, digest):
            raise ValueError('SHA-256 mismatch: ' + url)
        return data
    finally:
        path.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--electron-zip', type=Path)
    parser.add_argument('--icons-dir', type=Path, help='Existing pinned icons, indexed by filename')
    parser.add_argument('--offline', action='store_true')
    args = parser.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    mapping = json.loads((HERE / 'offline.js').read_text('utf8').split('const images=', 1)[1].splitlines()[0])
    urls = {}
    for url, name in mapping.items():
        if urlparse(url).hostname not in {'upload-bbs.mihoyo.com','act-webstatic.mihoyo.com','fastcdn.mihoyo.com'}:
            raise ValueError('Unknown icon origin')
        urls.setdefault('resources/app/dist' + name, []).append(url)
    missing = []
    for key, digest in PINS.items():
        target = VENDOR / key
        if not target.resolve().is_relative_to(VENDOR.resolve()):
            raise ValueError(key)
        if target.exists():
            if not valid(target.read_bytes(), digest):
                raise ValueError('Existing file differs, move it aside first: ' + key)
        else:
            missing.append(key)
    name = f'electron-v{VERSION}-win32-x64.zip'
    archive = args.electron_zip or CACHE / name
    if any(k not in urls and '/licenses/' not in k for k in missing):
        if not archive.exists() and not args.offline and not args.electron_zip:
            archive.write_bytes(download(f'https://github.com/electron/electron/releases/download/v{VERSION}/{name}', ZIP_SHA))
        if not valid(archive.read_bytes(), ZIP_SHA):
            raise ValueError('Incorrect Electron archive')
        with ZipFile(archive) as z:
            for key in missing:
                if key not in urls and '/licenses/' not in key:
                    save(key, z.read('electron.exe' if key == 'MonaReshape.exe' else key))
    for key in missing:
        if '/licenses/' in key:
            save(key, (HERE / 'licenses' / Path(key).name).read_bytes())

    def icon(key):
        local = args.icons_dir / Path(key).name if args.icons_dir else None
        if local and local.is_file():
            save(key, local.read_bytes())
            return
        if not args.offline:
            for url in urls[key]:
                try:
                    data = download(url, PINS[key])
                except (subprocess.CalledProcessError, ValueError):
                    continue
                save(key, data)
                return
        return key

    with ThreadPoolExecutor(max_workers=5) as pool:
        failed = list(filter(None, pool.map(icon, [k for k in missing if k in urls])))
    if failed:
        report = CACHE / 'missing-icons.json'
        report.write_text(json.dumps({k: urls[k] for k in failed}, indent=2), 'utf8')
        raise SystemExit(f'{len(failed)} missing or changed icons. Retry or use --icons-dir. See {report}')
    print('Verified', len(PINS), 'portable inputs')


def save(key, data):
    if not valid(data, PINS[key]):
        raise ValueError('Unexpected dependency: ' + key)
    path = VENDOR / key
    path.parent.mkdir(exist_ok=True, parents=True)
    with path.open('xb') as f:
        f.write(data)


if __name__ == '__main__':
    main()
