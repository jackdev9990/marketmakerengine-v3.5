# 21k smoke test v2 (versioned installer): install -> verify (files, shortcuts, ARP) -> uninstall.
# Install copies itself + makes shortcuts + writes the ARP registry key BEFORE the blocking
# MessageBox, so we kill the process while the dialog is up (Launch()/update never run).
Add-Type -AssemblyName System.Windows.Forms
$ErrorActionPreference = 'Stop'
$exe  = 'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo\deploy\win-setup\LiquidityCharts-Setup.exe'
$dir  = Join-Path $env:LOCALAPPDATA 'LiquidityCharts'
$inst = Join-Path $dir 'LiquidityCharts.exe'
$desk = [Environment]::GetFolderPath('DesktopDirectory')
$menu = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'
$arp  = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LiquidityCharts'

"pre: installed exists = $(Test-Path $inst); arp exists = $(Test-Path $arp)"

# --- INSTALL ---
Start-Process $exe
Start-Sleep -Seconds 3
"install: exe copied    = $(Test-Path $inst)"
"install: exe identical = $((Get-FileHash $exe -Algorithm MD5).Hash -eq (Get-FileHash $inst -Algorithm MD5).Hash)"
foreach ($lnk in @((Join-Path $desk 'LiquidityCharts.lnk'), (Join-Path $menu 'LiquidityCharts.lnk'), (Join-Path $menu 'Uninstall LiquidityCharts.lnk'))) {
  "install: $(Split-Path -Leaf $lnk) = $(Test-Path $lnk)"
}
$arpv = Get-ItemProperty $arp -ErrorAction SilentlyContinue
"install: ARP DisplayName    = $($arpv.DisplayName)"
"install: ARP DisplayVersion = $($arpv.DisplayVersion)"
"install: ARP Publisher      = $($arpv.Publisher)"
"install: ARP Uninstall ok   = $($arpv.UninstallString -like '*LiquidityCharts.exe* --uninstall')"

# kill the installer while its MessageBox is up (Launch never runs)
Get-Process 'LiquidityCharts-Setup' -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 1

# --- UNINSTALL (installed exe --uninstall -> YesNo dialog) ---
Start-Process $inst -ArgumentList '--uninstall'
Start-Sleep -Seconds 2
# Click Yes without focus games: find the dialog's Yes button via UIA, then post the dialog
# WM_COMMAND with wParam = IDYES (6). (SendKeys Enter proved unreliable from a service console.)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class Win32Smoke {
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
}
'@
Add-Type -AssemblyName UIAutomationClient
$dlg = Get-Process | Where-Object { $_.ProcessName -eq 'LiquidityCharts' -and $_.MainWindowTitle -like 'Uninstall*' }
"dialog found = $([bool]$dlg)"
if ($dlg) {
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($dlg.MainWindowHandle)
  $yes = $root.FindFirst([System.Windows.Automation.TreeScope]::Children,
    (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'Yes')))
  [Win32Smoke]::PostMessage($dlg.MainWindowHandle, 0x111, [IntPtr]6, [IntPtr]$yes.Current.NativeWindowHandle) | Out-Null
  Start-Sleep -Seconds 4
}
"uninstall: exe gone        = $(-not (Test-Path $inst))"
"uninstall: folder gone     = $(-not (Test-Path $dir))"
"uninstall: desk lnk gone   = $(-not (Test-Path (Join-Path $desk 'LiquidityCharts.lnk')))"
"uninstall: menu lnk gone   = $(-not (Test-Path (Join-Path $menu 'LiquidityCharts.lnk')))"
"uninstall: uninst lnk gone = $(-not (Test-Path (Join-Path $menu 'Uninstall LiquidityCharts.lnk')))"
"uninstall: arp gone        = $(-not (Test-Path $arp))"
