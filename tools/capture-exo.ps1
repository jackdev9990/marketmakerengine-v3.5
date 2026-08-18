# capture-exo.ps1 - screenshot every visible Exocharts window without stealing focus.
#
# PrintWindow with PW_RENDERFULLCONTENT (2) renders the window into a bitmap even when it is
# occluded by VS Code. SetForegroundWindow is deliberately NOT used - VS Code re-grabs focus
# and the capture races.
#
# Single shot:  powershell -File tools\capture-exo.ps1 -OutDir ..\exo-capture -Label toolbar
# Watch mode:   powershell -File tools\capture-exo.ps1 -OutDir ..\exo-capture -Watch 3 -Count 60
#   -> snaps every 3s for 3 minutes while you click through the app; identical frames are skipped.

param(
  [string]$OutDir = "exo-capture",
  [string]$Label  = "",
  [int]$Watch     = 0,     # seconds between shots; 0 = single shot
  [int]$Count     = 1,     # number of shots in watch mode
  [bool]$Restore  = $true  # un-minimize Exocharts windows before capturing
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
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT r);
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
  if ([string]::IsNullOrWhiteSpace($s)) { return "untitled" }
  $clean = ($s -replace '[^A-Za-z0-9\-_ ]', '') -replace '\s+', '-'
  if ($clean.Length -gt 40) { $clean = $clean.Substring(0, 40) }
  if ([string]::IsNullOrWhiteSpace($clean)) { return "untitled" }
  return $clean.ToLower()
}

# hash of the last saved image per window, so a watch loop only writes frames that changed
$lastHash = @{}
$md5 = [System.Security.Cryptography.MD5]::Create()
$saved = 0

function Snap([int]$shotIndex) {
  $script:frameSaved = 0
  foreach ($h in [Win32Cap]::All()) {
    if (-not [Win32Cap]::IsWindowVisible($h)) { continue }
    # A minimized window reports a 160x28 rect at (-32000,-32000) and captures blank,
    # so restore it first. SW_RESTORE (9) does not steal focus the way SetForegroundWindow does.
    if ([Win32Cap]::IsIconic($h)) {
      if (-not $Restore) { continue }
      [void][Win32Cap]::ShowWindow($h, 9)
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

    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $bytes = $ms.ToArray()
    $hash = [BitConverter]::ToString($md5.ComputeHash($bytes))
    $key = "$h"
    if ($lastHash[$key] -eq $hash) { $ms.Dispose(); $bmp.Dispose(); continue }  # unchanged
    $lastHash[$key] = $hash

    $title = Sanitize ([Win32Cap]::Title($h))
    $tag = if ($Label) { "$Label-" } else { "" }
    $name = "{0}{1:d3}-{2}-{3}x{4}.png" -f $tag, $shotIndex, $title, $w, $ht
    [System.IO.File]::WriteAllBytes((Join-Path $OutDir $name), $bytes)
    Write-Output ("  saved {0}  ({1}x{2})" -f $name, $w, $ht)
    $ms.Dispose(); $bmp.Dispose()
    $script:saved++
    $script:frameSaved++
  }
}

if ($Watch -gt 0) {
  Write-Output "Watching Exocharts every ${Watch}s for $Count shots. Click through the app - only changed frames are written."
  for ($i = 1; $i -le $Count; $i++) {
    Snap $i
    if ($i -lt $Count) { Start-Sleep -Seconds $Watch }
  }
} else {
  Snap 1
}

Write-Output "Done. $saved image(s) in $((Resolve-Path $OutDir).Path)"

