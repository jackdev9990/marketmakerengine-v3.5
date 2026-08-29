# capture-exo.ps1 - screenshot every visible Exocharts window without stealing focus.
#
# PrintWindow with PW_RENDERFULLCONTENT (2) renders the window into a bitmap even when it is
# occluded by VS Code. SetForegroundWindow is deliberately NOT used - VS Code re-grabs focus
# and the capture races.
#
# Watch mode does NOT dedupe on exact pixel equality: the chart is live, so the price ticks on
# every frame and nothing is ever identical. It compares a downscaled grayscale fingerprint and
# only writes a frame when the window changed by more than -Threshold percent, which is what
# opening a settings dialog, switching a tab, or toggling an indicator looks like. Any window
# that is not the main chart window (i.e. a dialog) is always captured on first sight.
#
# Single shot:  powershell -File tools\capture-exo.ps1 -OutDir ..\exo-capture -Label toolbar
# Walkthrough:  powershell -File tools\capture-exo.ps1 -OutDir ..\exo-capture -Watch 2 -Count 600

param(
  [string]$OutDir    = "exo-capture",
  [string]$Label     = "",
  [int]$Watch        = 0,      # seconds between polls; 0 = single shot
  [int]$Count        = 1,      # number of polls in watch mode
  [double]$Threshold = 3.0,    # percent of the fingerprint that must change to save a frame
  [bool]$Restore     = $true   # un-minimize Exocharts windows before capturing
)

Add-Type -AssemblyName System.Drawing

if (-not ([System.Management.Automation.PSTypeName]'Win32Cap').Type) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public class Win32Cap {
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder s, int max);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lp);

  public delegate bool EnumProc(IntPtr hWnd, IntPtr lp);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }

  public static System.Collections.Generic.List<IntPtr> Handles = new System.Collections.Generic.List<IntPtr>();
  public static bool Collect(IntPtr h, IntPtr l) { Handles.Add(h); return true; }
  public static IntPtr[] All() {
    Handles.Clear();
    EnumWindows(new EnumProc(Collect), IntPtr.Zero);
    return Handles.ToArray();
  }
  public static string Title(IntPtr h) {
    int n = GetWindowTextLength(h);
    if (n == 0) return "";
    StringBuilder sb = new StringBuilder(n + 1);
    GetWindowText(h, sb, sb.Capacity);
    return sb.ToString();
  }
}
"@
}

$exoPids = @(Get-Process -Name Exocharts -ErrorAction SilentlyContinue | ForEach-Object { [uint32]$_.Id })
if ($exoPids.Count -eq 0) { Write-Output "Exocharts is not running."; exit 1 }

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

function Sanitize([string]$s) {
  if ([string]::IsNullOrWhiteSpace($s)) { return "dialog" }
  $clean = ($s -replace '[^A-Za-z0-9\-_ ]', '') -replace '\s+', '-'
  if ($clean.Length -gt 40) { $clean = $clean.Substring(0, 40) }
  if ([string]::IsNullOrWhiteSpace($clean)) { return "dialog" }
  return $clean.ToLower()
}

# 64x36 grayscale fingerprint: big enough to notice a dialog or a panel, small enough that
# candles ticking one pixel does not register.
$FW = 64; $FH = 36
function Fingerprint($bmp) {
  $small = New-Object System.Drawing.Bitmap($FW, $FH)
  $g = [System.Drawing.Graphics]::FromImage($small)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBilinear
  $g.DrawImage($bmp, 0, 0, $FW, $FH)
  $g.Dispose()
  $fp = New-Object 'byte[]' ($FW * $FH)
  $i = 0
  for ($y = 0; $y -lt $FH; $y++) {
    for ($x = 0; $x -lt $FW; $x++) {
      $c = $small.GetPixel($x, $y)
      $fp[$i++] = [byte](($c.R * 30 + $c.G * 59 + $c.B * 11) / 100)
    }
  }
  $small.Dispose()
  return $fp
}

function PercentChanged($a, $b) {
  if ($null -eq $a -or $null -eq $b) { return 100.0 }
  $diff = 0
  for ($i = 0; $i -lt $a.Length; $i++) {
    if ([Math]::Abs([int]$a[$i] - [int]$b[$i]) -gt 12) { $diff++ }   # 12/255 ignores antialias noise
  }
  return (100.0 * $diff / $a.Length)
}

$lastFp = @{}
$saved = 0

function Snap([int]$shotIndex) {
  foreach ($h in [Win32Cap]::All()) {
    if (-not [Win32Cap]::IsWindowVisible($h)) { continue }
    if ([Win32Cap]::IsIconic($h)) {
      # A minimized window reports a 160x28 rect at (-32000,-32000) and captures blank.
      if (-not $Restore) { continue }
      [void][Win32Cap]::ShowWindow($h, 9)   # SW_RESTORE, does not steal focus
      Start-Sleep -Milliseconds 900
    }
    $pid_ = [uint32]0
    [void][Win32Cap]::GetWindowThreadProcessId($h, [ref]$pid_)
    if ($exoPids -notcontains $pid_) { continue }

    $r = New-Object Win32Cap+RECT
    if (-not [Win32Cap]::GetWindowRect($h, [ref]$r)) { continue }
    $w = $r.Right - $r.Left; $ht = $r.Bottom - $r.Top
    if ($w -lt 120 -or $ht -lt 80) { continue }   # skip tooltip/shadow helper windows

    $bmp = New-Object System.Drawing.Bitmap($w, $ht)
    $gfx = [System.Drawing.Graphics]::FromImage($bmp)
    $hdc = $gfx.GetHdc()
    $ok = [Win32Cap]::PrintWindow($h, $hdc, 2)   # 2 = PW_RENDERFULLCONTENT
    $gfx.ReleaseHdc($hdc); $gfx.Dispose()
    if (-not $ok) { $bmp.Dispose(); continue }

    $key = "$h"
    $fp = Fingerprint $bmp
    $pct = PercentChanged $lastFp[$key] $fp
    if ($pct -lt $Threshold) { $bmp.Dispose(); continue }
    $lastFp[$key] = $fp

    $title = Sanitize ([Win32Cap]::Title($h))
    $tag = if ($Label) { "$Label-" } else { "" }
    $name = "{0}{1:d3}-{2}-{3}x{4}.png" -f $tag, $shotIndex, $title, $w, $ht
    $bmp.Save((Join-Path $OutDir $name), [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Output ("  [{0,5:N1}% changed] {1}" -f $pct, $name)
    $bmp.Dispose()
    $script:saved++
  }
}

if ($Watch -gt 0) {
  Write-Output "Watching Exocharts every ${Watch}s, $Count polls (~$([Math]::Round($Watch * $Count / 60.0)) min)."
  Write-Output "Click through the app. A frame is written only when the window changes by >$Threshold%."
  for ($i = 1; $i -le $Count; $i++) {
    Snap $i
    if ($i -lt $Count) { Start-Sleep -Seconds $Watch }
  }
} else {
  Snap 1
}

Write-Output "Done. $saved image(s) in $((Resolve-Path $OutDir).Path)"
