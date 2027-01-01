"""Build the production Vue base in an isolated source copy."""
import json
from pathlib import Path
import subprocess
import re
import sys


def frontend(mona, bindgen):
    cargo = mona / 'mona_wasm'
    pkg = cargo / 'pkg'
    subprocess.run([bindgen, '--target', 'bundler', '--out-dir', pkg,
                    cargo / 'target/wasm32-unknown-unknown/release/mona_wasm.wasm'], check=True)
    (pkg / 'package.json').write_text(json.dumps({
        'name': 'mona_wasm', 'version': '0.1.0', 'module': 'mona_wasm.js',
        'types': 'mona_wasm.d.ts', 'sideEffects': ['./mona_wasm.js', './snippets/*']
    }), 'utf8')
    # The desktop bridge inserts its own menu, route and editor. Suppress only
    # duplicate development entry points for this Webpack invocation.
    filters = {
        'src/pages/CharacterPresetsPage/CharacterPresetsPage.vue': [
            r'(?m)^.*class="reshape-entry".*\n', r'(?ms)^function openReshape\(name: string\) \{.*?^\}\n'],
        'src/pages/MainPage/SideBar.vue': [r'(?ms)^ +<el-menu-item index="/reshape">.*?</el-menu-item>\n'],
        'src/router/router.js': [r"(?m)^.*path: '/reshape'.*\n"],
        'src/store/pinia/account.ts': [r"(?m)^.*window.dispatchEvent\(new Event\('mona-saved'\)\).*\n"],
        'vue.config.js': [r'(?m)^.*rule\("reshape-template"\).*\n']
    }
    originals = {}
    try:
        for name, patterns in filters.items():
            path = mona / name
            originals[path] = path.read_bytes()
            text = path.read_text('utf8')
            for pattern in patterns:
                text, count = re.subn(pattern, '', text)
                if count != 1:
                    raise ValueError('Review desktop bridge in ' + name)
            if name == 'vue.config.js':
                rev = json.loads((mona.parent / 'config/dependencies.json').read_bytes())['release']['sourceCommit']
                text = text.replace('execSync("git rev-parse HEAD")', json.dumps(rev))
            path.write_text(text, 'utf8', newline='\n')
        subprocess.run(['npm.cmd', 'run', 'build'], cwd=mona, check=True)
    finally:
        for path, content in originals.items():
            path.write_bytes(content)


if __name__ == '__main__':
    frontend(Path.cwd(), Path(sys.argv[1]).resolve())
