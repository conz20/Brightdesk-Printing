[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Owner = 'conz20'
$RepositoryName = 'Brightdesk-Printing'
$RepositoryUrl = "https://github.com/$Owner/$RepositoryName"
$RunnerVersion = '2.338.2'
$RunnerFileName = "actions-runner-win-x64-$RunnerVersion.zip"
$RunnerDownloadUrl = "https://github.com/actions/runner/releases/download/v$RunnerVersion/$RunnerFileName"
$ExpectedSha256 = 'a1f17aa987fc8158bc7521d284912267a0d01b7c2c4684b33c86783b5e8221cc'
$RunnerName = 'Brightdesk-Brightdesk-Printing-Windows-X64'
$RunnerLabel = 'brightdesk-printing-ci'
$InstallDirectory = 'C:\actions-runner\Brightdesk-Printing'
$RunnersEndpoint = "repos/$Owner/$RepositoryName/actions/runners?per_page=100"
$RegistrationEndpoint = "repos/$Owner/$RepositoryName/actions/runners/registration-token"

function Test-IsAdministrator {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = [Security.Principal.WindowsPrincipal]::new($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-RegisteredRunners {
    param([Parameter(Mandatory)][string]$GhPath)

    $response = & $GhPath api $RunnersEndpoint 2>$null
    if ($LASTEXITCODE -ne 0) {
        throw 'GitHub could not list Brightdesk Printing runners. Check that conz20 has administrator access to this private repository.'
    }
    return (($response -join [Environment]::NewLine) | ConvertFrom-Json).runners
}

function Test-RunnerHasRequiredLabel {
    param([object]$Runner)

    return @($Runner.labels | Where-Object { $_.name -eq $RunnerLabel }).Count -gt 0
}

function Start-AndConfirmExistingRunner {
    param(
        [Parameter(Mandatory)][object]$Runner,
        [Parameter(Mandatory)][string]$GhPath
    )

    if (-not (Test-RunnerHasRequiredLabel -Runner $Runner)) {
        throw "The existing runner '$RunnerName' does not have the required '$RunnerLabel' label. No duplicate was created."
    }

    if ($Runner.status -eq 'online') {
        Write-Host 'The dedicated Brightdesk Printing Windows runner is already online.' -ForegroundColor Green
        return
    }

    $service = Get-CimInstance -ClassName Win32_Service |
        Where-Object {
            $_.Name -like 'actions.runner.*' -and
            $_.PathName -like "*$InstallDirectory*"
        } |
        Select-Object -First 1

    if ($null -eq $service) {
        throw "The runner is registered but offline, and no matching Windows service was found. Inspect '$InstallDirectory' and the repository runner entry; no duplicate was created."
    }

    if ($service.State -ne 'Running') {
        Start-Service -Name $service.Name
    }

    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Seconds 2
        $current = Get-RegisteredRunners -GhPath $GhPath |
            Where-Object { $_.name -eq $RunnerName } |
            Select-Object -First 1
        if ($null -ne $current -and $current.status -eq 'online' -and (Test-RunnerHasRequiredLabel -Runner $current)) {
            Write-Host 'The existing Brightdesk Printing runner is now online.' -ForegroundColor Green
            return
        }
    }

    throw 'The existing Windows runner service started, but GitHub did not confirm it online within 60 seconds.'
}

if (-not (Test-IsAdministrator)) {
    Write-Host 'Windows will ask for permission to install the Brightdesk Printing runner service.' -ForegroundColor Yellow
    try {
        $quotedScript = '"' + $PSCommandPath + '"'
        $elevatedProcess = Start-Process -FilePath "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -ArgumentList "-NoLogo -NoProfile -ExecutionPolicy Bypass -File $quotedScript" -Verb RunAs -Wait -PassThru
        exit $elevatedProcess.ExitCode
    }
    catch {
        Write-Host "Administrator approval was not completed: $($_.Exception.Message)" -ForegroundColor Red
        Read-Host 'Press Enter to close this window' | Out-Null
        exit 1
    }
}

$tempDirectory = $null
$registrationToken = $null
$configArguments = $null
$exitCode = 0

try {
    Write-Host ''
    Write-Host 'BRIGHTDESK PRINTING WINDOWS RUNNER SETUP' -ForegroundColor Cyan
    Write-Host 'This registers one dedicated runner to the private Brightdesk-Printing repository.'
    Write-Host 'It does not change repository permissions, secrets, workflows, visibility or release settings.'
    Write-Host ''

    if ($env:OS -ne 'Windows_NT' -or -not [Environment]::Is64BitOperatingSystem) {
        throw 'This runner setup requires 64-bit Windows 10 or Windows 11.'
    }
    if ([Environment]::OSVersion.Version.Build -lt 19041) {
        throw 'This runner setup requires Windows 10 version 2004 (build 19041) or later, or Windows 11.'
    }

    $ghCommand = Get-Command gh.exe -ErrorAction SilentlyContinue
    $gitCommand = Get-Command git.exe -ErrorAction SilentlyContinue
    if ($null -eq $ghCommand -or $null -eq $gitCommand) {
        throw 'Git for Windows and GitHub CLI are required. Run the Brightdesk Windows runner setup first; it installs both tools.'
    }

    $programFilesX86 = [Environment]::GetFolderPath('ProgramFilesX86')
    $vswhere = Join-Path $programFilesX86 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (-not (Test-Path -LiteralPath $vswhere)) {
        throw 'Visual Studio C++ Build Tools with the Windows SDK are required on this PC before Windows printer-helper verification can run.'
    }
    $vsInstallPath = (& $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($vsInstallPath)) {
        throw 'Visual Studio C++ Build Tools (x64) were not found. Install the free Visual Studio Build Tools with the C++ desktop workload and Windows SDK.'
    }

    $windowsSdkIncludeRoot = Join-Path $programFilesX86 'Windows Kits\10\Include'
    $windowsSdkVersion = Get-ChildItem -LiteralPath $windowsSdkIncludeRoot -Directory -ErrorAction SilentlyContinue |
        Where-Object {
            (Test-Path -LiteralPath (Join-Path $_.FullName 'um\Windows.h')) -and
            (Test-Path -LiteralPath (Join-Path $_.FullName 'cppwinrt\winrt\Windows.Foundation.h'))
        } |
        Select-Object -First 1
    if ($null -eq $windowsSdkVersion) {
        throw 'A Windows SDK with the C++/WinRT headers is required. Install a Windows 10/11 SDK through Visual Studio Build Tools before registering this runner.'
    }

    $windowsSdkLibs = Join-Path $programFilesX86 ("Windows Kits\10\Lib\" + $windowsSdkVersion.Name + "\um\x64")
    foreach ($library in @('dnsapi.lib', 'windowsapp.lib', 'winspool.lib')) {
        if (-not (Test-Path -LiteralPath (Join-Path $windowsSdkLibs $library))) {
            throw "The installed Windows SDK is missing $library. Repair or update the SDK before registering this runner."
        }
    }

    & $ghCommand.Source auth status --hostname github.com *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'GitHub sign-in is required. GitHub CLI will open its normal browser sign-in.' -ForegroundColor Yellow
        & $ghCommand.Source auth login --hostname github.com --git-protocol https --web
        if ($LASTEXITCODE -ne 0) {
            throw 'GitHub sign-in did not complete. Run this same setup file again after signing in.'
        }
    }

    $githubUser = (& $ghCommand.Source api user --jq '.login' 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or $githubUser -cne $Owner) {
        throw "GitHub CLI must be signed in as $Owner with administrator access to $RepositoryName."
    }

    Write-Host 'Checking for an existing Printing runner registration...' -ForegroundColor Cyan
    $registeredRunner = Get-RegisteredRunners -GhPath $ghCommand.Source |
        Where-Object { $_.name -eq $RunnerName } |
        Select-Object -First 1

    if ($null -ne $registeredRunner) {
        Start-AndConfirmExistingRunner -Runner $registeredRunner -GhPath $ghCommand.Source
        exit 0
    }

    if (Test-Path -LiteralPath $InstallDirectory) {
        $existingItems = @(Get-ChildItem -LiteralPath $InstallDirectory -Force -ErrorAction Stop)
        if ($existingItems.Count -gt 0) {
            throw "$InstallDirectory already contains files but no matching runner registration exists. Nothing was overwritten; inspect the folder first."
        }
    }
    else {
        New-Item -ItemType Directory -Path $InstallDirectory -Force | Out-Null
    }

    $tempDirectory = Join-Path ([System.IO.Path]::GetTempPath()) ("brightdesk-printing-runner-" + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $tempDirectory -Force | Out-Null
    $archivePath = Join-Path $tempDirectory $RunnerFileName

    Write-Host "Downloading the official GitHub Actions runner v$RunnerVersion..."
    Invoke-WebRequest -Uri $RunnerDownloadUrl -OutFile $archivePath -UseBasicParsing

    $actualSha256 = (Get-FileHash -LiteralPath $archivePath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualSha256 -ne $ExpectedSha256) {
        throw 'The GitHub Actions runner download failed its SHA-256 verification. Setup stopped.'
    }

    Expand-Archive -LiteralPath $archivePath -DestinationPath $InstallDirectory -Force
    if (-not (Test-Path -LiteralPath (Join-Path $InstallDirectory 'config.cmd'))) {
        throw 'The verified runner archive did not contain config.cmd.'
    }

    Write-Host 'Requesting a short-lived registration token for Brightdesk-Printing...'
    $registrationToken = (& $ghCommand.Source api --method POST $RegistrationEndpoint --jq '.token' 2>$null | Out-String).Trim()
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($registrationToken)) {
        throw 'GitHub did not issue a runner registration token. Check repository administrator access.'
    }

    $configArguments = @(
        '--url', $RepositoryUrl,
        '--token', $registrationToken,
        '--name', $RunnerName,
        '--labels', $RunnerLabel,
        '--work', '_work',
        '--runasservice',
        '--unattended'
    )
    $registrationToken = $null

    $configScript = Join-Path $InstallDirectory 'config.cmd'
    Push-Location -LiteralPath $InstallDirectory
    try {
        & $configScript @configArguments
        $configExitCode = $LASTEXITCODE
    }
    finally {
        Pop-Location
        $configArguments = $null
        $registrationToken = $null
    }
    if ($configExitCode -ne 0) {
        throw "The GitHub runner configuration returned exit code $configExitCode."
    }

    $service = Get-CimInstance -ClassName Win32_Service |
        Where-Object {
            $_.Name -like 'actions.runner.*' -and
            $_.PathName -like "*$InstallDirectory*"
        } |
        Select-Object -First 1
    if ($null -eq $service) {
        throw 'The runner registration completed, but its Windows service was not found.'
    }

    if ($service.State -ne 'Running') {
        Start-Service -Name $service.Name
    }

    $online = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        Start-Sleep -Seconds 2
        $current = Get-RegisteredRunners -GhPath $ghCommand.Source |
            Where-Object { $_.name -eq $RunnerName } |
            Select-Object -First 1
        if ($null -ne $current -and $current.status -eq 'online' -and (Test-RunnerHasRequiredLabel -Runner $current)) {
            $online = $true
            break
        }
    }
    if (-not $online) {
        throw 'The Windows runner service started, but GitHub did not confirm the dedicated Printing runner online within 60 seconds.'
    }

    Write-Host ''
    Write-Host 'SUCCESS: Brightdesk Printing Windows runner is online.' -ForegroundColor Green
    Write-Host "Runner: $RunnerName"
    Write-Host "Required label: $RunnerLabel"
    Write-Host 'The runner is registered only to the private Brightdesk-Printing repository.'
}
catch {
    $exitCode = 1
    Write-Host ''
    Write-Host "SETUP STOPPED: $($_.Exception.Message)" -ForegroundColor Red
}
finally {
    $registrationToken = $null
    $configArguments = $null
    if ($null -ne $tempDirectory -and (Test-Path -LiteralPath $tempDirectory)) {
        Remove-Item -LiteralPath $tempDirectory -Recurse -Force -ErrorAction SilentlyContinue
    }
}

if ($exitCode -ne 0) {
    Read-Host 'Press Enter to close this window' | Out-Null
}
exit $exitCode
