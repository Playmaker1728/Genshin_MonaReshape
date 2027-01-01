"""Assemble only generated, validated inputs in the disposable build copy."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
import re
import tempfile
from http.client import HTTPException
from urllib.request import HTTPRedirectHandler, build_opener
from zipfile import ZipFile


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


class HTTPSRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not newurl.lower().startswith('https://'):
            raise ValueError('拒绝非 HTTPS 重定向')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(cache, name, url, sha):
    path = cache / name
    print('检查下载包', name, flush=True)
    try:
        if not path.exists():
            with tempfile.TemporaryDirectory(dir=cache) as folder:
                temp = Path(folder) / name
                try:
                    subprocess.run(['curl.exe', '-fsSL', '--retry', '2', '--proto', '=https',
                                    '--max-time', '360', '-o', temp, url], check=True)
                except subprocess.CalledProcessError:
                    print('curl 下载失败，改用 Python HTTPS 重试，保留证书与摘要校验。', flush=True)
                    with build_opener(HTTPSRedirect()).open(url, timeout=60) as response, temp.open('wb') as f:
                        shutil.copyfileobj(response, f)
                if digest(temp) != sha:
                    raise ValueError('下载内容的 SHA-256 不匹配')
                temp.replace(path)
        if digest(path) != sha:
            raise ValueError('缓存文件的 SHA-256 不匹配')
    except (OSError, ValueError, HTTPException) as exc:
        raise SystemExit(f'下载或校验失败：{exc}\n请用浏览器手动下载 {url}\n'
                         f'不解压，按以下完整路径保存，替换损坏的缓存文件：\n{path}\n'
                         f'Get-FileHash -Algorithm SHA256 -LiteralPath "{path}"\n'
                         f'应为 {sha}\n核对后重试。') from None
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
