Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$proc = Get-Process 'LiquidityCharts-Setup' -ErrorAction SilentlyContinue
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class WF2 {
    public delegate bool CB(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumWindows(CB cb, IntPtr l);
    [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
}
'@
$hwnd = [IntPtr]::Zero
$cb = {
    param($h, $l)
    $sb = New-Object System.Text.StringBuilder 256
    [WF2]::GetWindowText($h, $sb, 256) | Out-Null
    if ($sb.ToString() -eq 'Liquidity Charts Setup' -and [WF2]::IsWindowVisible($h)) { $script:hwnd = $h; return $false }
    return $true
}
[WF2]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
"hwnd = $hwnd"
$root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
"element count: $($all.Count)"
foreach ($e in $all) {
  $c = $e.Current
  Write-Host ("  type={0} name='{1}' id={2}" -f $c.ControlType.ProgrammaticName, $c.Name, $c.AutomationId)
}
