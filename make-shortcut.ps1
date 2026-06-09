# Creates a "Claude Usage" shortcut (Desktop + project folder) that launches
# the overlay with no terminal window. Paths are derived from this script's
# location, so it works wherever the project lives. Run: npm run shortcut
$ErrorActionPreference = 'Stop'

$proj = $PSScriptRoot
$electron = Join-Path $proj 'node_modules\electron\dist\electron.exe'
$ico = Join-Path $proj 'assets\icon.ico'

if (-not (Test-Path $electron)) {
  Write-Host "Electron not found. Run 'npm install' first." -ForegroundColor Yellow
  exit 1
}

$ws = New-Object -ComObject WScript.Shell
$targets = @([Environment]::GetFolderPath('Desktop'), $proj)

foreach ($dir in $targets) {
  $lnk = Join-Path $dir 'Claude Usage.lnk'
  $sc = $ws.CreateShortcut($lnk)
  $sc.TargetPath = $electron
  $sc.Arguments = '"' + $proj + '"'
  $sc.WorkingDirectory = $proj
  if (Test-Path $ico) { $sc.IconLocation = "$ico,0" }
  $sc.WindowStyle = 1
  $sc.Description = 'Claude Usage overlay'
  $sc.Save()
  Write-Host "Created: $lnk"
}
