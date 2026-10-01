$ErrorActionPreference = 'Continue'
$r = 'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class WC {
  public delegate bool EP(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EP cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static IntPtr Find(uint want) {
    IntPtr f = IntPtr.Zero;
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid == want && IsWindowVisible(h)) {
        var sb = new StringBuilder(128); GetWindowText(h, sb, 128);
        if (sb.ToString() == "Liquidity Charts") { f = h; return false; }
      }
      return true;
    }, IntPtr.Zero);
    return f;
  }
}
'@
Add-Type -AssemblyName System.Drawing
$p = Get-Process LiquidityCharts-Setup -ErrorAction SilentlyContinue
if (-not $p) { Write-Output 'NO PROC'; exit }
$h = [WC]::Find([uint32]$p.Id)
Write-Output ("host hwnd: " + $h)
[WC]::ShowWindow($h, 9) | Out-Null
Start-Sleep -Milliseconds 900
$bmp = New-Object System.Drawing.Bitmap(1700, 56)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$hdc = $g.GetHdc()
[WC]::PrintWindow($h, $hdc, 2) | Out-Null
$g.ReleaseHdc($hdc)
$g.Dispose()
$bmp.Save("$r\_mrk\r21k11-chip4.png", [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output 'saved'
Get-Content $env:TEMP\lcsetup.log -Tail 6
