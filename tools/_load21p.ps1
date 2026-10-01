$ErrorActionPreference = 'Continue'
$repo = 'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo'
# stop leftovers from earlier tests: our launcher + any browser carrying OUR profile
Get-Process LiquidityCharts -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 800
Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" |
  Where-Object { ($_.CommandLine -as [string]) -match 'browser-profile' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 800
$d = Join-Path $env:LOCALAPPDATA 'LiquidityCharts'
New-Item -ItemType Directory -Force -Path $d | Out-Null
Copy-Item (Join-Path $repo 'deploy\win-setup\LiquidityCharts-Setup.exe') (Join-Path $d 'LiquidityCharts.exe') -Force
'V1.4.3 INSTALLED AS MARKER'
Start-Process -FilePath (Join-Path $d 'LiquidityCharts.exe') | Out-Null
Start-Sleep -Milliseconds 2500
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)
$g.Dispose()
$rect = New-Object System.Drawing.Rectangle 0, ($b.Height - 60), $b.Width, 60
$crop = New-Object System.Drawing.Bitmap $b.Width, 60
$g2 = [System.Drawing.Graphics]::FromImage($crop)
$g2.DrawImage($bmp, (New-Object System.Drawing.Rectangle 0, 0, $b.Width, 60), $rect, [System.Drawing.GraphicsUnit]::Pixel)
$g2.Dispose()
$crop.Save((Join-Path $repo '_mrk\r21p-taskbar.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$crop.Dispose(); $bmp.Dispose()
'TASKBAR SHOT SAVED'
Get-Process LiquidityCharts -ErrorAction SilentlyContinue | Stop-Process -Force
'APP CLOSED'
Add-Type -AssemblyName System.Drawing
function Shot([IntPtr]$h, [string]$out) {
  $r = New-Object WC3+RECT
  [WC3]::GetWindowRect($h, [ref]$r) | Out-Null
  $w = $r.R - $r.L; $hh = $r.B - $r.T
  if ($w -le 0 -or $hh -le 0) { return $false }
  $bmp = New-Object System.Drawing.Bitmap $w, $hh
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $dc = $g.GetHdc()
  [WC3]::PrintWindow($h, $dc, 2) | Out-Null
  $g.ReleaseHdc($dc); $g.Dispose()
  $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  return $true
}
$exe = Join-Path $env:LOCALAPPDATA 'LiquidityCharts\LiquidityCharts.exe'
$p = Start-Process -FilePath $exe -PassThru
Start-Sleep -Milliseconds 1500
$h = [WC3]::Find('Liquidity Charts')
if ($h -eq [IntPtr]::Zero) { 'LOADING WINDOW NOT FOUND'; Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; exit 1 }
$ok1 = Shot $h (Join-Path $repo '_mrk\r21p-loading.png')
'LOADING SHOT: ' + $ok1
Start-Sleep -Milliseconds 9000
$h2 = [WC3]::Find('Liquidity Charts')
$ok2 = Shot $h2 (Join-Path $repo '_mrk\r21p-grown.png')
'GROWN SHOT: ' + $ok2
[WC3]::PostMessage($h2, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
Start-Sleep -Milliseconds 1500
'DONE'