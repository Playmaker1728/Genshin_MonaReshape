"""Build a Windows x64 portable release from explicitly selected resources."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED
import sys
sys.dont_write_bytecode = True
from compression import add_files

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
VENDOR = ROOT / 'tools/portable'
APP = 'resources/app/'
OUT = ROOT / 'build/portable'


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest().upper()


def dependencies(source):
    for key, sha in json.loads((HERE / 'vendor.json').read_text()).items():
        path = source / key
        if digest(path) != sha.upper():
            raise ValueError(f'Unexpected dependency: {key}')
        if source != VENDOR:
            dest = VENDOR / key
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, dest)
        yield key, path


def pack(target):
    pages = json.loads(subprocess.check_output(['node', HERE / 'pages.cjs']))
    files = dict(dependencies(VENDOR))
    for name in ('main.js', 'worker.js', 'package.json'):
        files[APP + name] = HERE / name
    manifest = json.loads((ROOT / 'tools/recovery/build-manifest.json').read_text('utf8'))
    for key, sha in manifest['assets'].items():
        if not key.startswith('dist/') or '-legacy.' in key:
            continue
        path = ROOT / key
        if digest(path) != sha.upper():
            raise ValueError(f'Unexpected asset: {key}')
        if key[5:] not in pages and path.suffix in {'.js','.css','.wasm','.ico','.webp','.png','.svg','.woff2','.jpg'}:
            files[APP + key] = path
    release = json.loads((ROOT / 'mona/reshape/release.json').read_text())
    if digest(files[APP+'dist/'+release['wasm']]) != release['runtimeSha'].upper():
        raise ValueError('WASM version mismatch')
    modules = 'batch candidates core engine generic incremental model outcomes personal rank search'
    patterns = ['reshape/'+name+'.js' for name in modules.split()] + [
        'reshape/release.json', 'reshape/auto/*.js', 'reshape/auto/skyline.exe',
        'src/utils/converter.ts', 'mona_core/src/target_functions/**/*.rs',
        'mona_core/src/damage/reaction.rs']
    for pattern in patterns:
        paths = list((ROOT / 'mona').glob(pattern))
        if not paths:
            raise FileNotFoundError(pattern)
        for path in paths:
            files[APP + path.relative_to(ROOT).as_posix()] = path
    with ZipFile(target, 'w', ZIP_DEFLATED, compresslevel=9) as z:
        key = APP + 'mona/reshape/auto/indexed.js'
        code = files.pop(key).read_text('utf8')
        # Keep short-lived index input/output outside the installation.
        code = code.replace("fs.mkdirSync('cache',{recursive:true})", '')
        code = code.replace("path.resolve('cache/skyline-')", "path.join(process.env.TEMP,'skyline-')")
        if 'cache/' in code or 'process.env.TEMP' not in code:
            raise ValueError('Check index paths')
        z.writestr(key, code)
        add_files(z, files)
        for key, content in pages.items():
            z.writestr(APP + 'dist/' + key, content)
        z.writestr(APP + 'data/old.json', '[]')


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUT) as tmp:
        work = Path(tmp)
        payload = work / 'payload.zip'
        pack(payload)
        code = (HERE / 'Launcher.cs').read_text('utf8').replace('PAYLOAD_HASH', digest(payload))
        (work / 'Launcher.cs').write_text(code, 'utf-8-sig')
        compiler = Path(os.environ['WINDIR']) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
        name = 'MonaReshape.exe'
        subprocess.run([compiler, '/nologo', '/target:winexe', '/platform:x64', '/optimize+',
                        '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll',
                        '/win32icon:'+str(ROOT/'dist/favicon.ico'), '/resource:payload.zip,payload',
                        '/out:'+name, 'Launcher.cs'], cwd=work, check=True)
        (work / name).replace(OUT / name)
        print(OUT / name, digest(OUT / name))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--import-runtime', type=Path, help='Restore pinned dependencies only')
    args = parser.parse_args()
    if args.import_runtime:
        dict(dependencies(args.import_runtime.resolve()))
    else:
        build()
