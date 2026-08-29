# capture-window.ps1 - screenshot any window by title substring, without stealing focus.
# Used for visual audits of the local preview while iterating.
#
#   powershell -File tools\capture-window.ps1 -Match "Orderflow" -Out shot.png

param(
  [Parameter(Mandatory = $true)][string]$Match,
  [string]$Exclude = "Exocharts",
  [string]$Out = "shot.png"
)

Add-Type -AssemblyName System.Drawing

if (-not ([System.Management.Automation.PSTypeName]'WinCap').Type) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class WinCap {
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint f);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int m);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lp);
  public delegate bool EnumProc(IntPtr h, IntPtr lp);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public static System.Collections.Generic.List<IntPtr> H = new System.Collections.Generic.List<IntPtr>();
  public static bool Collect(IntPtr h, IntPtr l) { H.Add(h); return true; }
  public static IntPtr[] All() { H.Clear(); EnumWindows(new EnumProc(Collect), IntPtr.Zero); return H.ToArray(); }
  public static string Title(IntPtr h) {
    int n = GetWindowTextLength(h); if (n == 0) return "";
    StringBuilder sb = new StringBuilder(n + 1); GetWindowText(h, sb, sb.Capacity); return sb.ToString();
  }
}
"@
}

$target = [IntPtr]::Zero
$title = ""
foreach ($h in [WinCap]::All()) {
  if (-not [WinCap]::IsWindowVisible($h)) { continue }
  $t = [WinCap]::Title($h)
  if (-not $t) { continue }
  # -Exclude keeps a capture from grabbing a DIFFERENT app whose title happens to contain the
  # match. "chart" matched the owner's own Exocharts window and produced a screenshot of the
  # reference terminal that was then read as though it were ours.
  if ($Exclude -and $t -like "*$Exclude*") { continue }
  if ($t -like "*$Match*") { $target = $h; $title = $t; break }
}
if ($target -eq [IntPtr]::Zero) { Write-Output "no visible window matching '$Match'"; exit 1 }

if ([WinCap]::IsIconic($target)) { [void][WinCap]::ShowWindow($target, 9); Start-Sleep -Milliseconds 900 }

$r = New-Object WinCap+RECT
[void][WinCap]::GetWindowRect($target, [ref]$r)
$w = $r.Right - $r.Left; $h2 = $r.Bottom - $r.Top
if ($w -lt 50 -or $h2 -lt 50) { Write-Output "window too small ($w x $h2)"; exit 1 }

$bmp = New-Object System.Drawing.Bitmap($w, $h2)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$hdc = $g.GetHdc()
$ok = [WinCap]::PrintWindow($target, $hdc, 2)
$g.ReleaseHdc($hdc); $g.Dispose()
if (-not $ok) { Write-Output "PrintWindow failed"; $bmp.Dispose(); exit 1 }

$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output "saved $Out  ($w x $h2)  from '$title'"
