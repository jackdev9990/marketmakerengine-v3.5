# 21k helper: uninstall an existing LiquidityCharts install (UIA -> Yes), close app windows first.
$ErrorActionPreference = 'Continue'
$desk = [Environment]::GetFolderPath('DesktopDirectory')
$menu = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'
$inst = Join-Path (Join-Path $env:LOCALAPPDATA 'LiquidityCharts') 'LiquidityCharts.exe'
if (-not (Test-Path $inst)) { 'nothing installed'; exit 0 }
Start-Process $inst -ArgumentList '--uninstall'
Start-Sleep -Seconds 2
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class WU {
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
}
'@
Add-Type -AssemblyName UIAutomationClient
$dlg = Get-Process | Where-Object { $_.ProcessName -eq 'LiquidityCharts' -and $_.MainWindowTitle -like 'Uninstall*' }
if ($dlg) {
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($dlg.MainWindowHandle)
  $yes = $root.FindFirst([System.Windows.Automation.TreeScope]::Children,
    (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'Yes')))
  [WU]::PostMessage($dlg.MainWindowHandle, 0x111, [IntPtr]6, [IntPtr]$yes.Current.NativeWindowHandle) | Out-Null
  Start-Sleep -Seconds 4
}
$dir = Join-Path $env:LOCALAPPDATA 'LiquidityCharts'
$arp = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LiquidityCharts'
"folder gone = $(-not (Test-Path $dir)); arp gone = $(-not (Test-Path $arp))"
