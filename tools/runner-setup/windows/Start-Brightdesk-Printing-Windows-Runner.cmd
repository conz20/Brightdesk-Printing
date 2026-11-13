@echo off
setlocal EnableExtensions

set "INSTALLER_PATH=%TEMP%\Brightdesk-Printing-Windows-Runner-%RANDOM%%RANDOM%.ps1"
set "INSTALLER_URL=https://raw.githubusercontent.com/conz20/Brightdesk-Printing/3f842712db8d5a4ecbb5d203baa9e37c17921c59/tools/runner-setup/windows/Install-Brightdesk-Printing-Windows-Runner.ps1"
set "INSTALLER_GIT_BLOB_SHA=55c29db318ac1ee5df1cbabfd20e7d1443b8cd32"

echo Downloading the pinned Brightdesk Printing Windows runner setup...
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $installer=$env:INSTALLER_PATH; try { Invoke-WebRequest -Uri '%INSTALLER_URL%' -OutFile $installer -UseBasicParsing; $actual=(& git.exe hash-object $installer 2>$null | Out-String).Trim(); if ($LASTEXITCODE -ne 0 -or $actual -ne '%INSTALLER_GIT_BLOB_SHA%') { throw 'The downloaded setup file failed its pinned Git object SHA-1 check. Run the Brightdesk Suite Windows runner setup first so Git for Windows is available.' }; Write-Host 'Pinned setup file verified.' -ForegroundColor Green } catch { if (Test-Path -LiteralPath $installer) { Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue }; Write-Host ('SETUP STOPPED: ' + $_.Exception.Message) -ForegroundColor Red; exit 1 }"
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
