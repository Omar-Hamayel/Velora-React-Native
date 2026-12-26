# DEP01: standalone Android APK connected to the hosted HTTPS Backend. JavaScript and assets are bundled: no Metro, USB,
# LAN address or tunnel. Same package and debug signing key as the development APK, so it installs over it in place.
# The settings are the "preview" profile of eas.json (the iOS preview build uses the same profile).
param(
    [string]$JavaHome = 'C:/Users/Qusay/.jdks/jbr-17.0.14',
    [string]$AndroidSdk = 'D:/Velora-Wearables-Workspace/mobile/.qa/android-sdk',
    [string]$GradleCache = 'D:/Velora-Wearables-Workspace/mobile/.qa/gradle',
    [string]$Architecture = 'arm64-v8a',
    [string]$Name = 'velora-dep01-server-preview',
    [int]$Workers = 4
)
$ErrorActionPreference = 'Stop'
$mobile = Split-Path -Parent $PSScriptRoot
Set-Location $mobile
$ninja = Join-Path $mobile '.qa/tools/ninja/ninja.exe'
foreach ($path in "$JavaHome/bin/java.exe", "$AndroidSdk/platform-tools/adb.exe", $ninja) { if (-not (Test-Path -LiteralPath $path)) { throw "Missing $path" } }
$profileEnv = (Get-Content eas.json -Raw | ConvertFrom-Json).build.preview.env
$profileEnv.PSObject.Properties | ForEach-Object { Set-Item "env:$($_.Name)" $_.Value }
if ($env:EXPO_PUBLIC_API_BASE_URL -notmatch '^https://') { throw 'The preview Backend address must use HTTPS.' }
$env:EXPO_PUBLIC_LOCAL_WEB_API_BASE_URL = 'disabled'   # replaces the localhost value of .env.local (an empty value would be ignored)
$env:NODE_ENV = 'production'
$env:JAVA_HOME = $JavaHome; $env:PATH = "$JavaHome/bin;$env:PATH"
$env:ANDROID_HOME = $AndroidSdk; $env:ANDROID_SDK_ROOT = $AndroidSdk; $env:GRADLE_USER_HOME = $GradleCache
$env:VELORA_NINJA = $ninja
$ErrorActionPreference = 'Continue'                # native tools write progress to stderr
& npx.cmd expo prebuild --platform android --no-install
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& ./android/gradlew.bat -p android assembleRelease --no-daemon --max-workers $Workers "-PreactNativeArchitectures=$Architecture"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force '.qa/artifacts' | Out-Null
$apk = Join-Path $mobile ".qa/artifacts/$Name.apk"
Copy-Item -LiteralPath 'android/app/build/outputs/apk/release/app-release.apk' -Destination $apk -Force
$hash = (Get-FileHash -LiteralPath $apk -Algorithm SHA256).Hash
[ordered]@{ file = "$Name.apk"; sha256 = $hash; architecture = $Architecture; bytes = (Get-Item -LiteralPath $apk).Length
    developmentClient = $false; backend = $env:EXPO_PUBLIC_API_BASE_URL; commit = (git rev-parse --short HEAD) } |
    ConvertTo-Json | Tee-Object -FilePath ".qa/artifacts/$Name.manifest.json"
