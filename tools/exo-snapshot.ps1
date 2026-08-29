# exo-snapshot.ps1 - wait for Exocharts to exit, snapshot its H2 settings DB, relaunch the app immediately.
# The app holds an exclusive lock on dao\exo_one.mv.db while running, so the copy has to happen
# in the gap. Relaunch is fired the moment the copy lands so the owner's downtime is seconds.
param([int]$WaitSeconds = 900, [string]$OutDir = '', [switch]$Close)

$ErrorActionPreference = 'Stop'
# NEVER default into the repo: the store carries the owner personal Position Tool risk settings
# (accountEquity and similar). It goes to TEMP unless a path is passed explicitly.
$out  = if ($OutDir) { $OutDir } else { Join-Path $env:TEMP 'exo-snapshot' }
if (-not (Test-Path $out)) { New-Item -ItemType Directory -Path $out -Force | Out-Null }
$src  = 'C:\Exocharts\dao\exo_one.mv.db'
$dst  = Join-Path $out 'exo_one.mv.db'
$launch = 'C:\Exocharts\Exocharts-SafeLaunch.cmd'

# -Close asks the app to shut itself down instead of waiting for a human to do it.
#
# CloseMainWindow posts WM_CLOSE, which is the same thing the window's X button does: Exocharts
# runs its own shutdown, H2 commits and releases the store cleanly. Stop-Process is deliberately
# NOT used and must not be added here - killing a live H2 database mid-write is how a settings
# store gets corrupted, and this one is the reference the product is built against.
if ($Close) {
  $procs = @(Get-Process -Name 'Exocharts' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 })
  if ($procs.Count -eq 0) {
    Write-Output 'no Exocharts window to close (already closed, or minimised to tray)'
  }
  foreach ($p in $procs) {
    Write-Output ("asking pid {0} to close" -f $p.Id)
    [void]$p.CloseMainWindow()
  }
}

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
