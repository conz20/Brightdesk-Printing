$ErrorActionPreference = "Stop"

if ($env:OS -ne "Windows_NT") {
    throw "The native Windows printer discovery helper must be built on Windows."
}

$Compiler = Get-Command "cl.exe" -ErrorAction SilentlyContinue
if (-not $Compiler) {
    $ProgramFilesX86 = [Environment]::GetFolderPath("ProgramFilesX86")
    $VsWhere = Join-Path $ProgramFilesX86 "Microsoft Visual Studio\Installer\vswhere.exe"
    if (-not (Test-Path -LiteralPath $VsWhere)) {
        throw "Visual Studio C++ Build Tools were not found. Install the Microsoft.VisualStudio.Component.VC.Tools.x86.x64 component."
    }

    $VsInstallation = & $VsWhere -latest -products "*" -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace(($VsInstallation | Select-Object -First 1))) {
        throw "vswhere could not locate a Visual Studio installation with the x64 C++ toolchain."
    }

    $VsInstallation = ($VsInstallation | Select-Object -First 1).Trim()
    $VsDevCmd = Join-Path $VsInstallation "Common7\Tools\VsDevCmd.bat"
    if (-not (Test-Path -LiteralPath $VsDevCmd)) {
        throw "The Visual Studio developer environment script was not found at the selected installation."
    }

    # Import the developer environment into this PowerShell process so cl.exe,
    # the Windows SDK headers and the native libraries are all available.
    $DeveloperCommand = 'call "' + $VsDevCmd + '" -no_logo -arch=x64 -host_arch=x64 && set'
    $DeveloperEnvironment = & $env:ComSpec /d /s /c $DeveloperCommand
    if ($LASTEXITCODE -ne 0) {
        throw "Visual Studio developer environment initialization failed (exit code $LASTEXITCODE)."
    }

    foreach ($Entry in $DeveloperEnvironment) {
        $Entry = [string]$Entry
        $Separator = $Entry.IndexOf("=")
        if ($Separator -gt 0) {
            $Name = $Entry.Substring(0, $Separator)
            $Value = $Entry.Substring($Separator + 1)
            [Environment]::SetEnvironmentVariable($Name, $Value, "Process")
        }
    }

    $Compiler = Get-Command "cl.exe" -ErrorAction SilentlyContinue
}
if (-not $Compiler) {
    throw "Visual Studio was found, but its developer environment did not expose cl.exe."
}

$RepoRoot = Split-Path -Parent $PSScriptRoot
$NativeDir = Join-Path $RepoRoot "native\windows"
$Source = Join-Path $NativeDir "ipp-printer-discovery.cpp"
$Output = Join-Path $NativeDir "brightdesk-ipp-discovery.exe"
$Object = Join-Path $NativeDir "ipp-printer-discovery.obj"

& $Compiler.Source /nologo /std:c++17 /EHsc /O2 /W4 /DUNICODE /D_UNICODE "/Fo:$Object" "/Fe:$Output" $Source /link dnsapi.lib windowsapp.lib winspool.lib
if ($LASTEXITCODE -ne 0) {
    throw "The Windows native printer discovery and WSD pairing helper did not compile (exit code $LASTEXITCODE)."
}

& $Output --version
if ($LASTEXITCODE -ne 0) {
    throw "The Windows native printer discovery helper did not start successfully."
}
