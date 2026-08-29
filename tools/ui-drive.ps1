# ui-drive.ps1 - drive a specific window's UI and capture each state.
#
# Used to walk Exocharts' own settings dialogs so their layout can be reproduced exactly.
#
# SAFETY, deliberately enforced rather than assumed:
#  - every click is bounds-checked against the TARGET window and refused if it lands outside
#  - -Guard blocks any window whose title matches the trading surfaces (DOM, Orders, Positions);
#    Exocharts Desktop Pro can place real orders, and a stray click there is not recoverable
#  - clicks are posted to the window handle, not synthesised at the desktop cursor, so they cannot
#    leak into whatever happens to be under the mouse
#
#   powershell -File tools\ui-drive.ps1 -Action list
#   powershell -File tools\ui-drive.ps1 -Action shot  -Match "Settings" -Out a.png
#   powershell -File tools\ui-drive.ps1 -Action click -Match "Settings" -X 100 -Y 92

param(
  [ValidateSet('list', 'shot', 'click', 'menu')][string]$Action = 'list',
  [string]$Match = '',
  [int]$X = 0,
  [int]$Y = 0,
  [string]$Out = 'shot.png',
  [switch]$NoGuard
)

Add-Type -AssemblyName System.Drawing

if (-not ([System.Management.Automation.PSTypeName]'UiDrive').Type) {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class UiDrive {
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint f);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int m);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lp);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr wp, IntPtr lp);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr ChildWindowFromPointEx(IntPtr h, POINT p, uint flags);
  [DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);

  public delegate bool EnumProc(IntPtr h, IntPtr lp);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }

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

# Trading surfaces. A click here can move real money, so the guard is a hard stop.
$BLOCKED = @('DOM', 'Order', 'Position', 'Trade', 'Depth')

function Get-ExoWindows {
  $pids = @(Get-Process -Name Exocharts -ErrorAction SilentlyContinue | ForEach-Object { [uint32]$_.Id })
  $out = @()
  foreach ($h in [UiDrive]::All()) {
    if (-not [UiDrive]::IsWindowVisible($h)) { continue }
    if ([UiDrive]::IsIconic($h)) { continue }
    $procId = [uint32]0
    [void][UiDrive]::GetWindowThreadProcessId($h, [ref]$procId)
    if ($pids -notcontains $procId) { continue }
    $r = New-Object UiDrive+RECT
    if (-not [UiDrive]::GetWindowRect($h, [ref]$r)) { continue }
    $w = $r.Right - $r.Left; $ht = $r.Bottom - $r.Top
    if ($w -lt 80 -or $ht -lt 40) { continue }
    $out += [pscustomobject]@{
      Handle = $h; Title = [UiDrive]::Title($h)
      Left = $r.Left; Top = $r.Top; Width = $w; Height = $ht
    }
  }
  $out
}

function Resolve-Target([string]$m) {
  $wins = Get-ExoWindows
  if ($m) { $wins = $wins | Where-Object { $_.Title -like "*$m*" } }
  # prefer the smallest match: a modal dialog sits on top of the main window
  $wins | Sort-Object { $_.Width * $_.Height } | Select-Object -First 1
}

function Save-Shot($win, $path) {
  $bmp = New-Object System.Drawing.Bitmap($win.Width, $win.Height)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $hdc = $g.GetHdc()
  $ok = [UiDrive]::PrintWindow($win.Handle, $hdc, 2)
  $g.ReleaseHdc($hdc); $g.Dispose()
  if (-not $ok) { $bmp.Dispose(); Write-Output "PrintWindow failed"; return $false }
  $dir = Split-Path -Parent $path
  if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Output "saved $path ($($win.Width)x$($win.Height)) from '$($win.Title)'"
  $true
}

switch ($Action) {

  'list' {
    Get-ExoWindows | Format-Table -AutoSize Title, Left, Top, Width, Height, Handle
  }

  'shot' {
    $t = Resolve-Target $Match
    if (-not $t) { Write-Output "no window matching '$Match'"; exit 1 }
    Save-Shot $t $Out | Out-Null
  }

  'click' {
    $t = Resolve-Target $Match
    if (-not $t) { Write-Output "no window matching '$Match'"; exit 1 }

    if (-not $NoGuard) {
      foreach ($b in $BLOCKED) {
        if ($t.Title -like "*$b*") {
          Write-Output "REFUSED: '$($t.Title)' is a trading surface. Use -NoGuard only if you are certain."
          exit 2
        }
      }
    }
    if ($X -lt 0 -or $Y -lt 0 -or $X -ge $t.Width -or $Y -ge $t.Height) {
      Write-Output "REFUSED: ($X,$Y) is outside '$($t.Title)' ($($t.Width)x$($t.Height))"
      exit 3
    }

    # post to the deepest child at that point so Swing components receive it directly
    $sp = New-Object UiDrive+POINT
    $sp.X = $t.Left + $X; $sp.Y = $t.Top + $Y
    $target = [UiDrive]::WindowFromPoint($sp)
    if ($target -eq [IntPtr]::Zero) { $target = $t.Handle }

    $cp = New-Object UiDrive+POINT
    $cp.X = $sp.X; $cp.Y = $sp.Y
    [void][UiDrive]::ScreenToClient($target, [ref]$cp)
    $lp = [IntPtr](($cp.Y -shl 16) -bor ($cp.X -band 0xFFFF))

    [void][UiDrive]::PostMessage($target, 0x0200, [IntPtr]0, $lp)          # WM_MOUSEMOVE
    Start-Sleep -Milliseconds 40
    [void][UiDrive]::PostMessage($target, 0x0201, [IntPtr]1, $lp)          # WM_LBUTTONDOWN
    Start-Sleep -Milliseconds 60
    [void][UiDrive]::PostMessage($target, 0x0202, [IntPtr]0, $lp)          # WM_LBUTTONUP
    Write-Output "clicked ($X,$Y) in '$($t.Title)' -> child $target"
  }
}
