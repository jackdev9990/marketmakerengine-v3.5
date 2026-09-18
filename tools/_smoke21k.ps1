# 21k smoke test: install -> verify -> uninstall, no browser windows opened.
# Install copies itself + makes shortcuts BEFORE the blocking MessageBox, so we
# kill the process while the dialog is up (Launch() never runs).
Add-Type -AssemblyName System.Windows.Forms
$ErrorActionPreference = 'Stop'
$exe  = 'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo\deploy\win-setup\LiquidityCharts-Setup.exe'
$dir  = Join-Path $env:LOCALAPPDATA 'LiquidityCharts'
$inst = Join-Path $dir 'LiquidityCharts.exe'
$desk = [Environment]::GetFolderPath('DesktopDirectory')
$menu = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'

"pre: installed exists = $(Test-Path $inst)"

# --- INSTALL ---
Start-Process $exe
Start-Sleep -Seconds 3
"install: exe copied    = $(Test-Path $inst)"
"install: exe identical = $((Get-FileHash $exe -Algorithm MD5).Hash -eq (Get-FileHash $inst -Algorithm MD5).Hash)"
foreach ($lnk in @((Join-Path $desk 'LiquidityCharts.lnk'), (Join-Path $menu 'LiquidityCharts.lnk'), (Join-Path $menu 'Uninstall LiquidityCharts.lnk'))) {
  "install: $(Split-Path -Leaf $lnk) = $(Test-Path $lnk)"
}

# kill the installer while its MessageBox is up (Edge not yet launched)
Get-Process 'LiquidityCharts-Setup' -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 1
"edge opened = $([bool](Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like '*Liquidity*' }))"

# --- UNINSTALL (installed exe --uninstall -> YesNo dialog -> Enter = Yes) ---
Start-Process $inst -ArgumentList '--uninstall'
Start-Sleep -Seconds 2
$dlg = Get-Process | Where-Object { $_.ProcessName -eq 'LiquidityCharts' }
$ws = New-Object -ComObject WScript.Shell
"dialog found = $([bool]$dlg); activated = $($ws.AppActivate($dlg.Id))"
Start-Sleep -Milliseconds 800
[System.Windows.Forms.SendKeys]::SendWait('~')   # Enter = Yes
Start-Sleep -Seconds 4
"uninstall: exe gone        = $(-not (Test-Path $inst))"
"uninstall: folder gone     = $(-not (Test-Path $dir))"
"uninstall: desk lnk gone   = $(-not (Test-Path (Join-Path $desk 'LiquidityCharts.lnk')))"
"uninstall: menu lnk gone   = $(-not (Test-Path (Join-Path $menu 'LiquidityCharts.lnk')))"
"uninstall: uninst lnk gone = $(-not (Test-Path (Join-Path $menu 'Uninstall LiquidityCharts.lnk')))"
