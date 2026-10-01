$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$kit = 'C:\Users\elias\Desktop\Liquiditycharts-Brand-Kit\Liquiditycharts-Brand-Kit\02-app-icons'
$sizes = @(16, 20, 24, 32, 48, 64, 256)
$frames = @()
foreach ($s in $sizes) {
  if ($s -eq 20) { $src = Join-Path $kit 'app-icon-24-dark.png' } else { $src = Join-Path $kit ("app-icon-$s-dark.png") }
  $srcBmp = New-Object System.Drawing.Bitmap $src
  $bmp = New-Object System.Drawing.Bitmap $s, $s
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.DrawImage($srcBmp, 0, 0, $s, $s)
  $g.Dispose(); $srcBmp.Dispose()
  $rect = New-Object System.Drawing.Rectangle 0, 0, $s, $s
  $data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $px = New-Object byte[] ($s * $s * 4)
  [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $px, 0, $px.Length)
  $bmp.UnlockBits($data)
  $bmp.Dispose()
  $xor = New-Object byte[] ($s * $s * 4)
  for ($y = 0; $y -lt $s; $y++) {
    [Array]::Copy($px, ($y * $s * 4), $xor, (($s - 1 - $y) * $s * 4), ($s * 4))
  }
  $maskRow = [Math]::Ceiling($s / 8.0)
  $maskPad = [int]([Math]::Ceiling($maskRow / 4.0) * 4)
  $and = New-Object byte[] ($maskPad * $s)
  $frame = New-Object byte[] (40 + $xor.Length + $and.Length)
  [BitConverter]::GetBytes([int]40).CopyTo($frame, 0)
  [BitConverter]::GetBytes([int]$s).CopyTo($frame, 4)
  [BitConverter]::GetBytes([int]($s * 2)).CopyTo($frame, 8)
  [BitConverter]::GetBytes([uint16]1).CopyTo($frame, 12)
  [BitConverter]::GetBytes([uint16]32).CopyTo($frame, 14)
  [BitConverter]::GetBytes([int]($xor.Length + $and.Length)).CopyTo($frame, 20)
  [Array]::Copy($xor, 0, $frame, 40, $xor.Length)
  [Array]::Copy($and, 0, $frame, 40 + $xor.Length, $and.Length)
  $frames += ,@{ W = $s; DIB = $frame }
}
$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter $ms
$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]$frames.Count)
$dataOff = 6 + 16 * $frames.Count
foreach ($f in $frames) {
  $wb = if ($f.W -ge 256) { 0 } else { [byte]$f.W }
  $bw.Write([byte]$wb); $bw.Write([byte]$wb); $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([uint16]1); $bw.Write([uint16]32)
  $bw.Write([uint32]$f.DIB.Length); $bw.Write([uint32]$dataOff)
  $dataOff += $f.DIB.Length
}
foreach ($f in $frames) { $bw.Write($f.DIB) }
$bw.Flush()
[IO.File]::WriteAllBytes('C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo\deploy\win-setup\app.ico', $ms.ToArray())
$bw.Dispose(); $ms.Dispose()
'ICO REBUILT: ' + $frames.Count + ' BMP frames'