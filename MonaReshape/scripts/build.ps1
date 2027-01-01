$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$cache=Join-Path $root 'cache/build'
New-Item -ItemType Directory -Path $cache -Force | Out-Null
$oldTemp,$oldTmp=$env:TEMP,$env:TMP
Push-Location $root
try {
    $env:TEMP=$env:TMP=$cache
    & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /codepage:65001 /win32icon:dist\favicon.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:tools\webview\Microsoft.Web.WebView2.Core.dll /r:tools\webview\Microsoft.Web.WebView2.WinForms.dll /out:MonaReshape.exe src\Desktop.cs
    if($LASTEXITCODE -ne 0){throw "Build failed"}
} finally {
    Pop-Location
    $env:TEMP,$env:TMP=$oldTemp,$oldTmp
}
