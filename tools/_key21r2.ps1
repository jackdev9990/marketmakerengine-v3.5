$ErrorActionPreference = 'Continue'
$repo = 'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class WK3 {
  public delegate bool EP(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EP cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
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
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$h = [WK3]::Find('Liquidity Charts')
if ($h -eq [IntPtr]::Zero) { 'WINDOW NOT FOUND'; exit 1 }
[WK3]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 600
$r = New-Object WK3+RECT
[WK3]::GetWindowRect($h, [ref]$r) | Out-Null

# click the tick field (window-relative ~494,74 from r21r-launch.png)
$mx = $r.L + 494; $my = $r.T + 74
[WK3]::SetCursorPos($mx, $my) | Out-Null
Start-Sleep -Milliseconds 150
[WK3]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)   # LEFTDOWN
[WK3]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)   # LEFTUP
Start-Sleep -Milliseconds 500

# real keystrokes through the OS: these land on the FORM (the bug state) and must be
# forwarded to the chart to have any effect
[System.Windows.Forms.SendKeys]::SendWait('^a')
Start-Sleep -Milliseconds 150
[System.Windows.Forms.SendKeys]::SendWait('40')
Start-Sleep -Milliseconds 250
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Start-Sleep -Milliseconds 2500

$bmp = New-Object System.Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$dc = $g.GetHdc()
[WK3]::PrintWindow($h, $dc, 2) | Out-Null
$g.ReleaseHdc($dc); $g.Dispose()
$bmp.Save((Join-Path $repo '_mrk\r21r-typed.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
'TYPED + SHOT SAVED'
