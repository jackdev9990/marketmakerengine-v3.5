$ErrorActionPreference = 'Continue'
$repo = 'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class WC2 {
  public delegate bool EP(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EP cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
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
$exe = Join-Path $repo 'deploy\win-setup\LiquidityCharts-Setup.exe'
$out = Join-Path $repo '_mrk\r21o-wizard.png'
$p = Start-Process -FilePath $exe -PassThru
Start-Sleep -Milliseconds 3500
$h = [WC2]::Find('Setup - Liquidity Charts')
if ($h -eq [IntPtr]::Zero) { 'WIZARD WINDOW NOT FOUND'; Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; exit 1 }
$r = New-Object WC2+RECT
[WC2]::GetWindowRect($h, [ref]$r) | Out-Null
$w = $r.R - $r.L; $hh = $r.B - $r.T
$bmp = New-Object System.Drawing.Bitmap $w, $hh
$g = [System.Drawing.Graphics]::FromImage($bmp)
$dc = $g.GetHdc()
[WC2]::PrintWindow($h, $dc, 2) | Out-Null
$g.ReleaseHdc($dc); $g.Dispose()
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
'SHOT SAVED'
[WC2]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
Start-Sleep -Milliseconds 800
'CLOSED'