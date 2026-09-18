# 21k helper: gracefully close (WM_CLOSE) browser windows whose title contains "Liquidity".
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class WC {
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr l);
    public delegate bool EnumWindowsProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
'@
$script:closed = 0
$cb = {
    param($h, $l)
    $sb = New-Object System.Text.StringBuilder 256
    [WC]::GetWindowText($h, $sb, 256) | Out-Null
    $t = $sb.ToString()
    if ($t -like '*Liquidity*') {
        $p = 0
        [WC]::GetWindowThreadProcessId($h, [ref]$p) | Out-Null
        $pn = (Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName
        if ($pn -in @('msedge', 'chrome')) {
            [WC]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
            Write-Host "closed: $t ($pn pid $p)"
            $script:closed++
        }
    }
    return $true
}
[WC]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
"windows closed: $script:closed"
