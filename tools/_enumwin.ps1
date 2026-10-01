Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public class WE {
    public delegate bool CB(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(CB cb, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    public struct RECT { public int L, T, R, B; }
}
'@
$target = (Get-Process 'LiquidityCharts-Setup').Id
"target pid = $target"
$cb = {
    param($h, $l)
    $pid2 = 0
    [WE]::GetWindowThreadProcessId($h, [ref]$pid2) | Out-Null
    if ($pid2 -eq $target) {
        $sb = New-Object System.Text.StringBuilder 256
        [WE]::GetWindowText($h, $sb, 256) | Out-Null
        $r = New-Object WE+RECT
        [WE]::GetWindowRect($h, [ref]$r) | Out-Null
        $vis = [WE]::IsWindowVisible($h)
        Write-Host "hwnd=$h vis=$vis rect=($($r.L),$($r.T))-($($r.R),$($r.B)) title='$($sb.ToString())'"
    }
    return $true
}
[WE]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
'done'
