"""Verify loose runtime files, or explicitly export/import an offline archive."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile

HOST = Path(__file__).resolve().parents[1]
STORE = HOST / 'tools/recovery'
MANIFEST = STORE / 'build-manifest.json'
ARCHIVE = STORE / 'runtime.zip'
INDEX = 'mona/reshape/auto/skyline.exe'
RELEASE = 'mona/reshape/release.json'


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def target(name):
    p = HOST / name
    require(p.resolve().is_relative_to(HOST) and ':' not in name and
            '\\' not in name and '..' not in name.split('/') and
            (name in (INDEX, RELEASE) or name.startswith(
                ('dist/', 'tools/webview/', 'tools/node_modules/'))),
            f'Unexpected asset path: {name}')
    return p


def verify(files):
    for name, expected in files.items():
        p = target(name)
        require(p.is_file() and sha(p.read_bytes()) == expected,
                f'Missing or changed file: {name}')
    release = json.loads(target(RELEASE).read_bytes())
    require(release['runtimeSha'] == files['dist/' + release['wasm']] and
            release['skyline'] == files[INDEX], 'Inconsistent runtime metadata')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--check', action='store_true', help='Verify files without a ZIP')
    group.add_argument('--pack', action='store_true', help='Create optional recovery archive')
    args = parser.parse_args()
    require(MANIFEST.is_file(), 'Missing build-manifest.json. Build from source or supply the recovery pair.')
    meta = json.loads(MANIFEST.read_bytes())
    require(meta['inputs'] == sha((HOST / 'config/dependencies.json').read_bytes()),
            'Dependency manifest differs from this build')
    files = meta['assets']
    if args.check or args.pack:
        verify(files)
        if args.pack:
            with ZipFile(ARCHIVE, 'x', compression=ZIP_DEFLATED) as z:
                for name in sorted(files):
                    z.write(target(name), name)
            print('Created', ARCHIVE)
    else:
        require(ARCHIVE.is_file(), 'Missing optional runtime.zip')
        with ZipFile(ARCHIVE) as z:
            require(sorted(z.namelist()) == sorted(files), 'Unexpected archive entries')
            # Check the complete input and all conflicts before creating files.
            for name, expected in files.items():
                p = target(name)
                require(sha(z.read(name)) == expected, f'Corrupt archive member: {name}')
                require(not p.exists() or sha(p.read_bytes()) == expected,
                        f'Existing file differs: {name}')
            for name in files:
                p = target(name)
                if not p.exists():
                    p.parent.mkdir(parents=True, exist_ok=True)
                    with p.open('xb') as f:
                        f.write(z.read(name))
        verify(files)
        subprocess.run(['node', HOST / 'scripts/init-data.js'], cwd=HOST, check=True)
    print(f"Verified {meta['runtime']} and {len(files)} runtime files")


if __name__ == '__main__':
    main()
