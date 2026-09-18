# 21k.2: drive the full setup wizard via UIA, screenshot every page, verify the install.
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class WF3 {
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
}
'@
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class WW {
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    public struct RECT { public int L, T, R, B; }
}
'@
$out = 'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo\tools\_mrk'
$exe = 'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo\deploy\win-setup\LiquidityCharts-Setup.exe'

function Shot([string]$name, [IntPtr]$h) {
  [WW]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 400
  $r = New-Object WW+RECT
  [WW]::GetWindowRect($h, [ref]$r) | Out-Null
  $w = $r.R - $r.L; $hh = $r.B - $r.T
  $bmp = New-Object System.Drawing.Bitmap($w, $hh)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size)
  $bmp.Save("$out\$name", [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Host "shot $name"
}
function Elem($root, [string]$name) {
  # WinForms controls surface to UIA as Panes; match by name only.
  $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $name)
  $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
}
function Click([string]$name) {
  $b = Elem $script:root $name
  if (-not $b) { throw "element not found: $name" }
  $r = $b.Current.BoundingRectangle
  $x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)
  [WF3]::SetCursorPos($x, $y) | Out-Null
  Start-Sleep -Milliseconds 120
  [WF3]::mouse_event(2, 0, 0, 0, 0)   # LEFTDOWN
  [WF3]::mouse_event(4, 0, 0, 0, 0)   # LEFTUP
  Start-Sleep -Milliseconds 300
}

Start-Process $exe
# Get-Process.MainWindowHandle reports 0 for this window, so locate it by title via EnumWindows.
# Poll: a freshly rebuilt exe can take seconds longer on first launch (AV scan).
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class WF {
    public delegate bool CB(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(CB cb, IntPtr l);
    [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
}
'@
$script:hwnd = [IntPtr]::Zero
$cb = {
    param($h, $l)
    $sb = New-Object System.Text.StringBuilder 256
    [WF]::GetWindowText($h, $sb, 256) | Out-Null
    if ($sb.ToString() -eq 'Liquidity Charts Setup' -and [WF]::IsWindowVisible($h)) { $script:hwnd = $h; return $false }
    return $true
}
1..40 | ForEach-Object {
    [WF]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
    if ($script:hwnd -ne [IntPtr]::Zero) { return }
    Start-Sleep -Milliseconds 500
}
"wizard hwnd = $script:hwnd"
if ($script:hwnd -eq [IntPtr]::Zero) { throw 'wizard window never appeared' }
$script:root = [System.Windows.Automation.AutomationElement]::FromHandle($script:hwnd)
Shot 'r21-k6-wizard-welcome.png' $script:hwnd
Click 'Next >'
Start-Sleep -Milliseconds 600
Shot 'r21-k7-wizard-license.png' $script:hwnd
$cb = Elem $script:root 'I accept the terms in the License Agreement'
$r = $cb.Current.BoundingRectangle
$x = [int]($r.X + 10); $y = [int]($r.Y + $r.Height / 2)   # click the checkbox itself, not its label
[WF3]::SetCursorPos($x, $y) | Out-Null
Start-Sleep -Milliseconds 120
[WF3]::mouse_event(2, 0, 0, 0, 0); [WF3]::mouse_event(4, 0, 0, 0, 0)
Start-Sleep -Milliseconds 400
Click 'Next >'
Start-Sleep -Milliseconds 600
Shot 'r21-k8-wizard-ready.png' $script:hwnd
Click 'Install'
Start-Sleep -Seconds 4
Shot 'r21-k9-wizard-finish.png' $script:hwnd
Click 'Finish'
Start-Sleep -Seconds 3

# verify install artifacts
$dir = Join-Path $env:LOCALAPPDATA 'LiquidityCharts'
$arp = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\LiquidityCharts' -ErrorAction SilentlyContinue
"exe installed    = $(Test-Path (Join-Path $dir 'LiquidityCharts.exe'))"
"ARP version      = $($arp.DisplayVersion)"
"desk shortcut    = $(Test-Path (Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'LiquidityCharts.lnk'))"
"wizard exited    = $(-not (Get-Process 'LiquidityCharts-Setup' -ErrorAction SilentlyContinue))"

