# Adds a real queue to the print system of this Windows computer. It uses the PDF driver that comes with Windows
# and a port that is a file, so the paper lands in a folder and nobody is asked where to save it.
# For checking computers only, not for your own.
$ErrorActionPreference = 'Stop'

$name = if ($env:BRIGHTDESK_CHECK_PRINTER) { $env:BRIGHTDESK_CHECK_PRINTER } else { 'Brightdesk_Check' }
$paper = $env:BRIGHTDESK_CHECK_PAPER
if (-not $paper) { throw 'Set BRIGHTDESK_CHECK_PAPER to the folder for the paper.' }
$driver = 'Microsoft Print To PDF'

New-Item -ItemType Directory -Force -Path $paper | Out-Null
Set-Service -Name Spooler -StartupType Automatic
Start-Service -Name Spooler

if (-not (Get-PrinterDriver -Name $driver -ErrorAction SilentlyContinue)) {
  Enable-WindowsOptionalFeature -Online -NoRestart -FeatureName Printing-PrintToPDFServices-Features | Out-Null
  if (-not (Get-PrinterDriver -Name $driver -ErrorAction SilentlyContinue)) { Add-PrinterDriver -Name $driver }
}

# The print system writes the file as another account.
icacls $paper /grant '*S-1-1-0:(OI)(CI)M' | Out-Null
$port = Join-Path $paper 'paper.pdf'
Add-PrinterPort -Name $port
Add-Printer -Name $name -DriverName $driver -PortName $port
Get-CimInstance Win32_Printer -Filter "Name='$name'" | Invoke-CimMethod -MethodName SetDefaultPrinter | Out-Null
Get-CimInstance Win32_Printer | Format-Table Name, Default, DriverName, PortName, PrinterStatus -AutoSize
