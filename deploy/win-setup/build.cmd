@echo off
rem LiquidityCharts installer build - the one command for a release.
rem
rem   1. Bump APP_VERSION (and the two [assembly: ...Version] lines) in Setup.cs
rem   2. run:  build.cmd
rem   3. upload LiquidityCharts-Setup.exe AND version.txt  -> /opt/liquiditycharts/site/dl/
rem      (scp -i ~/.ssh/liquiditycharts_ed25519 LiquidityCharts-Setup.exe version.txt ^
rem            root@liquiditycharts-vps:/opt/liquiditycharts/site/dl/)
rem   4. paste the printed SHA-256 into deploy/site/index.html (Download section) and upload it
rem
setlocal
cd /d "%~dp0"

set CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" set CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe

"%CSC%" /nologo /target:winexe /out:LiquidityCharts-Setup.exe /win32icon:app.ico ^
  /r:System.dll /r:System.Core.dll /r:System.Management.dll /r:Microsoft.CSharp.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /res:BricolageGrotesque-Medium.ttf,lc.bricolage.ttf /res:mark-32.png,lc.mark32.png /res:mark-256.png,lc.mark256.png /res:app.ico,lc.app.ico Setup.cs
if errorlevel 1 ( echo BUILD FAILED & exit /b 1 )

rem CODE SIGNING - the one real fix for the SmartScreen / Defender popups (owner to buy the
rem certificate; Azure Trusted Signing or an OV/EV code-signing cert). Once SIGNTOOL is set to
rem signtool.exe, uncomment: sign BEFORE the hash below or the SHA-256 will not match.
rem if defined SIGNTOOL "%SIGNTOOL%" sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 LiquidityCharts-Setup.exe

rem version.txt next to the exe: what installed launchers poll to self-update.
powershell -NoProfile -Command "$v=[regex]::Match((Get-Content Setup.cs -Raw),'APP_VERSION = .([0-9.]+).').Groups[1].Value; Set-Content -Path version.txt -Value $v -NoNewline -Encoding ASCII; Write-Host ('version.txt  : ' + $v)"

powershell -NoProfile -Command "$h=(Get-FileHash LiquidityCharts-Setup.exe -Algorithm SHA256).Hash.ToLower(); Write-Host ('sha256       : ' + $h); Write-Host ('size         : ' + (Get-Item LiquidityCharts-Setup.exe).Length + ' bytes')"
