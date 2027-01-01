"""Restore the upstream YAS gitlink as a plain snapshot, without a nested repo."""
from pathlib import Path
from zipfile import ZipFile
import shutil
from source_assets import fetch

root = Path(__file__).resolve().parents[1]
commit = '21499ec738dc33ffb4aacecb508899c22f08d337'
cache = root / 'cache/source-downloads'
cache.mkdir(exist_ok=True, parents=True)
import argparse
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--scanner', action='store_true', help='Fetch only the optional upstream Tauri scanner')
if parser.parse_args().scanner:
    folder = root / 'mona/src-tauri/binaries'
    folder.mkdir(exist_ok=True, parents=True)
    scanner = fetch(folder, 'yas_artifact.exe',
                    'https://raw.githubusercontent.com/1803233552/genshin_artifact/'
                    'd3c45da072646e468e5c6e864dc33e6ea8110585/src-tauri/binaries/yas_artifact.exe',
                    'ba4ac8d9f15fa3d85cbb5336109f002c0d8b204d7d88463502739ab6fe1d42e0')
    print('Verified:', scanner)
    raise SystemExit(0)

dest = root / 'mona/sub/yas'
if dest.exists() and any(dest.iterdir()):
    raise SystemExit('Existing YAS directory must be preserved. Use a fresh copy.')
archive = fetch(cache, 'yas-' + commit + '.zip', 'https://codeload.github.com/wormtql/yas/zip/' + commit,
                'd4593e1f8a6e406227b2f39c1209e7eb714d731d22d2abf4a9ebbf0b86baa169')
with ZipFile(archive) as z:
    for name in z.namelist():
        relative = name.removeprefix('yas-' + commit + '/')
        if name.endswith('/'):
            continue
        target = dest / relative
        if relative == name or not target.resolve().is_relative_to(dest.resolve()):
            raise ValueError(name)
        target.parent.mkdir(exist_ok=True, parents=True)
        with z.open(name) as src, target.open('xb') as out:
            shutil.copyfileobj(src, out)
print('Recovered upstream YAS 0.1.9 snapshot. Not the yas_core 0.1.14 dependency of Tauri.')
