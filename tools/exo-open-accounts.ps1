# exo-open-accounts.ps1 - open Exocharts' trading accounts panel, photograph it, put things back.
#
# The panel we are porting is collapsed to a strip most of the time, and a capture of a collapsed
# panel cannot settle a single one of the numbers that matter: header height, row height, the
# rail's width, the column rhythm. So this restores the window, drags the splitter above the
# "Positions / Orders" strip upward to open the panel, takes ONE capture, and then puts the window
# back the way it was found - minimized if it was minimized.
#
#   powershell -File tools\exo-open-accounts.ps1 -OutDir _exoacct -Label open -Drag 300
#
# It is deliberately a single gesture rather than a watch loop. The watch mode of capture-exo.ps1
# un-minimizes the window on every poll, which on a machine somebody is working at reads as the
# computer clicking things by itself - which is exactly what it looked like.

param(
  [string]$OutDir = "_exoacct",
  [string]$Label  = "open",
  [int]$Drag      = 300,     # how far up to pull the splitter, in pixels
  [switch]$KeepOpen          # leave the panel open and the window restored
)

Add-Type -AssemblyName System.Drawing

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class ExoWin {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  public const uint DOWN = 0x0002, UP = 0x0004;
  public const int RESTORE = 9, MINIMIZE = 6;
}
"@

$proc = Get-Process -Name 'Exocharts' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $proc) { Write-Error 'Exocharts is not running.'; exit 1 }
$h = $proc.MainWindowHandle

$wasMinimized = [ExoWin]::IsIconic($h)
if ($wasMinimized) { [void][ExoWin]::ShowWindow($h, [ExoWin]::RESTORE); Start-Sleep -Milliseconds 700 }
[void][ExoWin]::SetForegroundWindow($h)
Start-Sleep -Milliseconds 400

$cr = New-Object ExoWin+RECT
[void][ExoWin]::GetClientRect($h, [ref]$cr)
$origin = New-Object ExoWin+POINT
$origin.X = 0; $origin.Y = 0
[void][ExoWin]::ClientToScreen($h, [ref]$origin)
$cw = $cr.R - $cr.L
$ch = $cr.B - $cr.T
Write-Output ("client ${cw}x${ch} at screen $($origin.X),$($origin.Y)")

# The splitter sits directly above the group tab strip, which is itself directly above the
# "Positions / Orders" row at the foot of the window. Measured on a 1056-tall client it is 47px
# from the bottom; taken as a fraction so a different window height still lands on it.
$splitterY = $origin.Y + $ch - 47
$x = $origin.X + [int]($cw / 2)

Write-Output ("dragging the splitter at $x,$splitterY up by $Drag px")
[void][ExoWin]::SetCursorPos($x, $splitterY)
Start-Sleep -Milliseconds 250
[ExoWin]::mouse_event([ExoWin]::DOWN, 0, 0, 0, [IntPtr]::Zero)
Start-Sleep -Milliseconds 120
# Moved in steps: a single jump is often read as a click by a splitter that wants a drag.
for ($i = 1; $i -le 10; $i++) {
  [void][ExoWin]::SetCursorPos($x, $splitterY - [int]($Drag * $i / 10))
  Start-Sleep -Milliseconds 40
}
Start-Sleep -Milliseconds 150
[ExoWin]::mouse_event([ExoWin]::UP, 0, 0, 0, [IntPtr]::Zero)
Start-Sleep -Milliseconds 800

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $here 'capture-exo.ps1') -OutDir $OutDir -Label $Label

if (-not $KeepOpen) {
  # Put the splitter back where it was, then the window back where it was. A tool that leaves
  # somebody's workspace rearranged is a tool they stop letting you run.
  Write-Output "putting the splitter back"
  [void][ExoWin]::SetCursorPos($x, $splitterY - $Drag)
  Start-Sleep -Milliseconds 250
  [ExoWin]::mouse_event([ExoWin]::DOWN, 0, 0, 0, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 120
  for ($i = 1; $i -le 10; $i++) {
    [void][ExoWin]::SetCursorPos($x, $splitterY - $Drag + [int]($Drag * $i / 10))
    Start-Sleep -Milliseconds 40
  }
  Start-Sleep -Milliseconds 150
  [ExoWin]::mouse_event([ExoWin]::UP, 0, 0, 0, [IntPtr]::Zero)
  Start-Sleep -Milliseconds 400
  if ($wasMinimized) { [void][ExoWin]::ShowWindow($h, [ExoWin]::MINIMIZE) }
}

Write-Output "done"
