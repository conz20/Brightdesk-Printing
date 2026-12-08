$ErrorActionPreference = "Stop"

if ($env:OS -ne "Windows_NT") {
    throw "The native Windows printer discovery helper must be built on Windows."
}
Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:windows-host-confirmed"

$ProgramFilesX86 = [Environment]::GetFolderPath('ProgramFilesX86')
$VsWhere = Join-Path $ProgramFilesX86 'Microsoft Visual Studio\Installer\vswhere.exe'
if (-not (Test-Path -LiteralPath $VsWhere)) {
    throw "Microsoft C++ Build Tools and the Windows SDK are required to build the native Windows printer helper."
}

$VsInstallPath = (& $VsWhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($VsInstallPath)) {
    throw "Visual Studio C++ Build Tools (x64) were not found. Install the free C++ desktop workload and Windows SDK."
}
Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:visual-studio-installation-found"

$DeveloperCommand = Join-Path $VsInstallPath 'Common7\Tools\VsDevCmd.bat'
if (-not (Test-Path -LiteralPath $DeveloperCommand)) {
    throw "Visual Studio's VsDevCmd.bat was not found in the selected installation."
}
Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:developer-command-found"

# A self-hosted runner runs as a Windows service, not in an interactive
# Developer PowerShell. Load the official x64 developer environment explicitly.
$EnvironmentOutput = & $env:ComSpec /d /c ('call "' + $DeveloperCommand + '" -no_logo -arch=x64 -host_arch=x64 && set')
if ($LASTEXITCODE -ne 0) {
    throw "Visual Studio could not initialize its x64 compiler environment (exit code $LASTEXITCODE)."
}

foreach ($Line in $EnvironmentOutput) {
    $Separator = $Line.IndexOf('=')
    if ($Separator -le 0) {
        continue
    }

    $Name = $Line.Substring(0, $Separator)
    if ($Name -match '^[A-Za-z_][A-Za-z0-9_]*$') {
        [Environment]::SetEnvironmentVariable($Name, $Line.Substring($Separator + 1), 'Process')
    }
}

if ($env:VSCMD_ARG_HOST_ARCH -ne "x64" -or $env:VSCMD_ARG_TGT_ARCH -ne "x64") {
    throw "Visual Studio did not initialize the required x64-hosted, x64-target compiler environment."
}
Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:developer-environment-activated"

function Normalize-PathForComparison([string]$Path) {
    $Candidate = $Path.Trim().Trim('"')
    if ([string]::IsNullOrWhiteSpace($Candidate)) {
        return ""
    }
    return [System.IO.Path]::GetFullPath($Candidate).TrimEnd([char[]]@('\', '/'))
}

if ([string]::IsNullOrWhiteSpace($env:VCToolsInstallDir)) {
    throw "The Visual Studio environment did not select an MSVC toolset."
}
$ToolchainBin = Join-Path $env:VCToolsInstallDir "bin\Hostx64\x64"
$ExpectedCompilerPath = Normalize-PathForComparison (Join-Path $ToolchainBin "cl.exe")
$ExpectedLinkerPath = Normalize-PathForComparison (Join-Path $ToolchainBin "link.exe")

$Compiler = Get-Command "cl.exe" -ErrorAction SilentlyContinue
if (-not $Compiler) {
    throw "The Visual Studio developer environment did not expose cl.exe."
}
$ActualCompilerPath = Normalize-PathForComparison $Compiler.Source
if ($ActualCompilerPath -ne $ExpectedCompilerPath) {
    throw "The selected x64 MSVC compiler is not the compiler on PATH: expected $ExpectedCompilerPath, found $ActualCompilerPath."
}

$Linker = Get-Command "link.exe" -ErrorAction SilentlyContinue
if (-not $Linker) {
    throw "The Visual Studio developer environment did not expose link.exe."
}
$ActualLinkerPath = Normalize-PathForComparison $Linker.Source
if ($ActualLinkerPath -ne $ExpectedLinkerPath) {
    throw "The selected x64 MSVC linker is not the linker on PATH: expected $ExpectedLinkerPath, found $ActualLinkerPath."
}
Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:msvc-x64-tools-verified"

if ([string]::IsNullOrWhiteSpace($env:WindowsSdkDir) -or [string]::IsNullOrWhiteSpace($env:WindowsSDKVersion)) {
    throw "The Visual Studio environment did not select a Windows SDK."
}
$SdkVersion = $env:WindowsSDKVersion.TrimEnd('\')
$SdkInclude = Join-Path $env:WindowsSdkDir "Include\$SdkVersion"
$SdkLibraries = Join-Path $env:WindowsSdkDir "Lib\$SdkVersion\um\x64"
Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:windows-sdk-locations-resolved"

$RequiredSdkIncludePaths = @(
    (Join-Path $SdkInclude "shared")
    (Join-Path $SdkInclude "um")
    (Join-Path $SdkInclude "ucrt")
    (Join-Path $SdkInclude "cppwinrt")
)
foreach ($RequiredPath in $RequiredSdkIncludePaths) {
    if (-not (Test-Path -LiteralPath $RequiredPath -PathType Container)) {
        throw "The selected Windows SDK is missing a required include directory."
    }
    Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:windows-sdk-include-dir-verified"
}

# Use the SDK selected by VsDevCmd explicitly. This keeps the compiler on the
# same x64 SDK version even when INCLUDE omits one of its standard directories.
$ExistingIncludePaths = @(
    $env:INCLUDE -split ";" |
        Where-Object { -not [string]::IsNullOrWhiteSpace($_) } |
        ForEach-Object { Normalize-PathForComparison $_ }
)
$env:INCLUDE = (@(
    $RequiredSdkIncludePaths | ForEach-Object { Normalize-PathForComparison $_ }
) + $ExistingIncludePaths | Select-Object -Unique) -join ";"
Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:windows-sdk-include-path-configured"

if (-not (Test-Path -LiteralPath $SdkLibraries -PathType Container)) {
    throw "The selected x64 Windows SDK library directory is missing."
}
Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:windows-sdk-library-dir-verified"

# Prepend the selected x64 SDK libraries after verifying that the required
# import libraries exist below. Do not rely on an incomplete ambient LIB value.
$ExistingLibraryPaths = @(
    $env:LIB -split ";" |
        Where-Object { -not [string]::IsNullOrWhiteSpace($_) } |
        ForEach-Object { Normalize-PathForComparison $_ }
)
$env:LIB = (@(
    Normalize-PathForComparison $SdkLibraries
) + $ExistingLibraryPaths | Select-Object -Unique) -join ";"
Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:windows-sdk-library-path-configured"

foreach ($Header in @('um\Windows.h', 'cppwinrt\winrt\Windows.Foundation.h')) {
    if (-not (Test-Path -LiteralPath (Join-Path $SdkInclude $Header))) {
        throw "The selected Windows SDK is missing $Header."
    }
}
Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:windows-sdk-headers-verified"
foreach ($Library in @('dnsapi.lib', 'windowsapp.lib', 'winspool.lib')) {
    if (-not (Test-Path -LiteralPath (Join-Path $SdkLibraries $Library))) {
        throw "The selected Windows SDK is missing $Library."
    }
}
Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:windows-sdk-verified"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$NativeDir = Join-Path $RepoRoot "native\windows"
$Source = Join-Path $NativeDir "ipp-printer-discovery.cpp"
$Output = Join-Path $NativeDir "brightdesk-ipp-discovery.exe"
$TempDir = Join-Path ([System.IO.Path]::GetTempPath()) ("brightdesk-printing-" + [Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $TempDir | Out-Null
$Object = Join-Path $TempDir "ipp-printer-discovery.obj"

try {
    $CompilerArguments = @(
        '/nologo',
        '/std:c++20',
        '/EHsc',
        '/O2',
        '/W4',
        '/DUNICODE',
        '/D_UNICODE',
        "/Fo:$Object",
        "/Fe:$Output",
        $Source,
        '/link',
        'dnsapi.lib',
        'windowsapp.lib',
        'winspool.lib'
    )
    Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:native-compile-started"
    & $Compiler.Source @CompilerArguments
    if ($LASTEXITCODE -ne 0) {
        throw "The Windows native printer discovery and WSD pairing helper did not compile (exit code $LASTEXITCODE)."
    }
    Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:native-compile-passed"

    Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:helper-smoke-started"
    & $Output --version
    if ($LASTEXITCODE -ne 0) {
        throw "The Windows printer discovery helper did not start successfully."
    }
    Write-Output "BRIGHTDESK_PRINTING_BUILD_STAGE:helper-smoke-passed"
} finally {
    if (Test-Path -LiteralPath $TempDir) {
        Remove-Item -LiteralPath $TempDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}
