"""Build the Windows host from tracked sources in a new, disposable directory."""
import argparse
import json
import sys
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile

from source_assets import assemble, fetch
from source_frontend import frontend

ROOT = Path(__file__).resolve().parents[1]
TOOLCHAIN = 'nightly-2024-10-10-x86_64-pc-windows-gnu'
BINDGEN = 'wasm-bindgen-0.2.92-x86_64-pc-windows-msvc'
SDK = json.loads((ROOT / 'config/dependencies.json').read_bytes())['webview']


def run(directory, *cmd):
    print('>', *cmd, flush=True)
    subprocess.run(cmd, cwd=directory, check=True)


def copy_sources(dest):
    # Include tracked working tree edits. Never copy user data, ignored packages,
    # prebuilt dist/archives, or the precompiled search program.
    entries = subprocess.check_output(['git', 'ls-files', '-z', '--', '.'], cwd=ROOT)
    for name in entries.decode('utf8').split('\0'):
        if not name or name in {'tools/recovery/runtime.zip', 'mona/reshape/auto/skyline.exe'}:
            continue
        src = ROOT / name
        if src.is_symlink() or not src.resolve().is_relative_to(ROOT):
            raise ValueError(name)
        path = dest / name
        path.parent.mkdir(exist_ok=True, parents=True)
        # Match git checkout conventions even on Windows machines using CRLF.
        if src.suffix in {'.js', '.cjs', '.vue', '.ts', '.rs', '.html', '.css'}:
            path.write_bytes(src.read_bytes().replace(b'\r\n', b'\n'))
        else:
            shutil.copyfile(src, path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, help='New output directory, default: build/source-<random>')
    parser.add_argument('--recovery', action='store_true', help='Also export the offline runtime ZIP')
    parser.add_argument('--probe', action='store_true', help='Probe download hosts with --check-env')
    parser.add_argument('--check-env', action='store_true', help='Only check local build prerequisites')
    parser.add_argument('--portable', action='store_true')
    parser.add_argument('--icons-dir', type=Path, help='Optional pinned icon files')
    parser.add_argument('--electron-zip', type=Path)
    args = parser.parse_args()
    tools = ['git', 'rustup', 'cargo', 'node', 'npm.cmd', 'curl.exe', 'g++.exe', 'powershell.exe']
    compiler = Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    missing = [tool for tool in tools if not shutil.which(tool)]
    if not compiler.is_file():
        missing.append(str(compiler))
    if args.probe and not args.check_env:
        parser.error('--probe requires --check-env')
    if args.check_env:
        from check_env import report
        report(tools, compiler, args)
    if missing:
        raise SystemExit('Missing prerequisites (see BUILD.md): ' + ', '.join(missing))
    if args.check_env:
        return
    if args.out:
        out = args.out.resolve()
        out.mkdir(parents=True, exist_ok=False)
    else:
        parent = ROOT / 'build'
        parent.mkdir(exist_ok=True)
        out = Path(tempfile.mkdtemp(prefix='source-', dir=parent))
    print('Build root:', out, flush=True)
    cache = ROOT / 'cache/source-downloads'
    cache.mkdir(parents=True, exist_ok=True)
    copy_sources(out)
    mona = out / 'mona'
    os.environ['RUSTUP_TOOLCHAIN'] = TOOLCHAIN
    os.environ.pop('CARGO_TARGET_DIR', None)
    os.environ.setdefault('CARGO_BUILD_JOBS', '4')
    run(mona, 'rustup', 'toolchain', 'install', TOOLCHAIN, '--profile', 'minimal',
        '--target', 'wasm32-unknown-unknown', '--no-self-update')
    # Rust embeds caller paths even after stripping debug symbols. Cover both
    # Windows short names and canonical paths, including the Cargo registry.
    flags = []
    home = os.environ.get('CARGO_HOME', str(Path.home() / '.cargo'))
    for prefix, label in [(str(mona), 'mona'), (home, 'cargo')]:
        for location in dict.fromkeys([prefix, str(Path(prefix)), str(Path(prefix).resolve())]):
            flags.append(f'--remap-path-prefix={location}=/{label}')
    prior = os.environ.get('CARGO_ENCODED_RUSTFLAGS')
    if prior:
        flags.insert(0, prior)
    os.environ['CARGO_ENCODED_RUSTFLAGS'] = '\x1f'.join(flags)
    run(mona, 'cargo', 'build', '--locked', '--lib', '--manifest-path', 'mona_wasm/Cargo.toml',
        '--target', 'wasm32-unknown-unknown', '--release')
    if prior is None:
        os.environ.pop('CARGO_ENCODED_RUSTFLAGS')
    else:
        os.environ['CARGO_ENCODED_RUSTFLAGS'] = prior
    run(mona, 'cargo', 'run', '--locked', '--release', '--bin', 'gen_meta',
        '--manifest-path', 'mona_generate/Cargo.toml', '--', '--dir', 'src/assets',
        '--i18n-dir', 'src/i18n/generated')
    run(mona, 'node', 'script/extract_damage_enums.js')
    run(mona, 'npm.cmd', 'ci', '--legacy-peer-deps', '--no-audit', '--no-fund', '--ignore-scripts')
    tool = fetch(cache, BINDGEN + '.tar.gz',
                 'https://github.com/rustwasm/wasm-bindgen/releases/download/0.2.92/' + BINDGEN + '.tar.gz',
                 'a23d556b35bc4d17222e324b205a1b66b1cdad630f62a1190ba6c42cf5ed2af7')
    bindgen = out / 'tools/wasm-bindgen.exe'
    with tarfile.open(tool) as archive:
        bindgen.write_bytes(archive.extractfile(BINDGEN + '/wasm-bindgen.exe').read())
    frontend(mona, bindgen)
    run(out / 'tools', 'npm.cmd', 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund')
    sdk = fetch(cache, 'webview-' + SDK + '.zip',
                f'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{SDK}/microsoft.web.webview2.{SDK}.nupkg',
                'ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74')
    skyline = out / 'tools/skyline.exe'
    run(out, 'g++.exe', '-std=c++17', '-O3', '-static', '-s', 'mona/reshape/auto/skyline.cpp', '-o', skyline)
    assemble(out, sdk, skyline)
    run(out, 'node', 'scripts/init-data.js')
    run(out, 'powershell.exe', '-NoProfile', '-File', 'scripts/build.ps1')
    print('Desktop:', out / 'MonaReshape.exe', flush=True)
    if args.recovery:
        run(out, sys.executable, '-B', 'tools/recover.py', '--pack')
    if args.portable:
        options = []
        if args.icons_dir:
            options.extend(['--icons-dir', args.icons_dir.resolve()])
        if args.electron_zip:
            options.extend(['--electron-zip', args.electron_zip.resolve()])
        run(out, sys.executable, '-B', 'scripts/portable/prepare.py', *options)
        run(out, sys.executable, '-B', 'scripts/portable/build.py')


if __name__ == '__main__':
    main()
