"""Assemble only generated, validated inputs in the disposable build copy."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
import re
from zipfile import ZipFile


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def fetch(cache, name, url, sha):
    path = cache / name
    if not path.exists():
        temp = path.with_suffix('.part')
        subprocess.run(['curl.exe', '-fsSL', '--retry', '2', '--proto', '=https',
                        '--max-time', '360', '-o', temp, url], check=True)
        if sha256(temp.read_bytes()).hexdigest() != sha:
            raise ValueError('Downloaded file differs: ' + name)
        temp.replace(path)
    if sha256(path.read_bytes()).hexdigest() != sha:
        raise ValueError('Corrupt cache: ' + str(path))
    return path


def assemble(root, webview, skyline):
    source = root / 'mona/dist'
    if (root / 'dist').exists():
        raise FileExistsError('Use a fresh build directory')
    store = root / 'tools/recovery'
    store.mkdir(parents=True, exist_ok=True)
    inputs = root / 'config/dependencies.json'
    pins = json.loads(inputs.read_bytes())
    release = root / 'mona/reshape/release.json'
    cfg = pins['release']
    cfg['skyline'] = digest(skyline)
    if not (source / 'index.html').is_file():
        raise FileNotFoundError('Vue build did not emit index.html')
    def single(pattern):
        matches = list(source.glob(pattern))
        if len(matches) != 1:
            raise ValueError(f'Expected one {pattern}, got {matches}')
        return matches[0].relative_to(source).as_posix()

    cfg['pages'] = {key: single('js/' + base + '.*.js') for key, base in [
        ('app', 'app'), ('presets', 'character-presets-page'), ('plan', 'artifact-plan-page')]}
    cfg['worker'] = single('js/168.*.js')
    cfg['wasm'] = single('*.module.wasm')
    cfg['runtimeSha'] = digest(source / cfg['wasm'])
    if re.search(rb'(?i)[a-z]:[\\/]+users[\\/]+|/home/|/Users/', (source / cfg['wasm']).read_bytes()):
        raise ValueError('Local path found in WASM. Check Rust path remapping.')
    release.write_text(json.dumps(cfg, indent=2), 'utf8')
    with ZipFile(webview) as z:
        for name in ['build/native/x64/WebView2Loader.dll', 'lib/net462/Microsoft.Web.WebView2.Core.dll',
                     'lib/net462/Microsoft.Web.WebView2.WinForms.dll']:
            (root / 'tools/webview' / Path(name).name).write_bytes(z.read(name))
    assets = dict(pins['tools'])
    for key, expected in assets.items():
        if digest(root / key) != expected:
            raise ValueError('Tool differs from pinned version: ' + key)
    for path in source.rglob('*'):
        if not path.is_file():
            continue
        key = path.relative_to(source).as_posix()
        if not (key in {'index.html', 'favicon.ico', cfg['wasm']} or
                (key.startswith(('js/', 'img/', 'css/')) and path.suffix.lower() in
                 {'.js', '.css', '.jpg', '.webp', '.png', '.svg', '.woff2', '.gif'})):
            continue
        dest = root / 'dist' / key
        dest.parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(path, dest)
        assets['dist/' + key] = digest(dest)
    index = 'mona/reshape/auto/skyline.exe'
    shutil.copyfile(skyline, root / index)
    assets[index] = cfg['skyline']
    assets['mona/reshape/release.json'] = digest(release)
    meta = {'runtime': cfg['runtime'], 'inputs': digest(inputs), 'assets': assets}
    (store / 'build-manifest.json').write_text(json.dumps(meta, indent=2), 'utf8')
    import sys
    subprocess.run([sys.executable, '-B', 'tools/recover.py', '--check'], cwd=root, check=True)
    subprocess.run(['node', 'scripts/portable/pages.cjs'], stdout=subprocess.DEVNULL, cwd=root, check=True)
    subprocess.run(['node', '-e', """require('./mona/reshape/engine').engine().then(api=>{
        if(typeof api.OptimizeSingleWasm?.optimize!=='function')throw Error('WASM API missing')
        console.log('WASM loaded, optimizer available')
    })"""], cwd=root, check=True)
