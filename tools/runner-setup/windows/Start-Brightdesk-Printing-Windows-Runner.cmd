@echo off
setlocal EnableExtensions

set "INSTALLER_PATH=%TEMP%\Brightdesk-Printing-Windows-Runner-%RANDOM%%RANDOM%.ps1"
set "INSTALLER_API_PATH=repos/conz20/Brightdesk-Printing/contents/tools/runner-setup/windows/Install-Brightdesk-Printing-Windows-Runner.ps1?ref=a3397333c9b948af80e024149a619c6b25ba8d0f"
set "INSTALLER_GIT_BLOB_SHA=b9c2336b4abb951110ae98744a00bd23716bb059"

echo Downloading the pinned Brightdesk Printing Windows runner setup...
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $installer=$env:INSTALLER_PATH; try { $encoded=(& gh.exe api $env:INSTALLER_API_PATH --jq '.content' 2>$null | Out-String) -replace '\s',''; if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($encoded)) { throw 'GitHub CLI must be installed and signed in as conz20 before this private-repository setup can be downloaded.' }; $bytes=[Convert]::FromBase64String($encoded); [System.IO.File]::WriteAllBytes($installer,$bytes); $actual=(& git.exe hash-object $installer 2>$null | Out-String).Trim(); if ($LASTEXITCODE -ne 0 -or $actual -ne '%INSTALLER_GIT_BLOB_SHA%') { throw 'The downloaded setup file failed its pinned Git object SHA-1 check. Run the Brightdesk Suite Windows runner setup first so Git for Windows is available.' }; Write-Host 'Pinned private-repository setup file verified.' -ForegroundColor Green } catch { if (Test-Path -LiteralPath $installer) { Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue }; Write-Host ('SETUP STOPPED: ' + $_.Exception.Message) -ForegroundColor Red; exit 1 }"
if errorlevel 1 (
  echo.
  echo The setup file could not be downloaded and verified.
  pause
  exit /b 1
)

echo.
echo Starting the verified Brightdesk Printing runner setup...
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%INSTALLER_PATH%"
set "RESULT=%ERRORLEVEL%"
if exist "%INSTALLER_PATH%" del /f /q "%INSTALLER_PATH%" >nul 2>nul

if not "%RESULT%"=="0" (
  echo.
  echo Setup did not finish successfully. No Brightdesk workflow has been changed.
  pause
)
exit /b %RESULT%
