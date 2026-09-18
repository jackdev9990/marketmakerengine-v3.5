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
[assembly: AssemblyVersion("1.1.0.0")]
[assembly: AssemblyFileVersion("1.1.0.0")]

class Setup
{
    // THE ONE LINE to edit when the domain changes. The launcher probes this host first and
    // falls back to the plain domain's /chart.html so an un-propagated DNS move never dead-ends.
    const string APP_HOST = "app.liquiditycharts.xyz";
    const string APP_URL = "https://" + APP_HOST + "/";
    const string FALLBACK_URL = "https://liquiditycharts.xyz/chart.html";

    // Release plumbing: bump APP_VERSION, run build.cmd, upload the exe + version.txt together.
    public const string APP_VERSION = "1.1.0";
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
    // Classic flow: Welcome -> License terms -> Install -> Finish (Launch).
    // Dark theme to match the app; installs per-user, no admin prompt.

    class Wizard
    {
        readonly string self;
        readonly Action<string> log;
        Form f; Button back, next, cancel;
        Panel pWelcome, pLicense, pReady, pFinish;
        CheckBox accept, launch;
        Label status; ProgressBar prog;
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

        static System.Drawing.Color C(string hex) { return System.Drawing.ColorTranslator.FromHtml(hex); }

        static Label L(string text, int x, int y, int w, int h, bool bold, float size, string color)
        {
            return new Label { Text = text, Left = x, Top = y, Width = w, Height = h,
                ForeColor = C(color), BackColor = Color.Transparent,
                Font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular) };
        }

        void Build()
        {
            f = new Form { Text = "Liquidity Charts Setup", FormBorderStyle = FormBorderStyle.FixedDialog,
                MaximizeBox = false, MinimizeBox = false, StartPosition = FormStartPosition.CenterScreen,
                ClientSize = new Size(560, 420), BackColor = C(BG), ShowInTaskbar = false };
            try { f.Icon = Icon.ExtractAssociatedIcon(self); } catch { }

            var head = new Panel { Dock = DockStyle.Top, Height = 64, BackColor = C(PANEL) };
            head.Controls.Add(L("Liquidity Charts", 20, 18, 300, 28, true, 14, INK));
            head.Controls.Add(L("version " + APP_VERSION, 20, 40, 300, 18, false, 9, DIM));

            var foot = new Panel { Dock = DockStyle.Bottom, Height = 58, BackColor = C(PANEL) };
            cancel = new Button { Text = "Cancel", Left = 14, Width = 84, Top = 13, Height = 32,
                FlatStyle = FlatStyle.Flat, ForeColor = C(DIM), BackColor = C(PANEL) };
            cancel.FlatAppearance.BorderColor = C(LINE);
            back = new Button { Text = "< Back", Left = 366, Width = 84, Top = 13, Height = 32,
                FlatStyle = FlatStyle.Flat, ForeColor = C(INK), BackColor = C(PANEL), Enabled = false };
            back.FlatAppearance.BorderColor = C(LINE);
            next = new Button { Text = "Next >", Left = 458, Width = 88, Top = 13, Height = 32,
                FlatStyle = FlatStyle.Flat, ForeColor = Color.White, BackColor = C(ACCENT) };
            next.FlatAppearance.BorderColor = C(ACCENT);
            back.Click += (s, e) => Go(step - 1);
            next.Click += (s, e) => Next();
            cancel.Click += (s, e) => { if (!prog.Visible) f.Close(); };
            // Right-aligned buttons must be placed AFTER docking layout knows the real width;
            // anchors computed against the design-time width push them off-panel (been there).
            EventHandler place = (s, e) =>
            {
                next.Left = foot.ClientSize.Width - 102;
                back.Left = foot.ClientSize.Width - 194;
            };
            foot.Resize += place;
            foot.Controls.Add(cancel); foot.Controls.Add(back); foot.Controls.Add(next);

            var content = new Panel { Dock = DockStyle.Fill, BackColor = C(BG) };
            pWelcome = Welcome(); pLicense = License(); pReady = Ready(); pFinish = Finish();
            content.Controls.Add(pWelcome); content.Controls.Add(pLicense);
            content.Controls.Add(pReady); content.Controls.Add(pFinish);

            f.Controls.Add(content); f.Controls.Add(foot); f.Controls.Add(head);
            f.Shown += (s, e) => { place(null, null); Go(0); };
        }

        const string BG = "#0F1117", PANEL = "#151823", INK = "#E8EAF0",
                     DIM = "#9AA1B0", LINE = "#232838", ACCENT = "#2962FF";

        Panel Welcome()
        {
            var p = new Panel { Dock = DockStyle.Fill, BackColor = C(BG), Visible = false };
            p.Controls.Add(L("Welcome to the Liquidity Charts Setup", 28, 20, 500, 30, true, 13, INK));
            p.Controls.Add(L("This wizard will install Liquidity Charts " + APP_VERSION +
                " on your computer.\n\nIt puts a shortcut on your desktop and in your Start menu, and " +
                "installs nothing outside your user folder.\n\nThe app itself runs in its own window, " +
                "straight from liquiditycharts.xyz - always current, no manual updates.\n\n" +
                "Click Next to continue, or Cancel to exit.", 28, 62, 500, 260, false, 10, DIM));
            return p;
        }

        Panel License()
        {
            var p = new Panel { Dock = DockStyle.Fill, BackColor = C(BG), Visible = false };
            p.Controls.Add(L("License terms", 28, 18, 500, 26, true, 12, INK));
            var nl = "\r\n";                                     // TextBox needs CRLF, bare \n collapses
            var box = new TextBox { Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical,
                Left = 28, Top = 50, Width = 504, Height = 212, BorderStyle = BorderStyle.FixedSingle,
                BackColor = C(PANEL), ForeColor = C(DIM), Font = new Font("Segoe UI", 9), TabStop = false,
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
            accept = new CheckBox { Text = "I accept the terms in the License Agreement",
                Left = 28, Top = 270, Width = 504, Height = 26, ForeColor = C(INK),
                BackColor = C(BG), Font = new Font("Segoe UI", 9.5f) };
            accept.CheckedChanged += (s, e) => { if (step == 1) next.Enabled = accept.Checked; };
            p.Controls.Add(box); p.Controls.Add(accept);
            return p;
        }

        Panel Ready()
        {
            var p = new Panel { Dock = DockStyle.Fill, BackColor = C(BG), Visible = false };
            p.Controls.Add(L("Ready to install", 28, 20, 500, 30, true, 13, INK));
            p.Controls.Add(L("Click Install to begin the installation.\n\n" +
                "-  Shortcut on the desktop and in the Start menu\n" +
                "-  Files go only to your user folder (no admin needed)\n" +
                "-  Uninstall any time from Settings > Apps", 28, 62, 500, 140, false, 10, DIM));
            status = L("", 28, 220, 500, 22, false, 9.5f, DIM);
            prog = new ProgressBar { Left = 28, Top = 250, Width = 504, Height = 18,
                Style = ProgressBarStyle.Marquee, MarqueeAnimationSpeed = 30, Visible = false };
            p.Controls.Add(status); p.Controls.Add(prog);
            return p;
        }

        Panel Finish()
        {
            var p = new Panel { Dock = DockStyle.Fill, BackColor = C(BG), Visible = false };
            p.Controls.Add(L("Completing the Liquidity Charts Setup", 28, 20, 500, 30, true, 13, INK));
            p.Controls.Add(L("Liquidity Charts " + APP_VERSION +
                " has been installed on your computer.\n\n" +
                "A shortcut is on your desktop and in your Start menu. Uninstall any time from " +
                "Settings > Apps.", 28, 62, 500, 110, false, 10, DIM));
            launch = new CheckBox { Text = "Launch Liquidity Charts", Left = 28, Top = 190,
                Width = 504, Height = 26, ForeColor = C(INK), BackColor = C(BG),
                Font = new Font("Segoe UI", 9.5f), Checked = true };
            p.Controls.Add(launch);
            return p;
        }

        void Go(int n)
        {
            step = n;
            pWelcome.Visible = n == 0; pLicense.Visible = n == 1;
            pReady.Visible = n == 2; pFinish.Visible = n == 3;
            back.Enabled = n >= 1 && n <= 2;
            cancel.Visible = true;
            if (n == 0) { next.Text = "Next >"; next.Enabled = true; }
            if (n == 1) { next.Text = "Next >"; next.Enabled = accept != null && accept.Checked; }
            if (n == 2) { next.Text = "Install"; next.Enabled = true; }
            if (n == 3) { next.Text = "Finish"; next.Enabled = true; back.Enabled = false; cancel.Visible = false; }
            // FlatStyle.Flat buttons ignore disabled greying - dim the accent by hand.
            next.BackColor = next.Enabled ? C(ACCENT) : C("#2A3140");
        }

        void Next()
        {
            if (step == 2) { DoInstall(); return; }
            if (step == 3)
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
            prog.Visible = true;
            try
            {
                Step("Copying files...");
                Directory.CreateDirectory(InstallDir);
                File.Copy(self, InstalledExe, true);
                Step("Creating shortcuts...");
                Shortcut(Path.Combine(Desktop(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                Shortcut(Path.Combine(Menu(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                Shortcut(Path.Combine(Menu(), "Uninstall LiquidityCharts.lnk"), InstalledExe, InstallDir, true);
                Step("Registering the application...");
                RegisterArp();
                Thread.Sleep(400);
                Step("Done.");
                installed = true;
                Go(3);
            }
            catch (Exception ex)
            {
                Step("Installation failed: " + ex.Message);
                next.Enabled = false; cancel.Enabled = true;
                prog.Visible = false;
            }
        }

        void Step(string s)
        {
            status.Text = s;
            status.Refresh();
            Application.DoEvents();
            Thread.Sleep(350);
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
