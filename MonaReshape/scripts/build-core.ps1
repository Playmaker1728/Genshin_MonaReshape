# Run with pwsh -NoProfile -File build-core.ps1. No global toolchain changes.
[CmdletBinding()]
param([switch]$Online)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$cache=Join-Path $root 'cache/build'
$names=@('TMP','TEMP','CARGO_HOME','CARGO_ENCODED_RUSTFLAGS','CARGO_TARGET_DIR','PATH','RUSTC_BOOTSTRAP','CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER')
$before=@{}
foreach($name in $names){$before[$name]=[Environment]::GetEnvironmentVariable($name)}
Push-Location $root
try {
    New-Item -ItemType Directory -Path $cache -Force | Out-Null
    $env:TEMP=$env:TMP=$cache
    $env:CARGO_HOME=Join-Path $cache 'cargo'
    $env:CARGO_TARGET_DIR=Join-Path $cache 'target'
    $env:CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$root=." + [char]31 + "-Cstrip=symbols"
    $local=Join-Path $root 'tools/rustlocal/bin'
    if(!(Test-Path "$local/cargo.exe") -or !(Test-Path "$local/rustc.exe")){
        throw 'Install optional Rust first: python -B scripts/install-rust.py --online'
    }
    $env:PATH="$local;$env:PATH"
    $env:RUSTC_BOOTSTRAP='1'
    # Keep the linker wrapper outside the Rust installation and build cache.
    $wrapper=Join-Path $root 'tools/linker/linker.exe'
    if(!(Test-Path -LiteralPath $wrapper)){
        & gcc -municode tools/linker/link.c -o $wrapper
        if($LASTEXITCODE -ne 0){throw 'MinGW linker build failed'}
    }
    $env:CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=$wrapper
    Set-Location mona/reshape/reshape_core
    $flags=@('build','--release','--locked')
    if(!$Online){$flags+='--offline'}
    & "$local/cargo.exe" @flags
    if($LASTEXITCODE -ne 0){throw 'Rust build failed'}
    Get-FileHash -LiteralPath "$cache/target/release/reshape_core.exe" -Algorithm SHA256
    # Deliberately never change release.json or promote an untested build.
} finally {
    Pop-Location
    foreach($name in $names){[Environment]::SetEnvironmentVariable($name,$before[$name])}
}
