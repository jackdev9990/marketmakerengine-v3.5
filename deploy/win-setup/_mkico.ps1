Add-Type -AssemblyName System.Drawing
$dir = 'C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo\deploy\win-setup'
$items = @(@{ f = 'icon-16.png'; w = 16 }, @{ f = 'icon-32.png'; w = 32 }, @{ f = 'icon-48.png'; w = 48 }, @{ f = 'icon-256.png'; w = 256 })
$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($ms)
$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]$items.Count)
$offset = 6 + 16 * $items.Count
$datas = @()
foreach ($it in $items) {
  $bytes = [System.IO.File]::ReadAllBytes((Join-Path $dir $it.f))
  $datas += ,$bytes
  $w = $it.w
  $bw.Write([byte]($(if ($w -ge 256) { 0 } else { $w })))
  $bw.Write([byte]($(if ($w -ge 256) { 0 } else { $w })))
  $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([uint16]1); $bw.Write([uint16]32)
  $bw.Write([uint32]$bytes.Length); $bw.Write([uint32]$offset)
  $offset += $bytes.Length
}
foreach ($b in $datas) { $bw.Write([byte[]]$b) }
$bw.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $dir 'app.ico'), $ms.ToArray())
Write-Host ('app.ico bytes: ' + (Get-Item (Join-Path $dir 'app.ico')).Length)
