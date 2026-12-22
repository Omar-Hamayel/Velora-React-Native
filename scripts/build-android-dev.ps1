param(
    [string]$JavaHome = $env:JAVA_HOME,
    [string]$AndroidSdk = $env:ANDROID_HOME,
    [string]$GradleCache = $env:GRADLE_USER_HOME,
    [string]$Architecture = 'arm64-v8a',
    [string]$Name = 'velora-rec18-arm64-debug'      # output file name; earlier builds are kept
)
$ErrorActionPreference = 'Stop'
$rec12fMobile = Split-Path -Parent $PSScriptRoot
Set-Location $rec12fMobile
if (-not $JavaHome -or -not (Test-Path -LiteralPath (Join-Path $JavaHome 'bin/java.exe'))) { throw 'Pass -JavaHome pointing to an installed JDK 17.' }
if (-not $AndroidSdk -or -not (Test-Path -LiteralPath (Join-Path $AndroidSdk 'platform-tools/adb.exe'))) { throw 'Pass -AndroidSdk pointing to the installed Android SDK.' }
$env:JAVA_HOME = $JavaHome
$env:PATH = "$JavaHome/bin;$env:PATH"
$env:ANDROID_HOME = $AndroidSdk; $env:ANDROID_SDK_ROOT = $AndroidSdk
if ($GradleCache) { $env:GRADLE_USER_HOME = $GradleCache }
$env:EXPO_PUBLIC_ALLOW_LOCAL_HTTP = 'true' # This development client connects to the private LAN Backend.
New-Item -ItemType Directory -Force '.qa/artifacts' | Out-Null
# The SDK bundles Ninja 1.10.2, which rejects paths over 260 characters before CMake can build this module.
# Keep a pinned official Ninja in this project's ignored tools directory; do not replace shared SDK binaries.
$rec12fNinja = Join-Path $rec12fMobile '.qa/tools/ninja/ninja.exe'
if (-not (Test-Path -LiteralPath $rec12fNinja)) {
    New-Item -ItemType Directory -Force '.qa/tools/ninja' | Out-Null
    Invoke-WebRequest -UseBasicParsing 'https://github.com/ninja-build/ninja/releases/download/v1.12.1/ninja-win.zip' -OutFile '.qa/tools/ninja-win.zip'
    Expand-Archive -LiteralPath '.qa/tools/ninja-win.zip' -DestinationPath '.qa/tools/ninja' -Force
}
if ((& $rec12fNinja --version).Trim() -ne '1.12.1') { throw 'Expected pinned Ninja 1.12.1.' }
$env:VELORA_NINJA = $rec12fNinja
& npx.cmd expo prebuild --platform android --no-install
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& ./android/gradlew.bat -p android assembleDebug --no-daemon --max-workers 2 "-PreactNativeArchitectures=$Architecture"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$rec12fApk = Join-Path $rec12fMobile ".qa/artifacts/$Name.apk"
Copy-Item -LiteralPath 'android/app/build/outputs/apk/debug/app-debug.apk' -Destination $rec12fApk -Force
Get-FileHash -LiteralPath $rec12fApk -Algorithm SHA256
$rec12fHash = (Get-FileHash -LiteralPath $rec12fApk -Algorithm SHA256).Hash
[pscustomobject]@{ file = (Split-Path -Leaf $rec12fApk); sha256 = $rec12fHash; architecture = $Architecture;
    bytes = (Get-Item -LiteralPath $rec12fApk).Length; developmentClient = $true } |
    ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $rec12fMobile ".qa/artifacts/$Name.manifest.json")
