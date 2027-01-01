"""Diagnostics only. Never install tools, write caches or change PATH."""
import os
from pathlib import Path
import shutil
import subprocess
import sys


def webview():
    if os.name != 'nt':
        return None
    import winreg
    for hive, prefix in [(winreg.HKEY_LOCAL_MACHINE, 'WOW6432Node\\'),
                         (winreg.HKEY_CURRENT_USER, '')]:
        try:
            with winreg.OpenKey(hive, 'SOFTWARE\\' + prefix + r'Microsoft\EdgeUpdate\Clients') as clients:
                for i in range(winreg.QueryInfoKey(clients)[0]):
                    with winreg.OpenKey(clients, winreg.EnumKey(clients, i)) as key:
                        try:
                            if 'WebView2' in winreg.QueryValueEx(key, 'name')[0]:
                                return winreg.QueryValueEx(key, 'pv')[0]
                        except OSError:
                            continue
        except OSError:
            continue


def report(tools, compiler, args):
    print('Python', sys.version.split()[0], '(reference: 3.12)')
    for tool in tools:
        path = shutil.which(tool)
        print(tool, path or 'MISSING')
        if path and tool in ('git', 'node', 'g++.exe', 'curl.exe'):
            line = subprocess.check_output([path, '--version']).splitlines()[0]
            print(' ', line.decode(errors='replace'))
    print('C#:', compiler, 'OK' if compiler.is_file() else 'MISSING')
    print('WebView2 Runtime:', webview() or 'not detected; check installed apps before launch')
    folder = (args.out or Path(__file__)).resolve()
    while not folder.is_dir():
        folder = folder.parent
    print(f'Output disk: {shutil.disk_usage(folder).free / 2**30:.1f} GiB available. Allow several GiB.')
    print('Reference: Node 24, MinGW-w64 with static C++17. See BUILD.md for installations.')
    print('Downloads: Rust toolchain, crates, npm, wasm-bindgen and WebView2 SDK.')
    if args.portable:
        print('Portable only: Electron and pinned icons, or equivalent verified local inputs.')
    if args.probe and shutil.which('curl.exe'):
        hosts = ['static.rust-lang.org', 'index.crates.io', 'static.crates.io',
                 'registry.npmjs.org', 'cdn.npmmirror.com', 'github.com', 'api.nuget.org']
        if args.portable:
            hosts.extend(['upload-bbs.mihoyo.com', 'act-webstatic.mihoyo.com', 'fastcdn.mihoyo.com'])
        for host in hosts:
            response = subprocess.run(['curl.exe', '-sSI', '--max-time', '8', '-o', os.devnull,
                                       '-w', '%{http_code}', 'https://' + host], capture_output=True)
            print(host, 'unreachable' if response.returncode else 'HTTP ' + response.stdout.decode())
