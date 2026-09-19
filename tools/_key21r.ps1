$ErrorActionPreference = 'Continue'
$repo = 'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class WK2 {
  public delegate bool EP(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EP cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public struct RECT { public int L, T, R, B; }
  public static IntPtr Find(string title) {
    IntPtr f = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(128); GetWindowText(h, sb, 128);
      if (sb.ToString().IndexOf(title, StringComparison.OrdinalIgnoreCase) >= 0) { f = h; return false; }
      return true;
    }, IntPtr.Zero);
    return f;
  }
}
'@
Add-Type -AssemblyName System.Drawing

# 1) stop any running instance (it holds the exe lock; its kiosk child is killed by the new
#    launch's own stale-profile sweep)
Get-Process LiquidityCharts -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 1200

# 2) swap in the new build (backup the old)
$inst = Join-Path $env:LOCALAPPDATA 'LiquidityCharts\LiquidityCharts.exe'
Copy-Item $inst "$inst.143.bak" -Force
Copy-Item (Join-Path $repo 'deploy\win-setup\LiquidityCharts-Setup.exe') $inst -Force
'exe swapped: ' + (Get-Item $inst).VersionInfo.FileVersion

# 3) launch and wait for the adopt (loading box 420 wide -> frame 1600 wide)
$p = Start-Process -FilePath $inst -PassThru
$h = [IntPtr]::Zero
for ($i = 0; $i -lt 80; $i++) {
  Start-Sleep -Milliseconds 500
  $h = [WK2]::Find('Liquidity Charts')
  if ($h -ne [IntPtr]::Zero) {
    $r = New-Object WK2+RECT
    [WK2]::GetWindowRect($h, [ref]$r) | Out-Null
    if (($r.R - $r.L) -gt 1000) { break }
  }
}
if ($h -eq [IntPtr]::Zero) { 'WINDOW NOT FOUND'; exit 1 }
Start-Sleep -Seconds 8   # first paint + live tape
$r = New-Object WK2+RECT
[WK2]::GetWindowRect($h, [ref]$r) | Out-Null
"window: $($r.L),$($r.T) $($r.R - $r.L)x$($r.B - $r.T)"

# 4) screenshot, leave running for the typing phase
$w = $r.R - $r.L; $hh = $r.B - $r.T
$bmp = New-Object System.Drawing.Bitmap $w, $hh
$g = [System.Drawing.Graphics]::FromImage($bmp)
$dc = $g.GetHdc()
[WK2]::PrintWindow($h, $dc, 2) | Out-Null
$g.ReleaseHdc($dc); $g.Dispose()
$bmp.Save((Join-Path $repo '_mrk\r21r-launch.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
'SHOT SAVED - app left running'
