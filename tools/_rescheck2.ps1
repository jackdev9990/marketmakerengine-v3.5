$bytes = [IO.File]::ReadAllBytes('C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo\deploy\win-setup\app.ico')
'len=' + $bytes.Length
for ($e = 0; $e -lt 7; $e++) {
  $o = 6 + $e * 16
  $w = $bytes[$o]; if ($w -eq 0) { $w = 256 }
  $size = [BitConverter]::ToUInt32($bytes, $o + 8)
  $dataOff = [BitConverter]::ToUInt32($bytes, $o + 12)
  "entry $e w=$w size=$size off=$dataOff first8=" + (($bytes[$dataOff..($dataOff+7)] | ForEach-Object { $_.ToString('X2') }) -join ' ')
}
'entry table raw (6..118): ' + (($bytes[6..117] | ForEach-Object { $_.ToString('X2') }) -join ' ')
'at 118-133: ' + (($bytes[118..133] | ForEach-Object { $_.ToString('X2') }) -join ' ')
Add-Type -AssemblyName System.Drawing
$i48 = New-Object System.Drawing.Icon ('C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo\deploy\win-setup\app.ico'), 48, 48
$b = $i48.ToBitmap()
$b.Save('C:\Users\elias\.cline\data\workspaces\chat\liquiditycharts.xyz\.lc-repo\_mrk\r21p-ico48.png', [System.Drawing.Imaging.ImageFormat]::Png)
'48px render saved: ' + $b.Width + 'x' + $b.Height
$b.Dispose(); $i48.Dispose()