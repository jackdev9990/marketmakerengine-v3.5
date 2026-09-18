# find Exocharts install + installer technology
"=== uninstall registry entries mentioning exo ==="
$paths = @('HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
           'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
           'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*')
Get-ItemProperty $paths -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -like '*exo*' } |
  Select-Object DisplayName, DisplayVersion, InstallLocation, UninstallString, Publisher | Format-List | Out-String

"=== start menu / desktop shortcuts ==="
$menu = Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs'
$desk = [Environment]::GetFolderPath('DesktopDirectory')
$sh = New-Object -ComObject WScript.Shell
foreach ($lnk in (Get-ChildItem $menu, $desk -Filter '*.lnk' -Recurse -ErrorAction SilentlyContinue)) {
  $s = $sh.CreateShortcut($lnk.FullName)
  if ($s.TargetPath -like '*exo*') { "$($lnk.FullName) -> $($s.TargetPath)" }
}

"=== common dirs ==="
foreach ($d in @("$env:LOCALAPPDATA\Programs", "$env:ProgramFiles", "${env:ProgramFiles(x86)}", "$env:LOCALAPPDATA")) {
  Get-ChildItem $d -Directory -ErrorAction SilentlyContinue | Where-Object Name -like '*exo*' | Select-Object -ExpandProperty FullName
}
