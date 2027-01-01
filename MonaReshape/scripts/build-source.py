"""Build the Windows host from tracked sources in a new or resumed build directory."""
import argparse
from hashlib import sha256
import json
import sys
import os
from pathlib import Path
import shutil
import stat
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
    try:
        subprocess.run(cmd, cwd=directory, check=True)
    except subprocess.CalledProcessError as exc:
        if cmd[0] in {'rustup', 'cargo', 'npm.cmd'} and cmd[1] in {'toolchain', 'fetch', 'ci'}:
            raise SystemExit(f'{cmd[0]} 依赖准备失败，请检查上方网络、证书或锁文件错误。\n'
                             f'可在 {directory} 手动执行上面的命令，再续编。') from exc
        raise


def copy_sources(dest, resume):
    fingerprint = sha256()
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
        data = src.read_bytes()
        if src.suffix in {'.js', '.cjs', '.vue', '.ts', '.rs', '.html', '.css'}:
            data = data.replace(b'\r\n', b'\n')
        if src.suffix != '.md':
            fingerprint.update(name.encode() + b'\0' + sha256(data).digest())
        if not resume:
            path.parent.mkdir(exist_ok=True, parents=True)
            path.write_bytes(data)
        elif name not in {'mona/yarn.lock', 'scripts/build-source.py', 'scripts/source_assets.py'} and src.suffix != '.md':
            if not path.is_file() or path.read_bytes() != data:
                raise SystemExit(f'构建副本与当前源码不符（{name}），请新建构建目录。')
    return fingerprint.hexdigest()


class Progress:
    def __init__(self, out, resume):
        self.out = out
        self.path = out / '.source-progress.json'
        self.done = {}
        if resume and (not out.is_dir() or out == ROOT or (out / '.git').exists()):
            raise SystemExit('请选择脚本生成的构建目录。')
        if resume and self.path.exists() and not any((out / d).exists() for d in INTERMEDIATES):
            if '桌面程序' in json.loads(self.path.read_bytes())['done']:
                raise SystemExit('中间文件已清理，请直接运行桌面程序或在新目录构建。')
        self.source = copy_sources(out, resume)
        if resume and self.path.exists():
            saved = json.loads(self.path.read_bytes())
            if saved['source'] != self.source:
                raise SystemExit('源码或构建脚本已变化，请重新构建。')
            self.done = saved['done']
        elif resume:
            # Old builds had no state file. Only accept the pre-bindgen layout.
            if any((out / f).exists() for f in ('dist', 'data', 'tools/wasm-bindgen.exe', 'MonaReshape.exe')):
                raise SystemExit('旧版目录不处于下载绑定工具前的阶段，请重新构建。')
            for stage, files in LEGACY.items():
                if not all((out / f).is_file() and (out / f).stat().st_size for f in files):
                    raise SystemExit('旧版构建缺少中间文件，请重新构建。')
            for stage, files in LEGACY.items():
                self.done[stage] = self.hashes(files)
            print('已识别旧版构建，将复用 WASM、元数据和前端依赖。')
        self.save()

    def hashes(self, files):
        return {f: sha256((self.out / f).read_bytes()).hexdigest() for f in files}

    def save(self):
        temp = self.path.with_suffix('.tmp')
        temp.write_text(json.dumps(dict(source=self.source, done=self.done)), 'utf8')
        temp.replace(self.path)

    def step(self, name, files, action):
        if name in self.done:
            if not all((self.out / f).is_file() for f in files) or self.hashes(files) != self.done[name]:
                raise SystemExit(f'{name} 的产物丢失或已改变，请新建构建目录。')
            print('复用', name, flush=True)
            return
        print('执行', name, flush=True)
        action()
        self.done[name] = self.hashes(files)
        self.save()


LEGACY = {
    'WASM': ['mona/mona_wasm/target/wasm32-unknown-unknown/release/mona_wasm.wasm'],
    '元数据': [f'mona/src/assets/_gen_{key}.js' for key in
             ('artifact', 'buff', 'character', 'damage_enums', 'pf', 'tf', 'weapon')] +
            ['mona/src/i18n/generated/zh-cn.json',
               'mona/src/i18n/generated/en.json'],
    '前端依赖': ['mona/node_modules/.package-lock.json', 'mona/node_modules/.bin/vue-cli-service.cmd'],
}


INTERMEDIATES = ('mona/mona_wasm/target', 'mona/mona_generate/target', 'mona/node_modules')


def clean(out):
    """Only a completed desktop build may lose its disposable compiler inputs."""
    if not out.is_dir() or out.absolute() != out.resolve() or out.resolve() == ROOT or (out / '.git').exists():
        raise SystemExit('请指定真实的构建输出目录，不能是源码目录或链接。')
    out = out.resolve()
    state = out / '.source-progress.json'
    if not state.is_file():
        raise SystemExit('没有构建检查点，拒绝清理。')
    done = json.loads(state.read_bytes())['done']
    for stage, name in [('桌面程序', 'MonaReshape.exe'), ('资源组装', 'tools/recovery/build-manifest.json')]:
        path = out / name
        if not path.is_file() or done.get(stage, {}).get(name) != sha256(path.read_bytes()).hexdigest():
            raise SystemExit(f'{stage} 未完成或文件已改变，拒绝清理。')
    verifier = Path('tools/recover.py')
    if (out / verifier).read_bytes() != (ROOT / verifier).read_bytes():
        raise SystemExit('运行资源校验脚本版本不匹配，拒绝清理。')
    run(out, sys.executable, '-I', '-B', verifier, '--check')

    # Check every target before deleting the first one. Never follow a junction.
    targets = []
    for name in INTERMEDIATES:
        path = out / name
        if not os.path.lexists(path):
            continue
        if not path.is_dir() or path.resolve(strict=True) != path:
            raise SystemExit(f'清理路径异常：{path}')
        for parent in (Path(name), *Path(name).parents):
            entry = out / parent
            if entry.is_symlink() or getattr(entry.lstat(), 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
                raise SystemExit(f'拒绝清理链接：{entry}')
        targets.append(path)
    for path in targets:
        print('清理', path, flush=True)
        shutil.rmtree(path)
    print('清理完成，已保留运行文件和用户数据。' if targets else '无需清理。')


def clean_checked(out):
    try:
        clean(out)
    except (OSError, ValueError, KeyError, TypeError, AttributeError, subprocess.CalledProcessError) as exc:
        raise SystemExit(f'清理中止：{exc}。请检查目录及文件占用后重试 --clean。') from None


def main():
    parser = argparse.ArgumentParser(
        add_help=False, formatter_class=argparse.RawDescriptionHelpFormatter,
        description='从源码构建莫娜重塑 Windows 桌面版。默认在 MonaReshape/build/ 下新建目录，保留中间文件。',
        epilog="""常用示例（在仓库根目录执行）
  python -B MonaReshape/scripts/build-source.py --check-env --probe
  python -B MonaReshape/scripts/build-source.py --clean-after-build
  python -B MonaReshape/scripts/build-source.py --resume "MonaReshape/build/source-abcdef12"
  python -B MonaReshape/scripts/build-source.py --clean "MonaReshape/build/source-abcdef12"

请将示例目录换成实际 Build root。清理后可直接运行程序，重新编译需新建目录。
完整说明见 MonaReshape/BUILD.md。""")
    info = parser.add_argument_group('帮助与环境检查')
    info.add_argument('-h', '--help', action='help', help='显示帮助并退出，不执行构建')
    info.add_argument('--check-env', action='store_true', help='检查工具、运行环境和输出盘空间，不编译')
    info.add_argument('--probe', action='store_true', help='配合 --check-env 探测下载域名的 HTTPS 响应')
    build_options = parser.add_argument_group('构建与清理')
    paths = build_options.add_mutually_exclusive_group()
    paths.add_argument('--out', type=Path, metavar='DIR', help='指定尚不存在的新输出目录，与 --resume 互斥')
    paths.add_argument('--resume', type=Path, metavar='DIR', help='从已有构建目录续编，复用已验证的阶段')
    paths.add_argument('--clean', type=Path, metavar='DIR', help='单独使用，仅清理已完成构建的三个中间目录')
    build_options.add_argument('--clean-after-build', action='store_true',
                               help='所有构建步骤成功后清理中间文件，保留程序和数据')
    extras = parser.add_argument_group('可选交付')
    extras.add_argument('--recovery', action='store_true', help='额外生成离线恢复包 runtime.zip')
    extras.add_argument('--portable', action='store_true', help='额外构建 Electron 单文件便携版')
    extras.add_argument('--icons-dir', type=Path, metavar='DIR', help='为 --portable 提供本地图标目录')
    extras.add_argument('--electron-zip', type=Path, metavar='FILE', help='为 --portable 提供本地 Electron ZIP 文件')
    args = parser.parse_args()
    if args.clean:
        if any(value for key, value in vars(args).items() if key != 'clean'):
            parser.error('--clean DIR 只能单独使用')
        clean_checked(args.clean)
        return
    if args.clean_after_build and args.check_env:
        parser.error('--clean-after-build 不能和 --check-env 一起使用')
    tools = ['git', 'rustup', 'cargo', 'node', 'npm.cmd', 'curl.exe', 'g++.exe', 'powershell.exe']
    compiler = Path(os.environ.get('WINDIR', 'C:/Windows')) / 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    missing = [tool for tool in tools if not shutil.which(tool)]
    if not compiler.is_file():
        missing.append(str(compiler))
    if args.probe and not args.check_env:
        parser.error('--probe 需配合 --check-env 使用')
    if args.check_env:
        from check_env import report
        report(tools, compiler, args)
    if missing:
        raise SystemExit('Missing prerequisites (see BUILD.md): ' + ', '.join(missing))
    if args.check_env:
        return
    if args.resume:
        out = args.resume.resolve()
    elif args.out:
        out = args.out.resolve()
        out.mkdir(parents=True, exist_ok=False)
    else:
        parent = ROOT / 'build'
        parent.mkdir(exist_ok=True)
        out = Path(tempfile.mkdtemp(prefix='source-', dir=parent))
    print('Build root:', out, flush=True)
    cache = ROOT / 'cache/source-downloads'
    cache.mkdir(parents=True, exist_ok=True)
    progress = Progress(out, bool(args.resume))
    try:
        build(args, out, cache, progress)
    except (Exception, KeyboardInterrupt, SystemExit) as exc:
        options = ['--resume', str(out)]
        for arg in ('recovery', 'portable', 'clean_after_build'):
            if getattr(args, arg):
                options.append('--' + arg.replace('_', '-'))
        for arg in ('icons_dir', 'electron_zip'):
            if getattr(args, arg):
                options.extend(['--' + arg.replace('_', '-'), str(getattr(args, arg).resolve())])
        command = ' '.join("'" + item.replace("'", "''") + "'" for item in options)
        raise SystemExit(f'构建中断：{exc}\n修复后在仓库根目录续编：\n'
                         f'python -B MonaReshape/scripts/build-source.py {command}') from None
    if args.clean_after_build:
        clean_checked(out)


def build(args, out, cache, progress):
    mona = out / 'mona'
    os.environ['RUSTUP_TOOLCHAIN'] = TOOLCHAIN
    os.environ.pop('CARGO_TARGET_DIR', None)
    os.environ.setdefault('CARGO_BUILD_JOBS', '4')
    tool = fetch(cache, BINDGEN + '.tar.gz',
                 'https://github.com/rustwasm/wasm-bindgen/releases/download/0.2.92/' + BINDGEN + '.tar.gz',
                 'a23d556b35bc4d17222e324b205a1b66b1cdad630f62a1190ba6c42cf5ed2af7')
    sdk = fetch(cache, 'webview-' + SDK + '.zip',
                f'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/{SDK}/microsoft.web.webview2.{SDK}.nupkg',
                'ef128016dd1e51c59178c827ed5b8aa3322c57afa8675d930f8109505542ad74')
    step = progress.step
    if not {'WASM', '元数据'} <= progress.done.keys():
        run(mona, 'rustup', 'toolchain', 'install', TOOLCHAIN, '--profile', 'minimal',
            '--target', 'wasm32-unknown-unknown', '--no-self-update')
        for crate in ('mona_wasm', 'mona_generate'):
            run(mona, 'cargo', 'fetch', '--locked', '--manifest-path', crate + '/Cargo.toml',
                '--target', 'wasm32-unknown-unknown', '--target', 'x86_64-pc-windows-gnu')
    step('前端依赖', LEGACY['前端依赖'], lambda: run(
        mona, 'npm.cmd', 'ci', '--legacy-peer-deps', '--no-audit', '--no-fund', '--ignore-scripts'))
    step('运行依赖', ['tools/node_modules/.package-lock.json'], lambda: run(
        out / 'tools', 'npm.cmd', 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'))

    def wasm():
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

    def metadata():
        run(mona, 'cargo', 'run', '--locked', '--release', '--bin', 'gen_meta',
            '--manifest-path', 'mona_generate/Cargo.toml', '--', '--dir', 'src/assets',
            '--i18n-dir', 'src/i18n/generated')
        run(mona, 'node', 'script/extract_damage_enums.js')

    step('WASM', LEGACY['WASM'], wasm)
    step('元数据', LEGACY['元数据'], metadata)

    def vue():
        bindgen = out / 'tools/wasm-bindgen.exe'
        with tarfile.open(tool) as archive:
            bindgen.write_bytes(archive.extractfile(BINDGEN + '/wasm-bindgen.exe').read())
        frontend(mona, bindgen)

    step('Vue', ['mona/dist/index.html'], vue)
    skyline = out / 'tools/skyline.exe'
    step('搜索程序', ['tools/skyline.exe'], lambda: run(
        out, 'g++.exe', '-std=c++17', '-O3', '-static', '-s', 'mona/reshape/auto/skyline.cpp', '-o', skyline))

    def assets():
        if (out / 'dist').exists():
            # Keep partial output for inspection instead of deleting it.
            (out / 'dist').rename(Path(tempfile.mkdtemp(dir=out, prefix='partial-')) / 'dist')
        assemble(out, sdk, skyline)

    if '资源组装' in progress.done:
        run(out, sys.executable, '-B', 'tools/recover.py', '--check')
    step('资源组装', ['tools/recovery/build-manifest.json'], assets)
    if '桌面程序' not in progress.done:
        run(out, 'node', 'scripts/init-data.js')
    step('桌面程序', ['MonaReshape.exe'], lambda: run(out, 'powershell.exe', '-NoProfile', '-File', 'scripts/build.ps1'))
    print('Desktop:', out / 'MonaReshape.exe', flush=True)
    if args.recovery:
        step('恢复包', ['tools/recovery/runtime.zip'], lambda: run(out, sys.executable, '-B', 'tools/recover.py', '--pack'))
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
