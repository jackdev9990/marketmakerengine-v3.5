/* LiquidityCharts for Windows - setup WIZARD + launcher + self-updater in one small exe.
 *
 * BUILD (local dev box):
 *   deploy\win-setup\build.cmd          <- bump APP_VERSION below FIRST, then build. Prints the
 *                                          SHA-256 to paste into deploy/site/index.html and
 *                                          writes version.txt next to the exe.
 *   Upload together: LiquidityCharts-Setup.exe + version.txt -> /opt/liquiditycharts/site/dl/
 *
 * WHAT IT DOES
 *   First run ("setup"): shows a real setup wizard - Welcome, License terms (accept to continue),
 *                        Install with progress, Finish with a "Launch" checkbox. Installs to
 *                        %LOCALAPPDATA%\LiquidityCharts (per-user, no admin prompt), puts
 *                        Desktop + Start Menu shortcuts, registers an Add/Remove Programs entry.
 *   Later runs:          opens the app; before that, checks dl/version.txt on the site and
 *                        silently swaps itself if the site is newer.
 *   --version:           shows the version.
 *   --uninstall:         confirms, removes shortcuts + the install folder + the ARP entry.
 *
 * THE APP WINDOW is the site running in Edge or Chrome's app mode - a chromeless window of its
 * own, its own taskbar entry, its own icon: what a desktop app IS, minus bundling a browser.
 * APP_HOST below is the one line to change if the domain ever moves (deploy/DOMAIN-SWAP.md).
 */
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Liquidity Charts")]
[assembly: AssemblyProduct("Liquidity Charts")]
[assembly: AssemblyDescription("Footprint orderflow charts - installer and launcher")]
[assembly: AssemblyCompany("Liquidity Charts")]
[assembly: AssemblyCopyright("Copyright (C) 2026 Liquidity Charts")]
[assembly: AssemblyVersion("1.3.6.0")]
[assembly: AssemblyFileVersion("1.3.6.0")]

class Setup
{
    // THE ONE LINE to edit when the domain changes. The launcher probes this host first and
    // falls back to the plain domain's /chart.html so an un-propagated DNS move never dead-ends.
    const string APP_HOST = "app.liquiditycharts.xyz";
    const string APP_URL = "https://" + APP_HOST + "/";
    const string FALLBACK_URL = "https://liquiditycharts.xyz/chart.html";

    // Release plumbing: bump APP_VERSION, run build.cmd, upload the exe + version.txt together.
    public const string APP_VERSION = "1.3.6";
    const string SITE = "https://liquiditycharts.xyz";
    const string VERSION_URL = SITE + "/dl/version.txt";
    const string DOWNLOAD_URL = SITE + "/dl/LiquidityCharts-Setup.exe";
    const string ARP_KEY = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\LiquidityCharts";

    static string InstallDir { get { return Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LiquidityCharts"); } }
    static string InstalledExe { get { return Path.Combine(InstallDir, "LiquidityCharts.exe"); } }
    static string OldExe { get { return InstalledExe + ".old"; } }

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            // Built against the 4.0 reference assemblies, so HttpWebRequest defaults to TLS 1.0,
            // which modern servers refuse - the self-update would then silently never fire.
            try { ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072; } catch { } // = Tls12
            // The debug log must never take the app down: the installed instance and a dev run
            // can be alive at once (the owner just hit exactly that), so append, share reads,
            // and if the file is held against us, log nothing and carry on.
            TextWriter dbg = TextWriter.Null;
            try
            {
                dbg = new StreamWriter(Path.Combine(Path.GetTempPath(), "lcsetup.log"), true) { AutoFlush = true };
                dbg.WriteLine("start " + APP_VERSION);
            }
            catch { dbg = TextWriter.Null; }

            if (args.Length > 0 && args[0] == "--uninstall") return Uninstall();
            if (args.Length > 0 && args[0] == "--version")
            {
                MessageBox.Show("Liquidity Charts " + APP_VERSION,
                    "Liquidity Charts", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return 0;
            }

            Application.EnableVisualStyles();

            bool firstRun = !File.Exists(InstalledExe);
            string self = Assembly.GetExecutingAssembly().Location;
            bool runningInstalled = self.Equals(InstalledExe, StringComparison.OrdinalIgnoreCase);

            if (firstRun && !runningInstalled)
            {
                dbg.WriteLine("wizard path, self=" + self);
                dbg.Flush();
                // First run = the setup wizard. It copies files, makes shortcuts, registers the
                // ARP entry and launches the app on Finish if asked. Cancel = nothing installed.
                var wiz = new Wizard(self, m => dbg.WriteLine(m));
                dbg.WriteLine("wizard built");
                dbg.Flush();
                bool ok = wiz.Run();
                dbg.WriteLine("wizard done, installed=" + ok);
                dbg.Close();
                return ok ? 0 : 0;
            }

            if (runningInstalled) CleanOld();     // sweep a .old the previous update could not delete

            // THE APP WINDOW IS OURS NOW (owner: the browser's white caption had to go): a
            // borderless black frame with the version centred at the top, an update chip when the
            // site is newer, and minimize / close buttons drawn by the same hand as the rest of
            // the app. The site runs in its own browser window planted as a child under the strip.
            // Every step is guarded - if the embed refuses, the host opens the site the old way.
            // THE LOGIN GATE (owner: "build so the auth window like a login screen before it
            // opens the main app"): a small native window asks for the PIN - created on first
            // run, asked for on every launch. Nothing loads until it says OK; closing it quits.
            try { SetProcessDPIAware(); } catch { }
            string url = ResolveUrl();
            var gate = new AuthGate(runningInstalled, m => dbg.WriteLine(m));
            if (gate.ShowDialog() != DialogResult.OK) { dbg.Close(); return 0; }
            Application.Run(new AppHost(url, runningInstalled, m => dbg.WriteLine(m)));
            dbg.Close();
            return 0;
        }
        catch (Exception ex)
        {
            try { File.AppendAllText(Path.Combine(Path.GetTempPath(), "lcsetup.log"),
                "EXCEPTION: " + ex + "\n"); } catch { }
            MessageBox.Show(ex.Message, "Liquidity Charts",
                MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    // ---- the setup wizard ----------------------------------------------------
    // Deliberately NATIVE: system colors, standard buttons, radio accept/decline, an install
    // log. This is what MSI/Inno produce, and what "real software" looks like on Windows - the
    // less custom it looks, the more it reads as built by an engineer instead of generated.

    class Wizard
    {
        readonly string self;
        readonly Action<string> log;
        Form f; Button back, next, cancel;
        Panel pWelcome, pLicense, pReady, pProgress, pFinish;
        RadioButton accept, decline;
        CheckBox launch;
        ProgressBar prog;
        TextBox installLog;
        int step; bool installed;

        public Wizard(string self, Action<string> log) { this.self = self; this.log = log; }

        public bool Run()
        {
            log("Build begin");
            Build();
            log("ShowDialog begin");
            f.ShowDialog();
            log("dialog closed, installed=" + installed);
            return installed;
        }

        static Label L(string text, int x, int y, int w, int h, bool bold)
        {
            return new Label { Text = text, Left = x, Top = y, Width = w, Height = h, AutoSize = false,
                Font = new Font("Segoe UI", 9F, bold ? FontStyle.Bold : FontStyle.Regular) };
        }

        void Build()
        {
            f = new Form { Text = "Setup - Liquidity Charts",
                FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, MinimizeBox = false,
                StartPosition = FormStartPosition.CenterScreen, ClientSize = new Size(512, 380),
                ShowInTaskbar = false, Font = new Font("Segoe UI", 9F) };
            try { f.Icon = Icon.ExtractAssociatedIcon(self); } catch { }

            var foot = new Panel { Dock = DockStyle.Bottom, Height = 44 };
            cancel = new Button { Text = "Cancel", Left = 12, Top = 8, Width = 75, Height = 26 };
            back = new Button { Text = "< Back", Top = 8, Width = 75, Height = 26, Enabled = false };
            next = new Button { Text = "Next >", Top = 8, Width = 75, Height = 26 };
            EventHandler place = (s, e) =>
            {
                next.Left = foot.ClientSize.Width - 87;
                back.Left = foot.ClientSize.Width - 168;
            };
            foot.Resize += place;
            back.Click += (s, e) => Go(step - 1);
            next.Click += (s, e) => Next();
            cancel.Click += (s, e) => { if (prog == null || !prog.Visible) f.Close(); };
            foot.Controls.Add(cancel); foot.Controls.Add(back); foot.Controls.Add(next);

            var content = new Panel { Dock = DockStyle.Fill };
            pWelcome = Welcome(); pLicense = License(); pReady = Ready();
            pProgress = Progress(); pFinish = FinishPage();
            content.Controls.Add(pWelcome); content.Controls.Add(pLicense);
            content.Controls.Add(pReady); content.Controls.Add(pProgress);
            content.Controls.Add(pFinish);

            f.Controls.Add(content); f.Controls.Add(foot);
            f.Shown += (s, e) => { place(null, null); Go(0); };
        }

        Panel Welcome()
        {
            var p = new Panel { Dock = DockStyle.Fill, Visible = false, Padding = new Padding(14, 12, 14, 8) };
            p.Controls.Add(L("Welcome to the Liquidity Charts " + APP_VERSION + " Setup Wizard",
                0, 4, 480, 22, true));
            p.Controls.Add(L("This wizard will install Liquidity Charts on your computer.\n\n" +
                "It is recommended that you close all other applications before continuing.\n\n" +
                "The installer puts a shortcut on your desktop and in your Start menu, and writes " +
                "nothing outside your user folder.\n\nClick Next to continue.",
                0, 34, 480, 220, false));
            return p;
        }

        Panel License()
        {
            var p = new Panel { Dock = DockStyle.Fill, Visible = false, Padding = new Padding(14, 12, 14, 8) };
            p.Controls.Add(L("License Agreement", 0, 4, 480, 22, true));
            p.Controls.Add(L("Please read the following terms. You must accept them before " +
                "installing Liquidity Charts.", 0, 30, 484, 34, false));
            var nl = "\r\n";
            var box = new TextBox { Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical,
                Left = 0, Top = 66, Width = 484, Height = 178, TabStop = false,
                Text = "LIQUIDITY CHARTS - TERMS OF USE" + nl + nl +
                    "Copyright (C) 2026 Liquidity Charts. All rights reserved." + nl + nl +
                    "1.  This software is provided free of charge while in development, \"as is\", " +
                    "without warranty of any kind. Use it at your own risk." + nl + nl +
                    "2.  Charts and data are for information only and are NOT trading advice. " +
                    "Trading involves substantial risk of loss." + nl + nl +
                    "3.  Not affiliated with, endorsed by, or sponsored by Bybit, Bitget, Binance, " +
                    "Hyperliquid or any other venue." + nl + nl +
                    "4.  You may install and use the software freely on your own machines. You may " +
                    "not sell it or present it as your own." + nl + nl +
                    "5.  Installing places files only in your user folder and Registry entries only " +
                    "under HKEY_CURRENT_USER. The uninstaller removes all of them." };
            box.GotFocus += (s, e) => { box.SelectionStart = 0; box.SelectionLength = 0; };
            accept = new RadioButton { Text = "I &accept the terms in the License Agreement",
                Left = 0, Top = 250, Width = 484, Height = 22 };
            decline = new RadioButton { Text = "I &do not accept the terms in the License Agreement",
                Left = 0, Top = 274, Width = 484, Height = 22, Checked = true };
            accept.CheckedChanged += (s, e) => { if (step == 1) next.Enabled = accept.Checked; };
            p.Controls.Add(box); p.Controls.Add(accept); p.Controls.Add(decline);
            return p;
        }

        Panel Ready()
        {
            var p = new Panel { Dock = DockStyle.Fill, Visible = false, Padding = new Padding(14, 12, 14, 8) };
            p.Controls.Add(L("Choose Install Location", 0, 4, 480, 22, true));
            p.Controls.Add(L("Setup will install Liquidity Charts into the following folder. " +
                "Files stay inside your user folder, so no admin rights are needed.", 0, 30, 484, 34, false));
            var dir = new TextBox { Text = InstallDir, ReadOnly = true, Left = 0, Top = 66,
                Width = 484, Height = 23 };
            p.Controls.Add(dir);
            p.Controls.Add(L("Space required: 0.1 MB          Space available: plenty", 0, 98, 484, 20, false));
            p.Controls.Add(L("Click Install to start the installation. Click Back to change any " +
                "settings, or Cancel to exit the wizard.", 0, 130, 484, 40, false));
            return p;
        }

        Panel FinishPage()
        {
            var p = new Panel { Dock = DockStyle.Fill, Visible = false, Padding = new Padding(14, 12, 14, 8) };
            p.Controls.Add(L("Completing the Liquidity Charts Setup Wizard", 0, 4, 480, 22, true));
            p.Controls.Add(L("Setup has finished installing Liquidity Charts on your computer. " +
                "Shortcuts are on the desktop and in the Start menu; uninstall any time from " +
                "Settings > Apps.", 0, 34, 484, 52, false));
            launch = new CheckBox { Text = "Launch Liquidity Charts", Left = 0, Top = 96,
                Width = 484, Height = 22, Checked = true };
            p.Controls.Add(launch);
            p.Controls.Add(L("Click Finish to exit Setup.", 0, 130, 484, 20, false));
            return p;
        }

        Panel Progress()
        {
            var p = new Panel { Dock = DockStyle.Fill, Visible = false, Padding = new Padding(14, 12, 14, 8) };
            p.Controls.Add(L("Installing Liquidity Charts", 0, 4, 480, 22, true));
            p.Controls.Add(L("Please wait while the Setup Wizard installs Liquidity Charts.",
                0, 30, 484, 20, false));
            prog = new ProgressBar { Left = 0, Top = 58, Width = 484, Height = 20 };
            installLog = new TextBox { Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical,
                Left = 0, Top = 88, Width = 484, Height = 180, TabStop = false,
                Font = new Font("Consolas", 9F), BackColor = SystemColors.Window };
            p.Controls.Add(prog); p.Controls.Add(installLog);
            return p;
        }

        void Go(int n)
        {
            step = n;
            pWelcome.Visible = n == 0; pLicense.Visible = n == 1;
            pReady.Visible = n == 2; pProgress.Visible = n == 3; pFinish.Visible = n == 4;
            back.Enabled = n >= 1 && n <= 2;
            if (n == 0) { next.Text = "Next >"; next.Enabled = true; }
            if (n == 1) { next.Text = "Next >"; next.Enabled = accept != null && accept.Checked; }
            if (n == 2) { next.Text = "Install"; next.Enabled = true; }
            if (n == 3) { next.Text = "Next >"; next.Enabled = false; back.Enabled = false; }
            if (n == 4) { next.Text = "Finish"; next.Enabled = true; back.Enabled = false; cancel.Visible = false; }
        }

        void Next()
        {
            if (step == 2) { DoInstall(); return; }
            if (step == 4)
            {
                if (launch != null && launch.Checked) Process.Start(InstalledExe);
                f.Close();
                return;
            }
            Go(step + 1);
        }

        void DoInstall()
        {
            next.Enabled = back.Enabled = cancel.Enabled = false;
            Go(3);
            try
            {
                Step(10, "Extract: LiquidityCharts.exe ...");
                Directory.CreateDirectory(InstallDir);
                File.Copy(self, InstalledExe, true);
                Step(25, null);
                Step(35, "Shortcut: Desktop\\LiquidityCharts.lnk");
                Shortcut(Path.Combine(Desktop(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                Step(45, "Shortcut: Start Menu\\Programs\\LiquidityCharts.lnk");
                Shortcut(Path.Combine(Menu(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                Step(55, "Shortcut: Start Menu\\Programs\\Uninstall LiquidityCharts.lnk");
                Shortcut(Path.Combine(Menu(), "Uninstall LiquidityCharts.lnk"), InstalledExe, InstallDir, true);
                Step(70, "Registry: Add/Remove Programs entry");
                RegisterArp();
                Step(100, "Done.");
                installed = true;
                Go(4);
            }
            catch (Exception ex)
            {
                LogLine("ERROR: " + ex.Message);
                MessageBox.Show("Installation failed: " + ex.Message, "Setup - Liquidity Charts",
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
                f.Close();
            }
        }

        void Step(int pct, string line)
        {
            if (line != null) LogLine(line);
            prog.Value = pct;
            Application.DoEvents();
            Thread.Sleep(280);
        }

        void LogLine(string s)
        {
            installLog.AppendText(s + "\r\n");
            Application.DoEvents();
        }
    }

    // ---- launch + self-update ------------------------------------------------

    // The subdomain is probed first and the plain domain's /chart.html is the fallback, so an
    // un-propagated DNS move never dead-ends.
    static string ResolveUrl()
    {
        try { Dns.GetHostEntry(APP_HOST); return APP_URL; }
        catch { return FALLBACK_URL; }
    }

    // The site's version.txt as text, or null when anything is wrong (offline, timeout, 404,
    // garbage). Parsing to a Version is the caller's business.
    static string SiteVersion()
    {
        try
        {
            string remote = HttpGet(VERSION_URL, 1200).Trim();
            Version r;
            return Version.TryParse(remote, out r) ? remote : null;
        }
        catch { return null; }
    }

    // Download the new exe, then rename-swap: Windows forbids overwriting a RUNNING exe but
    // allows renaming it, and this process exits as soon as the swap is done. Whatever fails,
    // the user still has a working install - errors are swallowed by design.
    static void SwapInNewVersion()
    {
        string tmp = Path.Combine(Path.GetTempPath(), "LiquidityCharts-update.exe");
        try
        {
            DownloadTo(DOWNLOAD_URL, tmp, 15000);
            using (var fs = File.OpenRead(tmp))     // a 404 page or a truncated download must not win
                if (fs.ReadByte() != 'M' || fs.ReadByte() != 'Z') return;

            try { if (File.Exists(OldExe)) File.Delete(OldExe); } catch { }
            File.Move(InstalledExe, OldExe);        // throws if a second launcher is mid-run: abort
            File.Copy(tmp, InstalledExe, true);
        }
        catch { try { if (!File.Exists(InstalledExe) && File.Exists(OldExe)) File.Move(OldExe, InstalledExe); } catch { } }
        finally { try { File.Delete(tmp); } catch { } }
    }

    static void CleanOld()
    {
        try { if (File.Exists(OldExe)) File.Delete(OldExe); } catch { }
    }

    static string HttpGet(string url, int timeoutMs)
    {
        var req = (HttpWebRequest)WebRequest.Create(url);
        req.Timeout = timeoutMs; req.ReadWriteTimeout = timeoutMs;
        req.UserAgent = "LiquidityCharts/" + APP_VERSION;
        using (var res = req.GetResponse())
        using (var sr = new StreamReader(res.GetResponseStream()))
            return sr.ReadToEnd();
    }

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    static void DownloadTo(string url, string path, int timeoutMs)
    {
        var req = (HttpWebRequest)WebRequest.Create(url);
        req.Timeout = timeoutMs; req.ReadWriteTimeout = timeoutMs;
        req.UserAgent = "LiquidityCharts/" + APP_VERSION;
        using (var res = req.GetResponse())
        using (var src = res.GetResponseStream())
        using (var dst = File.Create(path))
            src.CopyTo(dst);
    }

    // Add/Remove Programs entry (Settings > Apps): the way installed software announces
    // itself - version, publisher, icon, and an uninstall command that is not a hidden script.
    static void RegisterArp()
    {
        using (var k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(ARP_KEY))
        {
            k.SetValue("DisplayName", "Liquidity Charts");
            k.SetValue("DisplayVersion", APP_VERSION);
            k.SetValue("DisplayIcon", InstalledExe);
            k.SetValue("UninstallString", "\"" + InstalledExe + "\" --uninstall");
            k.SetValue("InstallLocation", InstallDir);
            k.SetValue("Publisher", "Liquidity Charts");
            k.SetValue("URLInfoAbout", SITE);
            k.SetValue("NoModify", 1, Microsoft.Win32.RegistryValueKind.DWord);
            k.SetValue("NoRepair", 1, Microsoft.Win32.RegistryValueKind.DWord);
            try { k.SetValue("EstimatedSize", (int)(new FileInfo(InstalledExe).Length / 1024),
                Microsoft.Win32.RegistryValueKind.DWord); } catch { }
        }
    }

    static void UnregisterArp()
    {
        try { Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(ARP_KEY, false); } catch { }
    }

    static string Desktop()
    {
        return Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
    }

    static string Menu()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs");
    }

    // .lnk files without an interop reference: WScript.Shell through late-bound IDispatch.
    static void Shortcut(string path, string target, string workdir, bool uninstallArg)
    {
        Type shellType = Type.GetTypeFromProgID("WScript.Shell");
        object shell = Activator.CreateInstance(shellType);
        dynamic lnk = shellType.InvokeMember("CreateShortcut",
            BindingFlags.InvokeMethod, null, shell, new object[] { path });
        lnk.TargetPath = target;
        lnk.WorkingDirectory = workdir;
        lnk.Description = uninstallArg ? "Uninstall Liquidity Charts" : "Liquidity Charts - orderflow footprint charts";
        lnk.Arguments = uninstallArg ? "--uninstall" : "";
        lnk.Save();
    }

    static int Uninstall()
    {
        var r = MessageBox.Show(
            "Remove Liquidity Charts and its shortcuts?", "Uninstall Liquidity Charts",
            MessageBoxButtons.YesNo, MessageBoxIcon.Question);
        if (r != DialogResult.Yes) return 0;

        foreach (string p in new[] { Path.Combine(Desktop(), "LiquidityCharts.lnk"),
                                     Path.Combine(Menu(), "LiquidityCharts.lnk"),
                                     Path.Combine(Menu(), "Uninstall LiquidityCharts.lnk") })
            if (File.Exists(p)) File.Delete(p);

        UnregisterArp();

        // The uninstaller IS the installed exe, so a detached cmd deletes the folder a beat
        // after this process exits.
        Process.Start(new ProcessStartInfo("cmd.exe",
            "/c ping -n 2 127.0.0.1 > nul & rmdir /s /q \"" + InstallDir + "\"")
            { CreateNoWindow = true, UseShellExecute = false });
        return 0;
    }

    // ---- the app window: a frame of our own ----------------------------------
    //
    // The site in browser app mode read as software, but the frame around it was the browser's -
    // white, with a caption nobody chose. The frame is OURS now: a borderless black window whose
    // top strip carries the version centred, an update chip when the site is newer, and
    // minimize / close buttons drawn by the same hand as the rest of the app. The site's own
    // browser window - launched with a profile of its own, so its process and its window are
    // findable - is stripped of its caption and planted as a child under the strip. Drag, snap,
    // maximize and double-click on the strip behave like a real caption because the strip IS one
    // (a HTCAPTION hit). Anything refusing at any step falls back to opening the site in the
    // browser the old way: the app always comes up, frame or no frame.

    /* THE LOGIN GATE - owner: "build so the auth window like a login screen before it opens the
       main app". A small native window asks for the PIN: created on first run (typed twice),
       asked on every launch after; nothing loads until it says OK. The PIN lives only as a
       salted SHA-256 hash next to the app - it is a gate, not a vault, so "forgot PIN" resets
       it locally. Native controls on the app's black, per DESIGN LAW: nothing hand-drawn. */
    class AuthGate : Form
    {
        const string SALT = "liquiditycharts.pin.v1:";
        const int WM_NCLBUTTONDOWN = 0xA1, HTCAPTION = 2;
        readonly Action<string> log;
        readonly string authFile;
        bool creating;
        TextBox box, box2;
        Label prompt, err;
        Button go;
        LinkLabel forgot;

        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hWnd, int attr, ref int val, int size);
        [DllImport("user32.dll")] static extern bool ReleaseCapture();
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wp, IntPtr lp);

        public AuthGate(bool installed, Action<string> log)
        {
            this.log = log;
            string dir = installed
                ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LiquidityCharts")
                : Path.GetTempPath();
            authFile = Path.Combine(dir, "auth.dat");
            creating = !File.Exists(authFile);

            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(19, 23, 34);
            ClientSize = new Size(380, 300);
            Text = "Liquidity Charts";
            ShowInTaskbar = true;

            prompt = new Label
            {
                Text = creating ? "Create a PIN" : "Enter your PIN",
                ForeColor = Color.FromArgb(228, 233, 240),
                Font = new Font("Segoe UI Semibold", 11f),
                Left = 0, Top = 126, Width = 380, Height = 22, TextAlign = ContentAlignment.MiddleCenter,
                BackColor = Color.Transparent,
            };
            box = new TextBox { Left = 70, Top = 158, Width = 240, UseSystemPasswordChar = true };
            box2 = new TextBox { Left = 70, Top = 192, Width = 240, UseSystemPasswordChar = true, Visible = creating };
            go = new Button
            {
                Text = creating ? "Create PIN" : "Unlock",
                Left = 70, Top = creating ? 228 : 194, Width = 240, Height = 30,
                UseVisualStyleBackColor = true,
            };
            go.Click += (s, e) => Submit();
            err = new Label
            {
                ForeColor = Color.FromArgb(239, 83, 80), Font = new Font("Segoe UI", 9f),
                Left = 0, Top = creating ? 262 : 228, Width = 380, Height = 18,
                TextAlign = ContentAlignment.MiddleCenter, BackColor = Color.Transparent,
            };
            forgot = new LinkLabel
            {
                Text = "Forgot PIN? Reset it",
                Left = 0, Top = 272, Width = 380, Height = 18, TextAlign = ContentAlignment.MiddleCenter,
                LinkColor = Color.FromArgb(148, 163, 184), BackColor = Color.Transparent,
                Visible = !creating,
            };
            forgot.LinkClicked += (s, e) =>
            {
                try { File.Delete(authFile); } catch { }
                creating = true;
                prompt.Text = "Create a PIN";
                box2.Visible = true;
                go.Top = 228; go.Text = "Create PIN";
                err.Top = 262;
                forgot.Visible = false;
                err.Text = "";
                log("auth: pin reset");
            };
            Controls.AddRange(new Control[] { prompt, box, box2, go, err, forgot });
            AcceptButton = go;
        }

        void Submit()
        {
            if (creating)
            {
                if (box.Text.Length < 4) { err.Text = "At least 4 characters."; return; }
                if (box.Text != box2.Text) { err.Text = "PINs don't match."; return; }
                try { File.WriteAllText(authFile, "pin.v1:" + Hash(box.Text)); }
                catch (Exception ex) { err.Text = "Could not save: " + ex.Message; return; }
                log("auth: pin created");
            }
            else
            {
                string want = "";
                try { want = File.ReadAllText(authFile); } catch { }
                if (want != "pin.v1:" + Hash(box.Text)) { err.Text = "Wrong PIN."; box.Clear(); return; }
                log("auth: unlocked");
            }
            DialogResult = DialogResult.OK;
            Close();
        }

        static string Hash(string pin)
        {
            using (var sha = System.Security.Cryptography.SHA256.Create())
            {
                var b = sha.ComputeHash(Encoding.UTF8.GetBytes(SALT + pin));
                var sb = new StringBuilder(b.Length * 2);
                foreach (var by in b) sb.Append(by.ToString("x2"));
                return sb.ToString();
            }
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            try { int round = 2; DwmSetWindowAttribute(Handle, 33, ref round, 4); } catch { }
            box.Focus();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            var g = e.Graphics;
            float cx = ClientSize.Width / 2f;
            AppHost.DrawLogo(g, cx - 39f, 66f, 3f);
            using (var f = new Font("Segoe UI Semibold", 14f))
            {
                var sz = TextRenderer.MeasureText("liquiditycharts", f);
                TextRenderer.DrawText(g, "liquiditycharts", f,
                    new Point((int)(cx - sz.Width / 2f), 92), Color.FromArgb(228, 233, 240));
            }
        }

        /* the whole window drags by its face, like a caption */
        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button == MouseButtons.Left)
            {
                ReleaseCapture();
                SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
            }
        }
    }

    class AppHost : Form
    {
        int BAR_H = 32;            // native caption height, scaled to the display DPI on Load
        float BTN_W = 46f;         // native caption-button width, DPI-scaled on Load
        float dpiS = 1f;           // DPI scale (96dpi = 1)
        const int GWL_STYLE = -16;
        const int WS_CHILD = 0x40000000, WS_VISIBLE = 0x10000000;
        const int WS_CAPTION = 0x00C00000, WS_THICKFRAME = 0x00040000, WS_SYSMENU = 0x00080000;
        const int WS_MINIMIZEBOX = 0x00020000, WS_MAXIMIZEBOX = 0x00010000;
        const int WS_POPUP = unchecked((int)0x80000000);
        const int SWP_NOZORDER = 0x0004, SWP_SHOWWINDOW = 0x0040, SWP_FRAMECHANGED = 0x0020;
        const int WM_NCLBUTTONDOWN = 0xA1, HTCAPTION = 2;
        const int WM_CLOSE = 0x0010;

        static readonly Color BAR_BG = Color.FromArgb(19, 23, 34);
        static readonly Color BAR_LINE = Color.FromArgb(42, 46, 57);
        static readonly Color INK = Color.FromArgb(228, 233, 240);
        static readonly Color CAPTION_HOVER = Color.FromArgb(31, 255, 255, 255); // native light fill on dark
        static readonly Color CLOSE_HOVER = Color.FromArgb(196, 43, 28);         // native Win11 close hover
        static readonly Color TEAL = Color.FromArgb(38, 166, 154);

        delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
        [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr child, IntPtr parent);
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hWnd, int nIndex);
        [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
        [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hWnd, IntPtr after,
            int x, int y, int cx, int cy, uint flags);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("user32.dll")] static extern bool ReleaseCapture();
        [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wp, IntPtr lp);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr hWnd, int msg, IntPtr wp, IntPtr lp);
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hWnd, int attr, ref int val, int size);

        readonly Action<string> log;
        readonly string url;
        readonly bool installed;
        Process browser;
        IntPtr child = IntPtr.Zero;
        string updateVer;          // site's version once it is newer than ours, else null
        bool updateApplied;        // the new exe is swapped in; the chip now asks for a restart
        RectangleF rMin, rMax, rClose, rChip;   // hot regions on the strip, recomputed on paint
        bool overMin, overMax, overClose, overChip;
        System.Windows.Forms.Timer splashTimer;         // animates the splash dots until the browser is embedded
        int splashTicks;

        public AppHost(string url, bool installed, Action<string> log)
        {
            this.url = url; this.installed = installed; this.log = log;
            var work = Screen.PrimaryScreen.WorkingArea;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            Bounds = new Rectangle(work.X + (work.Width - 1600) / 2, work.Y + (work.Height - 900) / 2, 1600, 900);
            BackColor = BAR_BG;
            Text = "Liquidity Charts";
            DoubleBuffered = true;
            // The splash: while the browser boots (seconds), the window shows a proper loading
            // screen instead of an empty black box - a native app starts with one (owner: theirs
            // "has a loading screen first and then opens the software"). Dots tick until Adopt.
            splashTimer = new System.Windows.Forms.Timer { Interval = 400 };
            splashTimer.Tick += (s, e) =>
            {
                if (child == IntPtr.Zero) { splashTicks++; Invalidate(); }
                else splashTimer.Stop();
            };
            splashTimer.Start();
            Load += (s, e) =>
            {
                // native metrics: everything on the strip scales with the display DPI, exactly
                // like a real caption; Win11 gets its rounded window corners back
                try { using (var g = CreateGraphics()) dpiS = g.DpiX / 96f; } catch { }
                BAR_H = (int)Math.Round(32 * dpiS);
                BTN_W = 46f * dpiS;
                try { int round = 2; DwmSetWindowAttribute(Handle, 33, ref round, 4); } catch { }
                BeginLaunch(); CheckForUpdate();
            };
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            var poll = new System.Windows.Forms.Timer { Interval = 30 * 60 * 1000 };
            poll.Tick += (s, ev) => CheckForUpdate();
            poll.Start();
        }

        // ---- the strip -------------------------------------------------------

        RectangleF UpdateChipRect(Graphics g)
        {
            if (updateVer == null) return RectangleF.Empty;
            using (var f = new Font("Segoe UI", 9f))
            {
                string t = updateApplied ? "restart to update" : "update v" + updateVer;
                var sz = TextRenderer.MeasureText(t, f);
                return new RectangleF(ClientSize.Width - 3 * BTN_W - sz.Width - 18, (BAR_H - sz.Height) / 2f, sz.Width, sz.Height);
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            var g = e.Graphics;
            g.Clear(BAR_BG);
            using (var pen = new Pen(BAR_LINE))
                g.DrawLine(pen, 0, BAR_H - 1, ClientSize.Width, BAR_H - 1);

            // the mark (three candles) + the name and the version, dead centre, where a title
            // belongs. TextRenderer, not DrawString - GDI text is what native captions use.
            string title = "liquiditycharts  v" + APP_VERSION;
            /* NATIVE TYPE (owner, next to Exocharts: ours "is not as bold or big" as theirs should
               be - he wants quieter). The system title is Segoe UI 9pt REGULAR on the caption
               height; ours was Semibold 9.75 on a 38px bar and read as a banner. The mark scales
               down with it so the row keeps one optical size. */
            Font titleFont = BrandFont(); bool ownedTf = titleFont == null;
            if (ownedTf) titleFont = new Font("Segoe UI", 9f);
            {
                var sz = TextRenderer.MeasureText(title, titleFont);
                float logoW = 18 * dpiS, gap = 8 * dpiS;
                float x0 = (ClientSize.Width - (logoW + gap + sz.Width)) / 2f;
                DrawLogo(g, x0, BAR_H / 2f, 0.85f * dpiS);
                TextRenderer.DrawText(g, title, titleFont, new Point((int)(x0 + logoW + gap), (int)((BAR_H - sz.Height) / 2f)), INK);
            }
            if (ownedTf) titleFont.Dispose();

            // the splash (only until the browser is adopted - the child then covers this area)
            if (child == IntPtr.Zero)
            {
                float cx = ClientSize.Width / 2f, cy = BAR_H + (ClientSize.Height - BAR_H) / 2f;
                DrawLogo(g, cx - 52f, cy - 60f, 4f);
                using (var f = new Font("Segoe UI Semibold", 20f))
                {
                    var sz = TextRenderer.MeasureText("liquiditycharts", f);
                    TextRenderer.DrawText(g, "liquiditycharts", f, new Point((int)(cx - sz.Width / 2f), (int)(cy - 24f)), INK);
                }
                using (var f = new Font("Segoe UI", 9.5f))
                {
                    string sub = "starting up" + new string('.', 1 + splashTicks % 3);
                    var sz = TextRenderer.MeasureText(sub, f);
                    TextRenderer.DrawText(g, sub, f, new Point((int)(cx - sz.Width / 2f), (int)(cy + 16f)), Color.FromArgb(148, 163, 184));
                    string v = "v" + APP_VERSION;
                    sz = TextRenderer.MeasureText(v, f);
                    TextRenderer.DrawText(g, v, f, new Point((int)(cx - sz.Width / 2f), (int)(cy + 40f)), Color.FromArgb(148, 163, 184));
                }
            }

            rMin = new RectangleF(ClientSize.Width - 3 * BTN_W, 0, BTN_W, BAR_H);
            rMax = new RectangleF(ClientSize.Width - 2 * BTN_W, 0, BTN_W, BAR_H);
            rClose = new RectangleF(ClientSize.Width - BTN_W, 0, BTN_W, BAR_H);
            rChip = UpdateChipRect(g);

            // THE UPDATE NUDGE - owner: "just small grey clean native windows text typography,
            // update v1.4.14 - just say update or in yellow orange ish, same place". No button
            // chrome any more: quiet amber text in plain Segoe UI, the way Windows itself
            // announces an update, where the old teal chip sat. Brightens on hover.
            if (!rChip.IsEmpty)
            {
                using (var f = new Font("Segoe UI", 9f))
                {
                    string t = updateApplied ? "restart to update" : "update v" + updateVer;
                    TextRenderer.DrawText(g, t, f, new Point((int)rChip.X, (int)rChip.Y),
                        overChip ? Color.FromArgb(255, 205, 66) : Color.FromArgb(255, 185, 0));
                }
            }

            // THE CAPTION BUTTONS, drawn the way Windows itself draws them - Segoe MDL2 Assets
            // glyphs (the same font every native caption uses), the native light hover fill, the
            // native red close hover with a white glyph. DESIGN RULE: system controls are never
            // hand-drawn stand-ins.
            if (overMin) using (var b = new SolidBrush(CAPTION_HOVER)) g.FillRectangle(b, rMin);
            if (overMax) using (var b = new SolidBrush(CAPTION_HOVER)) g.FillRectangle(b, rMax);
            if (overClose) using (var b = new SolidBrush(CLOSE_HOVER)) g.FillRectangle(b, rClose);
            /* NATIVE GLYPH SIZE: the system draws the caption glyphs in a 10px box (7.5pt - GDI
               fonts are in POINTS and scale with the DPI-aware process). At 10pt they rendered
               ~13px and read oversized next to every other app on the desk. */
            using (var f = new Font("Segoe MDL2 Assets", 7.5f))
            {
                var tf = TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine;
                TextRenderer.DrawText(g, "\uE921", f, Rectangle.Round(rMin), INK, tf);
                TextRenderer.DrawText(g, WindowState == FormWindowState.Maximized ? "\uE923" : "\uE922", f,
                    Rectangle.Round(rMax), INK, tf);
                TextRenderer.DrawText(g, "\uE8BB", f, Rectangle.Round(rClose), overClose ? Color.White : INK, tf);
            }
        }

        /* THE BRAND MARK, verbatim from the kit's mark-for-dark-ui.svg (the owner's Brand-Kit:
           immutable - never restyle, never recolour). Three stadium candles #00C752/#FF6C52,
           wick column + fat body each, white volume pills ascending inside. Geometry is the
           SVG's own, scaled: k maps one svg unit to pixels, s=1f draws the mark ~24px tall
           (the strip uses 0.85f*dpiS, the splash 4f). */
        internal static void DrawLogo(Graphics g, float x, float mid, float s)
        {
            float k = 0.0913f * s;                 // 241 svg units of mark height -> ~22*s px
            float oy = mid - 119.5f * k;           // vertical centre of the mark's y -1..240
            Color green = Color.FromArgb(0, 199, 82), coral = Color.FromArgb(255, 108, 82);

            Stadium(g, x, oy, k, 27f, 44f, 45f, 191f, 9f, green);    // candle 1 wick
            Stadium(g, x, oy, k, 8f, 100f, 64f, 172f, 28f, green);   // candle 1 body
            Stadium(g, x, oy, k, 101f, 8f, 119f, 231f, 9f, coral);   // candle 2 wick
            Stadium(g, x, oy, k, 82f, 72f, 138f, 172f, 28f, coral);  // candle 2 body
            Stadium(g, x, oy, k, 175f, 88f, 193f, 211f, 9f, green);  // candle 3 wick
            Stadium(g, x, oy, k, 156f, 112f, 212f, 172f, 28f, green);// candle 3 body

            Pill(g, x, oy, k, 21.91f, 50.09f, 108.10f, 120.23f, 6.07f, .30f);  // candle 1 volume
            Pill(g, x, oy, k, 19.36f, 52.64f, 122.43f, 134.57f, 6.07f, .34f);
            Pill(g, x, oy, k, 16.30f, 55.70f, 136.77f, 148.90f, 6.07f, .38f);
            Pill(g, x, oy, k, 14.00f, 58.00f, 151.10f, 163.23f, 6.07f, .42f);
            Pill(g, x, oy, k, 18.59f, 53.41f, 165.43f, 177.57f, 6.07f, .35f);
            Pill(g, x, oy, k, 21.66f, 50.34f, 179.77f, 191.90f, 6.07f, .30f);
            Pill(g, x, oy, k, 96.93f, 123.07f, 80.10f, 94.19f, 7.04f, .28f);   // candle 2 volume
            Pill(g, x, oy, k, 94.89f, 125.11f, 96.39f, 110.47f, 7.04f, .31f);
            Pill(g, x, oy, k, 91.57f, 128.43f, 112.67f, 126.76f, 7.04f, .36f);
            Pill(g, x, oy, k, 88.00f, 132.00f, 128.96f, 143.04f, 7.04f, .42f);
            Pill(g, x, oy, k, 89.79f, 130.21f, 145.24f, 159.33f, 7.04f, .39f);
            Pill(g, x, oy, k, 94.12f, 125.88f, 161.53f, 175.61f, 7.04f, .32f);
            Pill(g, x, oy, k, 96.68f, 123.32f, 177.81f, 191.90f, 7.04f, .28f);
            Pill(g, x, oy, k, 169.40f, 198.60f, 120.10f, 132.70f, 6.30f, .30f); // candle 3 volume
            Pill(g, x, oy, k, 165.83f, 202.17f, 134.90f, 147.50f, 6.30f, .36f);
            Pill(g, x, oy, k, 162.00f, 206.00f, 149.70f, 162.30f, 6.30f, .42f);
            Pill(g, x, oy, k, 165.32f, 196.38f, 164.50f, 177.10f, 6.30f, .37f);
            Pill(g, x, oy, k, 169.15f, 198.85f, 179.30f, 191.90f, 6.30f, .31f);
        }

        /* One stadium (capsule) from its SVG rect + corner radius, in mark units. */
        static void Stadium(Graphics g, float x, float oy, float k,
            float x0, float y0, float x1, float y1, float r, Color c)
        {
            using (System.Drawing.Drawing2D.GraphicsPath p = new System.Drawing.Drawing2D.GraphicsPath())
            {
                float rr = r * k, a = x + x0 * k, b = oy + y0 * k, cc = x + x1 * k, d = oy + y1 * k;
                p.AddArc(a, b, rr * 2f, rr * 2f, 180f, 180f);
                p.AddArc(cc - rr * 2f, b, rr * 2f, rr * 2f, 270f, 180f);
                p.AddArc(cc - rr * 2f, d - rr * 2f, rr * 2f, rr * 2f, 0f, 180f);
                p.AddArc(a, d - rr * 2f, rr * 2f, rr * 2f, 90f, 180f);
                p.CloseFigure();
                using (SolidBrush br = new SolidBrush(c)) g.FillPath(br, p);
            }
        }

        /* A volume pill: white at the SVG's own opacity, capsule from rect + radius. */
        static void Pill(Graphics g, float x, float oy, float k,
            float x0, float x1, float y0, float y1, float r, float op)
        {
            Stadium(g, x, oy, k, x0, y0 - r, x1, y1 + r, r,
                Color.FromArgb((int)(op * 255f), 255, 255, 255));
        }

        /* THE WORDMARK FACE (kit type lock): Bricolage Grotesque 500, embedded at build time
           (/res:BricolageGrotesque-Medium.ttf,lc.bricolage.ttf). Segoe UI falls back if the
           resource is ever missing - the strip still reads, it just loses the face. */
        static Font _brandFont;
        static Font BrandFont()
        {
            if (_brandFont != null) return _brandFont;
            try
            {
                using (var rs = System.Reflection.Assembly.GetExecutingAssembly()
                    .GetManifestResourceStream("lc.bricolage.ttf"))
                {
                    if (rs != null)
                    {
                        var data = new byte[rs.Length];
                        int read = 0;
                        while (read < data.Length) { int n = rs.Read(data, read, data.Length - read); if (n <= 0) break; read += n; }
                        var ptr = System.Runtime.InteropServices.Marshal.AllocHGlobal(data.Length);
                        try
                        {
                            System.Runtime.InteropServices.Marshal.Copy(data, 0, ptr, data.Length);
                            var pfc = new System.Drawing.Text.PrivateFontCollection();
                            pfc.AddMemoryFont(ptr, data.Length);
                            if (pfc.Families.Length > 0)
                                _brandFont = new Font(pfc.Families[0], 9f, FontStyle.Regular);
                        }
                        finally { System.Runtime.InteropServices.Marshal.FreeHGlobal(ptr); }
                    }
                }
            }
            catch { /* fall back to Segoe UI below */ }
            return _brandFont;
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            if (e.Y > BAR_H)
            {
                if (overMin || overMax || overClose || overChip)
                { overMin = overMax = overClose = overChip = false; Invalidate(); }
                return;
            }
            bool m = rMin.Contains(e.Location), x = rMax.Contains(e.Location),
                  c = rClose.Contains(e.Location), u = rChip.Contains(e.Location);
            Cursor = u ? Cursors.Hand : Cursors.Default;
            if (m != overMin || x != overMax || c != overClose || u != overChip)
            {
                overMin = m; overMax = x; overClose = c; overChip = u;
                Invalidate(new Rectangle((int)(ClientSize.Width - 3 * BTN_W - 8), 0, (int)(3 * BTN_W + 8), BAR_H));
                if (!rChip.IsEmpty) Invalidate(new Rectangle((int)rChip.X - 4, 0, (int)rChip.Width + 12, BAR_H));
            }
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            overMin = overMax = overClose = overChip = false;
            Cursor = Cursors.Default;
            Invalidate();
        }

        protected override void OnMouseDown(MouseEventArgs e)
        {
            base.OnMouseDown(e);
            if (e.Button != MouseButtons.Left || e.Y > BAR_H) return;
            if (rClose.Contains(e.Location)) { Close(); return; }
            if (rMin.Contains(e.Location)) { WindowState = FormWindowState.Minimized; return; }
            if (rMax.Contains(e.Location))
            {
                WindowState = WindowState == FormWindowState.Maximized
                    ? FormWindowState.Normal : FormWindowState.Maximized;
                Invalidate();
                return;
            }
            if (rChip.Contains(e.Location)) { UpdateClicked(); return; }
            // the rest of the strip IS a caption: drag, Aero snap, double-click maximize all come free
            ReleaseCapture();
            SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
        }

        protected override void OnMouseDoubleClick(MouseEventArgs e)
        {
            base.OnMouseDoubleClick(e);
            if (e.Button == MouseButtons.Left && e.Y <= BAR_H && !rClose.Contains(e.Location)
                && !rMin.Contains(e.Location) && !rMax.Contains(e.Location) && !rChip.Contains(e.Location))
                WindowState = WindowState == FormWindowState.Maximized
                    ? FormWindowState.Normal : FormWindowState.Maximized;
        }

        void UpdateClicked()
        {
            if (!installed) { try { Process.Start(DOWNLOAD_URL); } catch { } return; }
            if (updateApplied)
            {
                if (MessageBox.Show("Liquidity Charts was updated to v" + updateVer +
                        ".\nRestart now to apply it?", "Liquidity Charts",
                        MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes)
                {
                    try { Process.Start(InstalledExe); } catch { }
                    Close();
                }
                return;
            }
            // found but not yet swapped: swap now, then the chip asks for a restart
            var t = new Thread(() =>
            {
                SwapInNewVersion();
                BeginInvoke((Action)(() => { updateApplied = true; Invalidate(); }));
            }) { IsBackground = true };
            t.Start();
        }

        // ---- the update check ------------------------------------------------

        void CheckForUpdate()
        {
            var t = new Thread(() =>
            {
                try
                {
                    string remote = SiteVersion();
                    if (remote == null) return;
                    Version r, l;
                    if (!Version.TryParse(remote, out r) || !Version.TryParse(APP_VERSION, out l) || r <= l) return;
                    if (installed) { SwapInNewVersion(); updateApplied = true; }
                    BeginInvoke((Action)(() => { updateVer = remote; Invalidate(); }));
                    log("update chip: site v" + remote);
                }
                catch (Exception ex) { log("update check: " + ex.Message); }
            }) { IsBackground = true };
            t.Start();
        }

        // ---- the browser inside ---------------------------------------------

        void BeginLaunch()
        {
            var t = new Thread(() =>
            {
                try
                {
                    string exe = BrowserExe();
                    if (exe == null) { Fallback("no edge/chrome"); return; }
                    var work = Screen.PrimaryScreen.WorkingArea;
                    string profile = Path.Combine(installed ? InstallDir : Path.GetTempPath(), "browser-profile");
                    Directory.CreateDirectory(profile);
                    // A leftover kiosk Edge from a previous run can still own the profile: the new
                    // launch then hands the URL to IT, and what appears can be the browser's own
                    // start page (Bing) instead of the app - the owner hit exactly that. Sweep any
                    // browser process whose command line names OUR profile before starting. His
                    // own browsing never matches, so it is untouched.
                    KillStaleProfileBrowser(profile);
                    // A profile of its own means the process we started IS the browser that owns
                    // the window - without it a running Edge hands the URL to the existing
                    // instance and exits, and there is no window of ours to find.
                    var psi = new ProcessStartInfo
                    {
                        FileName = exe,
                        // KIOSK, not app mode: app mode draws Chromium's own caption INSIDE the
                        // window, and no style strip removes a client-drawn bar. Kiosk has none -
                        // the page is the whole window, so our strip is the only bar there is.
                        Arguments = "--kiosk \"" + url + "\" --user-data-dir=\"" + profile + "\"" +
                            " --no-first-run --no-default-browser-check --edge-kiosk-type=fullscreen" +
                            " --window-size=" + (work.Width - 80) + "," + (work.Height - 80) +
                            " --window-position=-32000,-32000",
                        UseShellExecute = true
                    };
                    browser = Process.Start(psi);
                    IntPtr h = IntPtr.Zero;
                    for (int i = 0; i < 100 && h == IntPtr.Zero; i++)
                    {
                        Thread.Sleep(100);
                        h = FindBrowserWindow(browser.Id);
                    }
                    if (h == IntPtr.Zero) { Fallback("browser window not found"); return; }
                    // Hold the browser offscreen until the page has actually rendered - the splash
                    // covers the whole boot, and the chart appears fully formed (native-app feel).
                    // The page's <title> shows up in the window title once the HTML is in; then a
                    // beat for the first paint. Timeout falls through to adopt whatever we have.
                    for (int i = 0; i < 100; i++)
                    {
                        var t2 = new StringBuilder(128);
                        GetWindowText(h, t2, 128);
                        if (t2.ToString().IndexOf("liquidity", StringComparison.OrdinalIgnoreCase) >= 0) break;
                        Thread.Sleep(200);
                    }
                    Thread.Sleep(1200);
                    BeginInvoke((Action)(() => Adopt(h)));
                }
                catch (Exception ex) { Fallback("launch: " + ex.Message); }
            }) { IsBackground = true };
            t.Start();
        }

        /* Any browser process whose command line carries OUR profile path is a leftover kiosk
           from a previous run - it would swallow the new launch (owner saw Bing appear). Kill
           only those; the owner's own browsing has a different command line and is untouched. */
        void KillStaleProfileBrowser(string profile)
        {
            try
            {
                using (var q = new System.Management.ManagementObjectSearcher(
                    "SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name='msedge.exe' OR Name='chrome.exe'"))
                {
                    foreach (var o in q.Get())
                    {
                        string cl = (o["CommandLine"] as string) ?? "";
                        if (cl.IndexOf(profile, StringComparison.OrdinalIgnoreCase) < 0) continue;
                        uint pid = (uint)o["ProcessId"];
                        try
                        {
                            Process.Start(new ProcessStartInfo("taskkill", "/pid " + pid + " /T /F")
                                { CreateNoWindow = true, UseShellExecute = false });
                            log("stale sweep: killed " + pid);
                        }
                        catch { }
                    }
                }
                Thread.Sleep(1200);
            }
            catch (Exception ex) { log("stale sweep: " + ex.Message); }
        }

        static string BrowserExe()
        {
            string edge = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                @"Microsoft\Edge\Application\msedge.exe");
            string chrome = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                @"Google\Chrome\Application\chrome.exe");
            if (File.Exists(edge)) return edge;
            if (File.Exists(chrome)) return chrome;
            return null;
        }

        IntPtr FindBrowserWindow(int pid)
        {
            IntPtr[] found = new IntPtr[1];
            EnumWindows(delegate(IntPtr h, IntPtr l)
            {
                uint p;
                GetWindowThreadProcessId(h, out p);
                if (p == (uint)pid && IsWindowVisible(h))
                {
                    var sb = new StringBuilder(64);
                    GetClassName(h, sb, 64);
                    if (sb.ToString() == "Chrome_WidgetWin_1") { found[0] = h; return false; }
                }
                return true;
            }, IntPtr.Zero);
            return found[0];
        }

        void Adopt(IntPtr h)
        {
            try
            {
                int style = GetWindowLong(h, GWL_STYLE);
                style &= ~(WS_CAPTION | WS_THICKFRAME | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_POPUP);
                style |= WS_CHILD | WS_VISIBLE;
                SetWindowLong(h, GWL_STYLE, style);
                SetParent(h, Handle);
                child = h;
                PlaceChild();
                if (splashTimer != null) splashTimer.Stop();
                log("browser embedded");
            }
            catch (Exception ex) { log("adopt: " + ex.Message); }
        }

        void PlaceChild()
        {
            if (child == IntPtr.Zero) return;
            SetWindowPos(child, IntPtr.Zero, 0, BAR_H, ClientSize.Width, ClientSize.Height - BAR_H,
                (uint)(SWP_NOZORDER | SWP_SHOWWINDOW | SWP_FRAMECHANGED));
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            PlaceChild();
            Invalidate();
        }

        void Fallback(string why)
        {
            log("frame fallback: " + why);
            try
            {
                BeginInvoke((Action)(() => { try { Process.Start(url); } catch { } Close(); }));
            }
            catch { }
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            base.OnFormClosed(e);
            // THE SETTINGS FIX: the chart's settings live in the browser profile's localStorage,
            // and Chromium only guarantees them on disk after a CLEAN shutdown - taskkill /F
            // threw every recent save away (owner: "it doesnt save my settings when i exit the
            // app and restart it"). Close the window properly first, let it flush and exit,
            // and force-kill only as the backup path.
            try
            {
                if (browser != null && !browser.HasExited)
                {
                    if (child != IntPtr.Zero) PostMessage(child, WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                    var t = new Thread(() =>
                    {
                        try
                        {
                            if (!browser.WaitForExit(6000))
                                Process.Start(new ProcessStartInfo("taskkill",
                                    "/pid " + browser.Id + " /T /F")
                                { CreateNoWindow = true, UseShellExecute = false });
                        }
                        catch { }
                    }) { IsBackground = true };
                    t.Start();
                }
            }
            catch { }
        }
    }
}

