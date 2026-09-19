# 21k.3: wipe any LiquidityCharts install state (folder, ARP key, shortcuts).
$dir = Join-Path $env:LOCALAPPDATA 'LiquidityCharts'
$arp = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LiquidityCharts'
$menu = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'
$desk = [Environment]::GetFolderPath('DesktopDirectory')
foreach ($lnk in @((Join-Path $desk 'LiquidityCharts.lnk'), (Join-Path $menu 'LiquidityCharts.lnk'), (Join-Path $menu 'Uninstall LiquidityCharts.lnk'))) {
  Remove-Item $lnk -Force -ErrorAction SilentlyContinue
}
Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item $arp -Recurse -Force -ErrorAction SilentlyContinue
"folder gone = $(-not (Test-Path $dir))"
"arp gone    = $(-not (Test-Path $arp))"
