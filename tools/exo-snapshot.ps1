# exo-snapshot.ps1 - wait for Exocharts to exit, snapshot its H2 settings DB, relaunch the app immediately.
# The app holds an exclusive lock on dao\exo_one.mv.db while running, so the copy has to happen
# in the gap. Relaunch is fired the moment the copy lands so the owner's downtime is seconds.
param([int]$WaitSeconds = 900, [string]$OutDir = '')

$ErrorActionPreference = 'Stop'
# NEVER default into the repo: the store carries the owner personal Position Tool risk settings
# (accountEquity and similar). It goes to TEMP unless a path is passed explicitly.
$out  = if ($OutDir) { $OutDir } else { Join-Path $env:TEMP 'exo-snapshot' }
if (-not (Test-Path $out)) { New-Item -ItemType Directory -Path $out -Force | Out-Null }
$src  = 'C:\Exocharts\dao\exo_one.mv.db'
$dst  = Join-Path $out 'exo_one.mv.db'
$launch = 'C:\Exocharts\Exocharts-SafeLaunch.cmd'

Write-Output "waiting for Exocharts to exit (up to $WaitSeconds s)..."
$deadline = (Get-Date).AddSeconds($WaitSeconds)
while ((Get-Date) -lt $deadline) {
  if (-not (Get-Process -Name 'Exocharts' -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 500
}
if (Get-Process -Name 'Exocharts' -ErrorAction SilentlyContinue) {
  Write-Output 'TIMEOUT: Exocharts still running, nothing copied.'
  exit 1
}

# Windows can hold the handle briefly after the process object disappears; retry the copy.
$copied = $false
for ($i = 0; $i -lt 40; $i++) {
  try { Copy-Item $src $dst -Force; $copied = $true; break }
  catch { Start-Sleep -Milliseconds 500 }
}
if (-not $copied) { Write-Output 'FAILED to copy the db'; exit 1 }
Write-Output ('COPIED ' + (Get-Item $dst).Length + ' bytes')

if (Test-Path $launch) {
  Start-Process -FilePath $launch -WorkingDirectory 'C:\Exocharts' -WindowStyle Hidden
  Write-Output 'RELAUNCHED via Safe Launch'
} else {
  Write-Output 'NOTE: Safe Launch cmd not found; reopen Exocharts yourself'
}
