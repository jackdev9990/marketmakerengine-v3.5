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
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Liquidity Charts")]
[assembly: AssemblyProduct("Liquidity Charts")]
[assembly: AssemblyDescription("Footprint orderflow charts - installer and launcher")]
[assembly: AssemblyCompany("Liquidity Charts")]
[assembly: AssemblyCopyright("Copyright (C) 2026 Liquidity Charts")]
[assembly: AssemblyVersion("1.2.0.0")]
[assembly: AssemblyFileVersion("1.2.0.0")]

class Setup
{
    // THE ONE LINE to edit when the domain changes. The launcher probes this host first and
    // falls back to the plain domain's /chart.html so an un-propagated DNS move never dead-ends.
    const string APP_HOST = "app.liquiditycharts.xyz";
    const string APP_URL = "https://" + APP_HOST + "/";
    const string FALLBACK_URL = "https://liquiditycharts.xyz/chart.html";

    // Release plumbing: bump APP_VERSION, run build.cmd, upload the exe + version.txt together.
    public const string APP_VERSION = "1.2.0";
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
            var dbg = new StreamWriter(Path.Combine(Path.GetTempPath(), "lcsetup.log"), false);
            dbg.AutoFlush = true; dbg.WriteLine("start " + APP_VERSION);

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
            bool updatePending = runningInstalled && SiteIsNewer();
            Launch();
            if (updatePending) SwapInNewVersion();  // after Launch: the browser window is already up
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
                if (launch != null && launch.Checked) Launch();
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

    static void Launch()
    {
        string url = APP_URL;
        try { Dns.GetHostEntry(APP_HOST); }    // subdomain not live / not propagated yet
        catch { url = FALLBACK_URL; }

        string edge = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            @"Microsoft\Edge\Application\msedge.exe");
        string chrome = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            @"Google\Chrome\Application\chrome.exe");

        // App mode: the site gets the whole window - no tabs, no address bar - and the site's
        // own icon shows in the taskbar, so it reads as software, which it is.
        if (File.Exists(edge)) Process.Start(edge, "--app=" + url);
        else if (File.Exists(chrome)) Process.Start(chrome, "--app=" + url);
        else Process.Start(url);                          // last resort: default browser, normal window
    }

    // True when the site's version.txt parses to a version greater than ours. ANY failure -
    // offline, timeout, 404, garbage in the file - means "no update" and costs at most 1.2s.
    static bool SiteIsNewer()
    {
        try
        {
            string remote = HttpGet(VERSION_URL, 1200);
            Version r; Version l;
            if (!Version.TryParse(remote.Trim(), out r)) return false;
            if (!Version.TryParse(APP_VERSION, out l)) return false;
            return r > l;
        }
        catch { return false; }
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
}
