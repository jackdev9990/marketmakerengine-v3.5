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
 *   Run again on an      opens the MAINTENANCE page every real installer has: Repair (reinstall
 *   installed machine:   files + shortcuts + ARP entry), Modify (shortcuts + start-with-Windows),
 *                        Remove (uninstall). The ARP entry's Change button lands here too.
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
[assembly: AssemblyVersion("1.4.6.0")]
[assembly: AssemblyFileVersion("1.4.6.0")]

class Setup
{
    // THE ONE LINE to edit when the domain changes. The launcher probes this host first and
    // falls back to the plain domain's /chart.html so an un-propagated DNS move never dead-ends.
    const string APP_HOST = "app.liquiditycharts.xyz";
    const string APP_URL = "https://" + APP_HOST + "/";
    const string FALLBACK_URL = "https://liquiditycharts.xyz/chart.html";

    // Release plumbing: bump APP_VERSION, run build.cmd, upload the exe + version.txt together.
    public const string APP_VERSION = "1.4.6";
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

            // THE SETUP EXE IS ALSO THE MAINTENANCE EXE (owner: "other apps have repair or
            // modify - add that as a step"): run again on an installed machine it opens the
            // classic Repair / Modify / Remove page instead of installing a second copy, and
            // the Add/Remove Programs entry's Change button lands here with --modify.
            string pre = null;
            if (args.Length > 0 && args[0] == "--repair") pre = "repair";
            if (args.Length > 0 && args[0] == "--modify") pre = "modify";
            if (!runningInstalled || (pre != null && !firstRun))
            {
                dbg.WriteLine("wizard path, self=" + self + " maintain=" + (!firstRun) + " pre=" + pre);
                dbg.Flush();
                // First run = the setup wizard. It copies files, makes shortcuts, registers the
                // ARP entry and launches the app on Finish if asked. Cancel = nothing installed.
                // Installed = the maintenance wizard over the existing copy.
                var wiz = new Wizard(self, m => dbg.WriteLine(m), firstRun ? null : (pre ?? "choose"));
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
            // THE LOGIN GATE is switched off for now (owner: entering the PIN every start got
            // annoying - "remove the pin for now and ill add it back later"). One constant
            // brings it back; the AuthGate class stays exactly as it was.
            const bool REQUIRE_PIN = false;
            string url = ResolveUrl();
            if (REQUIRE_PIN)
            {
                var gate = new AuthGate(runningInstalled, m => dbg.WriteLine(m));
                if (gate.ShowDialog() != DialogResult.OK) { dbg.Close(); return 0; }
            }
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
        readonly bool maintain;   // run on an installed machine: Repair / Modify / Remove
        readonly string pre;      // "repair" / "modify" preselect (from ARP), "choose", or null
        Form f; Button back, next, cancel;
        Panel pWelcome, pLicense, pReady, pProgress, pFinish, pMaintain, pModify;
        Panel[] flow;
        RadioButton accept, decline, repairOpt, modifyOpt, removeOpt;
        CheckBox launch, chkDesktop, chkMenu, chkStartup, mDesktop, mMenu, mStartup;
        Label progTitle, finishLabel;
        string doneText;
        ProgressBar prog;
        TextBox installLog;
        int step; bool installed;

        public Wizard(string self, Action<string> log, string pre)
        {
            this.self = self; this.log = log;
            maintain = pre != null;
            this.pre = pre;
        }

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
            try { f.Icon = AppIcon(); } catch { }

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
            /* Two flows, one native shell: a fresh machine walks the install wizard; an already
               installed machine gets the maintenance page every real installer has - the step
               the owner asked for by name ("other apps have repair or modify"). */
            if (maintain)
            {
                pMaintain = Maintain(); pModify = ModifyPage();
                flow = new Panel[] { pMaintain, pProgress, pModify, pFinish };
                content.Controls.Add(pMaintain); content.Controls.Add(pModify);
            }
            else
            {
                flow = new Panel[] { pWelcome, pLicense, pReady, pProgress, pFinish };
            }
            content.Controls.Add(pWelcome); content.Controls.Add(pLicense);
            content.Controls.Add(pReady); content.Controls.Add(pProgress);
            content.Controls.Add(pFinish);

            f.Controls.Add(content); f.Controls.Add(foot);
            f.Shown += (s, e) => { place(null, null); Go(0); };
        }

        Panel Welcome()
        {
            var p = new Panel { Dock = DockStyle.Fill, Visible = false, Padding = new Padding(14, 12, 14, 8) };
            /* The kit's own mark, straight from the embedded PNG - the same pixels the app's
               frame wears. No banner art, no colour blocks: a native wizard with the logo on it. */
            p.Controls.Add(new PictureBox { Image = AppHost.MarkBig(), SizeMode = PictureBoxSizeMode.Zoom,
                Left = 0, Top = 2, Width = 48, Height = 48 });
            p.Controls.Add(L("Welcome to the Liquidity Charts " + APP_VERSION + " Setup Wizard",
                60, 4, 424, 40, true));
            p.Controls.Add(L("This wizard will install Liquidity Charts on your computer.\n\n" +
                "It is recommended that you close all other applications before continuing.\n\n" +
                "The installer puts a shortcut on your desktop and in your Start menu, and writes " +
                "nothing outside your user folder.\n\nClick Next to continue.",
                0, 64, 480, 220, false));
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
            /* The options a real installer offers on its way through - the same ones the
               maintenance wizard's Modify step can change later. */
            chkDesktop = new CheckBox { Text = "Desktop shortcut", Left = 0, Top = 124,
                Width = 484, Height = 22, Checked = true };
            chkMenu = new CheckBox { Text = "Start Menu shortcut", Left = 0, Top = 148,
                Width = 484, Height = 22, Checked = true };
            chkStartup = new CheckBox { Text = "Start Liquidity Charts when Windows starts",
                Left = 0, Top = 172, Width = 484, Height = 22 };
            p.Controls.Add(chkDesktop); p.Controls.Add(chkMenu); p.Controls.Add(chkStartup);
            p.Controls.Add(L("Click Install to start the installation. Click Back to change any " +
                "settings, or Cancel to exit the wizard.", 0, 204, 484, 40, false));
            return p;
        }

        /* THE MAINTENANCE PAGE - the step the owner asked for ("other apps have repair or
           modify... they have it in there"): the three-way choice a Windows installer shows
           when its program is already on the machine. */
        Panel Maintain()
        {
            var p = new Panel { Dock = DockStyle.Fill, Visible = false, Padding = new Padding(14, 12, 14, 8) };
            p.Controls.Add(new PictureBox { Image = AppHost.MarkBig(), SizeMode = PictureBoxSizeMode.Zoom,
                Left = 0, Top = 2, Width = 48, Height = 48 });
            p.Controls.Add(L("Change, Repair, or Remove Liquidity Charts", 60, 4, 424, 40, true));
            p.Controls.Add(L("Liquidity Charts " + APP_VERSION + " is installed on this computer.",
                0, 60, 484, 20, false));
            repairOpt = new RadioButton { Text = "&Repair Liquidity Charts",
                Left = 0, Top = 92, Width = 484, Height = 22, Checked = pre != "modify" };
            p.Controls.Add(repairOpt);
            p.Controls.Add(L("Reinstalls the files, shortcuts and registration in place.",
                18, 114, 466, 18, false));
            modifyOpt = new RadioButton { Text = "&Modify which shortcuts and options are set up",
                Left = 0, Top = 140, Width = 484, Height = 22, Checked = pre == "modify" };
            p.Controls.Add(modifyOpt);
            p.Controls.Add(L("Choose the shortcuts and the start-with-Windows option.",
                18, 162, 466, 18, false));
            removeOpt = new RadioButton { Text = "Re&move Liquidity Charts from this computer",
                Left = 0, Top = 188, Width = 484, Height = 22 };
            p.Controls.Add(removeOpt);
            p.Controls.Add(L("Removes everything, the way Add/Remove Programs does.",
                18, 210, 466, 18, false));
            return p;
        }

        Panel ModifyPage()
        {
            var p = new Panel { Dock = DockStyle.Fill, Visible = false, Padding = new Padding(14, 12, 14, 8) };
            p.Controls.Add(L("Modify Liquidity Charts", 0, 4, 480, 22, true));
            p.Controls.Add(L("Choose which shortcuts and options stay set up. Nothing else is changed.",
                0, 30, 484, 20, false));
            mDesktop = new CheckBox { Text = "Desktop shortcut", Left = 0, Top = 66, Width = 484, Height = 22 };
            mMenu = new CheckBox { Text = "Start Menu shortcuts", Left = 0, Top = 92, Width = 484, Height = 22 };
            mStartup = new CheckBox { Text = "Start Liquidity Charts when Windows starts",
                Left = 0, Top = 118, Width = 484, Height = 22 };
            p.Controls.Add(mDesktop); p.Controls.Add(mMenu); p.Controls.Add(mStartup);
            return p;
        }

        void LoadModifyState()
        {
            mDesktop.Checked = File.Exists(Path.Combine(Desktop(), "LiquidityCharts.lnk"));
            mMenu.Checked = File.Exists(Path.Combine(Menu(), "LiquidityCharts.lnk"));
            mStartup.Checked = StartupOn();
        }

        Panel FinishPage()
        {
            var p = new Panel { Dock = DockStyle.Fill, Visible = false, Padding = new Padding(14, 12, 14, 8) };
            p.Controls.Add(L("Completing the Liquidity Charts Setup Wizard", 0, 4, 480, 22, true));
            finishLabel = L("", 0, 34, 484, 52, false);
            p.Controls.Add(finishLabel);
            launch = new CheckBox { Text = "Launch Liquidity Charts", Left = 0, Top = 96,
                Width = 484, Height = 22, Checked = true };
            p.Controls.Add(launch);
            p.Controls.Add(L("Click Finish to exit Setup.", 0, 130, 484, 20, false));
            return p;
        }

        Panel Progress()
        {
            var p = new Panel { Dock = DockStyle.Fill, Visible = false, Padding = new Padding(14, 12, 14, 8) };
            progTitle = L("Installing Liquidity Charts", 0, 4, 480, 22, true);
            p.Controls.Add(progTitle);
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
            for (int i = 0; i < flow.Length; i++) flow[i].Visible = i == n;
            back.Enabled = false; cancel.Visible = true;
            if (!maintain)
            {
                back.Enabled = n >= 1 && n <= 2;
                if (n == 0) { next.Text = "Next >"; next.Enabled = true; }
                if (n == 1) { next.Text = "Next >"; next.Enabled = accept != null && accept.Checked; }
                if (n == 2) { next.Text = "Install"; next.Enabled = true; }
                if (n == 3) { next.Text = "Next >"; next.Enabled = false; back.Enabled = false; }
                if (n == 4)
                {
                    next.Text = "Finish"; next.Enabled = true; back.Enabled = false; cancel.Visible = false;
                    if (finishLabel != null) finishLabel.Text = doneText ??
                        "Setup has finished installing Liquidity Charts on your computer. " +
                        "Shortcuts are on the desktop and in the Start menu; uninstall any time " +
                        "from Settings > Apps.";
                }
            }
            else
            {
                if (n == 0) { next.Text = "Next >"; next.Enabled = true; }
                if (n == 1) { next.Text = "Next >"; next.Enabled = false; back.Enabled = false; }
                if (n == 2) { next.Text = "Apply"; next.Enabled = true; back.Enabled = true; }
                if (n == 3)
                {
                    next.Text = "Finish"; next.Enabled = true; back.Enabled = false; cancel.Visible = false;
                    if (finishLabel != null) finishLabel.Text = doneText ?? "Click Finish to exit Setup.";
                }
            }
        }

        void Next()
        {
            if (!maintain && step == 2) { DoInstall(); return; }
            if (maintain)
            {
                if (step == 0)
                {
                    if (repairOpt.Checked) { DoRepair(); return; }
                    if (modifyOpt.Checked) { LoadModifyState(); Go(2); return; }
                    Uninstall();          // confirms its own dialog before anything is removed
                    f.Close();
                    return;
                }
                if (step == 2) { ApplyModify(); return; }
            }
            if (step == flow.Length - 1)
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
            progTitle.Text = "Installing Liquidity Charts";
            Go(3);
            try
            {
                Step(10, "Extract: LiquidityCharts.exe ...");
                Directory.CreateDirectory(InstallDir);
                File.Copy(self, InstalledExe, true);
                Step(25, null);
                if (chkDesktop.Checked)
                {
                    Step(35, "Shortcut: Desktop\\LiquidityCharts.lnk");
                    Shortcut(Path.Combine(Desktop(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                }
                if (chkMenu.Checked)
                {
                    Step(45, "Shortcut: Start Menu\\Programs\\LiquidityCharts.lnk");
                    Shortcut(Path.Combine(Menu(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                    Step(55, "Shortcut: Start Menu\\Programs\\Uninstall LiquidityCharts.lnk");
                    Shortcut(Path.Combine(Menu(), "Uninstall LiquidityCharts.lnk"), InstalledExe, InstallDir, true);
                }
                Step(70, "Registry: Add/Remove Programs entry");
                RegisterArp();
                Step(90, chkStartup.Checked ? "Option: start with Windows" : "Option: no start with Windows");
                StartupSet(chkStartup.Checked);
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

        /* REPAIR - the maintenance job that fixes an install in place: this setup exe becomes
           the installed exe again, shortcuts and the ARP entry are rebuilt. It is what brings
           an install that has fallen behind (the owner's box) fully up to date. */
        void DoRepair()
        {
            next.Enabled = back.Enabled = cancel.Enabled = false;
            progTitle.Text = "Repairing Liquidity Charts";
            Go(1);
            try
            {
                Step(10, "Replace: LiquidityCharts.exe ...");
                Directory.CreateDirectory(InstallDir);
                File.Copy(self, InstalledExe, true);
                Step(45, "Shortcuts: Desktop + Start Menu");
                Shortcut(Path.Combine(Desktop(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                Shortcut(Path.Combine(Menu(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                Shortcut(Path.Combine(Menu(), "Uninstall LiquidityCharts.lnk"), InstalledExe, InstallDir, true);
                Step(80, "Registry: Add/Remove Programs entry");
                RegisterArp();
                Step(100, "Done.");
                doneText = "Liquidity Charts has been repaired. Version " + APP_VERSION + " is installed.";
                installed = true;
            }
            catch (Exception ex)
            {
                LogLine("ERROR: " + ex.Message);
                MessageBox.Show("Repair failed: " + ex.Message, "Setup - Liquidity Charts",
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
                f.Close();
                return;
            }
            Go(3);
        }

        void ApplyModify()
        {
            next.Enabled = back.Enabled = cancel.Enabled = false;
            progTitle.Text = "Applying your changes";
            Go(1);
            try
            {
                Step(20, mDesktop.Checked ? "Shortcut: Desktop\\LiquidityCharts.lnk" : "Removing desktop shortcut");
                if (mDesktop.Checked)
                    Shortcut(Path.Combine(Desktop(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                else { try { File.Delete(Path.Combine(Desktop(), "LiquidityCharts.lnk")); } catch { } }
                Step(55, mMenu.Checked ? "Shortcuts: Start Menu" : "Removing Start Menu shortcuts");
                if (mMenu.Checked)
                {
                    Shortcut(Path.Combine(Menu(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                    Shortcut(Path.Combine(Menu(), "Uninstall LiquidityCharts.lnk"), InstalledExe, InstallDir, true);
                }
                else
                {
                    try { File.Delete(Path.Combine(Menu(), "LiquidityCharts.lnk")); } catch { }
                    try { File.Delete(Path.Combine(Menu(), "Uninstall LiquidityCharts.lnk")); } catch { }
                }
                Step(85, mStartup.Checked ? "Option: start with Windows" : "Option: no start with Windows");
                StartupSet(mStartup.Checked);
                Step(100, "Done.");
                doneText = "Your changes have been applied.";
            }
            catch (Exception ex)
            {
                LogLine("ERROR: " + ex.Message);
                MessageBox.Show("Could not apply the changes: " + ex.Message, "Setup - Liquidity Charts",
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            Go(3);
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

    /* THE WINDOW ICON, one source for every window: the multi-size kit ICO embedded at build
       time (/res:app.ico,lc.app.ico). The taskbar, the Alt-Tab switcher and the hover thumbnail
       each pull the size they need from the ICO, so the mark is crisp everywhere instead of one
       scaled bitmap - and the default WinForms "squares" glyph never shows. Falls back to the
       exe's own icon resource. Each caller gets its own Icon instance; none are disposed while
       the process lives. */
    internal static Icon AppIcon()
    {
        try
        {
            var rs = Assembly.GetExecutingAssembly().GetManifestResourceStream("lc.app.ico");
            if (rs != null) return new Icon(rs);
        }
        catch { }
        try { return Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location); }
        catch { return SystemIcons.Application; }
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
            // Change/Repair land in our own maintenance wizard (the classic installer step):
            // --modify preselects the Modify options, and Repair reinstalls in place.
            k.SetValue("ModifyPath", "\"" + InstalledExe + "\" --modify");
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

    internal static int Uninstall()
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
        StartupSet(false);

        // The uninstaller IS the installed exe, so a detached cmd deletes the folder a beat
        // after this process exits.
        Process.Start(new ProcessStartInfo("cmd.exe",
            "/c ping -n 2 127.0.0.1 > nul & rmdir /s /q \"" + InstallDir + "\"")
            { CreateNoWindow = true, UseShellExecute = false });
        return 0;
    }

    // Start-with-Windows lives where per-user autostart belongs: HKCU's Run value. The
    // maintenance wizard's Modify step and the installer's options page both drive these.
    const string RUN_KEY = @"Software\Microsoft\Windows\CurrentVersion\Run";

    internal static bool StartupOn()
    {
        try
        {
            using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(RUN_KEY))
                return k != null && k.GetValue("LiquidityCharts") != null;
        }
        catch { return false; }
    }

    internal static void StartupSet(bool on)
    {
        try
        {
            using (var k = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(RUN_KEY))
            {
                if (on) k.SetValue("LiquidityCharts", "\"" + InstalledExe + "\"");
                else k.DeleteValue("LiquidityCharts", false);
            }
        }
        catch { }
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
    // (a HTCAPTION hit). Anything refusing at any step ends in a clear message and a clean
    // exit - NEVER the default browser, whose own start page is what read as "opens in Bing".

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
            BackColor = Color.FromArgb(20, 20, 20);
            ClientSize = new Size(380, 300);
            Text = "Liquidity Charts";
            ShowInTaskbar = true;
            Icon = AppIcon();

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
            AppHost.DrawLogo(g, cx - 33f, 66f, 3f);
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

        static readonly Color BAR_BG = Color.FromArgb(20, 20, 20);
        static readonly Color BAR_LINE = Color.FromArgb(42, 42, 42);
        static readonly Color INK = Color.FromArgb(232, 232, 232);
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
        [DllImport("user32.dll")] static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool attach);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("user32.dll")] static extern IntPtr SetFocus(IntPtr hWnd);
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
        ProgressBar marquee;             // the loading box's native "working" indicator

        public AppHost(string url, bool installed, Action<string> log)
        {
            this.url = url; this.installed = installed; this.log = log;
            var work = Screen.PrimaryScreen.WorkingArea;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            /* THE LOADING BOX (owner: "build a proper loading screen... a spinning circle and
               something clean and native looking", auth-style): the window starts as a small
               borderless box - the kit mark, "Starting Liquidity Charts", the version and a
               NATIVE marquee progress bar (the working indicator Windows itself uses; a
               hand-spun circle would be a fake). When the chart is actually ready, Adopt
               grows this same window into the app frame - one continuous launch. */
            Bounds = new Rectangle(work.X + (work.Width - 420) / 2, work.Y + (work.Height - 280) / 2, 420, 280);
            BackColor = BAR_BG;
            Text = "Liquidity Charts";
            Icon = AppIcon();          // the taskbar + hover thumbnail carry the kit mark, all sizes
            DoubleBuffered = true;
            Load += (s, e) =>
            {
                // native metrics: everything on the strip scales with the display DPI, exactly
                // like a real caption; Win11 gets its rounded window corners back
                try { using (var g = CreateGraphics()) dpiS = g.DpiX / 96f; } catch { }
                BAR_H = (int)Math.Round(32 * dpiS);
                BTN_W = 46f * dpiS;
                try { int round = 2; DwmSetWindowAttribute(Handle, 33, ref round, 4); } catch { }
                marquee = new ProgressBar
                {
                    Style = ProgressBarStyle.Marquee,
                    MarqueeAnimationSpeed = 30,
                    Width = 260,
                    Height = 8,
                    Left = (ClientSize.Width - 260) / 2,
                    Top = ClientSize.Height - 52,
                };
                Controls.Add(marquee);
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
            // THE LOADING BOX paints its own face and nothing else; the strip only exists once
            // the window has grown into the app frame around the chart.
            if (child == IntPtr.Zero)
            {
                float cx = ClientSize.Width / 2f;
                DrawLogo(g, cx - 31f, 104f, 2.7f);
                using (var f = new Font("Segoe UI Semibold", 12f))
                {
                    var sz = TextRenderer.MeasureText("Starting Liquidity Charts", f);
                    TextRenderer.DrawText(g, "Starting Liquidity Charts", f,
                        new Point((int)(cx - sz.Width / 2f), 166), INK);
                }
                using (var f = new Font("Segoe UI", 9f))
                {
                    var sz = TextRenderer.MeasureText("v" + APP_VERSION, f);
                    TextRenderer.DrawText(g, "v" + APP_VERSION, f,
                        new Point((int)(cx - sz.Width / 2f), 194), Color.FromArgb(150, 150, 150));
                }
                return;
            }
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
                float logoW = 20 * dpiS, gap = 8 * dpiS;
                float x0 = (ClientSize.Width - (logoW + gap + sz.Width)) / 2f;
                DrawLogo(g, x0, BAR_H / 2f, 0.85f * dpiS);
                TextRenderer.DrawText(g, title, titleFont, new Point((int)(x0 + logoW + gap), (int)((BAR_H - sz.Height) / 2f)), INK);
            }
            if (ownedTf) titleFont.Dispose();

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

        /* THE BRAND MARK, straight from the kit's own pixels (the owner's Brand-Kit: immutable -
           never restyle, never recolour). v1.3.6 redrew the SVG vector-for-vector, but at strip
           size the six volume pills are ~1px each and GDI arcs turned them to mush - the mark
           read "off". The kit ships pre-rendered transparent marks for exactly this; drawing
           one with bicubic interpolation is pixel-identical to the official icons. s=1f draws
           the mark ~22px tall (the strip uses 0.85f*dpiS, the splash 4f). */
        internal static void DrawLogo(Graphics g, float x, float mid, float s)
        {
            Bitmap m = s > 1.5f ? MarkBig() : MarkSmall();
            float h = 22f * s;
            float w = h * (m.Width / (float)m.Height);
            g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
            g.DrawImage(m, x, mid - h / 2f, w, h);
        }

        /* The kit's transparent marks, embedded at build time (/res:mark-32.png,lc.mark32.png
           /res:mark-256.png,lc.mark256.png). GDI+ keeps the stream alive inside the Bitmap and
           an assembly resource stream lives for the process - so, like BrandFont, these are
           cached once and NEVER disposed. */
        static Bitmap _markSmall, _markBig;
        static Bitmap MarkSmall()
        {
            if (_markSmall == null) _markSmall = ResBitmap("lc.mark32.png");
            return _markSmall;
        }
        internal static Bitmap MarkBig()
        {
            if (_markBig == null) _markBig = ResBitmap("lc.mark256.png");
            return _markBig;
        }
    internal static Bitmap ResBitmap(string name)
        {
            var rs = System.Reflection.Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
            if (rs == null) throw new InvalidOperationException("missing embedded resource: " + name);
            return new Bitmap(rs);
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
                    var work = Screen.PrimaryScreen.WorkingArea;
                    string profile = Path.Combine(installed ? InstallDir : Path.GetTempPath(), "browser-profile");
                    Directory.CreateDirectory(profile);
                    /* THREE EMBEDDED TRIES, AND THE LAST RESORT IS NEVER THE DEFAULT BROWSER.
                       The owner's "it opens in Bing" was the old fallback: when the kiosk window
                       was slow to appear it handed the URL to Process.Start(url) - whatever
                       browser Windows felt like, on ITS OWN start page, which is Bing. Every
                       path from here shows OUR chart in OUR profile, or a clear message and
                       nothing at all. */
                    for (int attempt = 1; attempt <= 3; attempt++)
                    {
                        string exe = BrowserExe();
                        if (exe == null) break;
                        // A leftover kiosk from a previous run can still own the profile: the new
                        // launch then hands the URL to IT, and what appears can be the browser's
                        // own start page instead of the app. Sweep any browser process whose
                        // command line names OUR profile before starting. His own browsing never
                        // matches, so it is untouched.
                        KillStaleProfileBrowser(profile);
                        SeedProfilePreferences(profile, url, work);
                        var psi = new ProcessStartInfo
                        {
                            FileName = exe,
                            // KIOSK, not app mode: app mode draws Chromium's own caption INSIDE the
                            // window, and no style strip removes a client-drawn bar. Kiosk has none -
                            // the page is the whole window, so our strip is the only bar there is.
                            Arguments = "--kiosk \"" + url + "\" --user-data-dir=\"" + profile + "\"" +
                                " --no-first-run --no-default-browser-check --edge-kiosk-type=fullscreen" +
                                " --hide-crash-restore-bubble --disable-session-crashed-bubble --noerrdialogs" +
                                " --disable-features=msFirstRunExperience" +
                                " --window-size=" + (work.Width - 80) + "," + (work.Height - 80) +
                                " --window-position=-32000,-32000",
                            UseShellExecute = true
                        };
                        browser = Process.Start(psi);
                        /* Chromium may hand the URL to a DIFFERENT process and exit, so look for
                           our profile's window wherever it landed - not just this pid's. Cold
                           starts (Edge updating, first run of a profile) can take a while. */
                        IntPtr h = IntPtr.Zero;
                        for (int i = 0; i < 40 && h == IntPtr.Zero; i++)
                        {
                            Thread.Sleep(500);
                            h = FindOurWindow();
                        }
                        if (h == IntPtr.Zero) { log("embed try " + attempt + ": no window"); continue; }
                        // Hold the browser offscreen until the page has actually rendered - the
                        // splash covers the whole boot, and the chart appears fully formed (native
                        // -app feel). The page's <title> shows up once the HTML is in; then a beat
                        // for the first paint. THE TITLE IS ALSO THE GATE: a Chromium handoff that
                        // loses the URL opens the browser's OWN start page (the feed the owner read
                        // as Bing) inside OUR profile's window - and the old code adopted whatever
                        // window existed when this wait ran out, which is how that page became the
                        // "app". If the title never says liquidity, the window is not our chart:
                        // kill it, let the sweep clear the profile, and try the next attempt; the
                        // last resort below says so honestly and never adopts a stranger.
                        bool ours = false;
                        for (int i = 0; i < 100; i++)
                        {
                            var t2 = new StringBuilder(128);
                            GetWindowText(h, t2, 128);
                            if (t2.ToString().IndexOf("liquidity", StringComparison.OrdinalIgnoreCase) >= 0) { ours = true; break; }
                            Thread.Sleep(200);
                        }
                        if (!ours)
                        {
                            log("embed try " + attempt + ": window never showed our page");
                            KillStaleProfileBrowser(profile);
                            continue;
                        }
                        Thread.Sleep(1200);
                        IntPtr adopt = h;
                        BeginInvoke((Action)(() => Adopt(adopt)));
                        return;
                    }
                    NoBrowser("no edge/chrome kiosk after three tries");
                }
                catch (Exception ex) { NoBrowser("launch: " + ex.Message); }
            }) { IsBackground = true };
            t.Start();
        }

        /* THE PROFILE IS SEEDED BEFORE EVERY LAUNCH, while the sweep guarantees nothing owns it.
         *
         * The boot flash the owner reported ("Bing for a second on my second screen") is the
         * kiosk window's FIRST PAINT, before the app URL commits - and Chromium CLAMPS the
         * command line's off-screen -32000 position back onto the nearest monitor, so that
         * paint landed on his second screen wearing the profile's start page. Two seeds make
         * any early paint harmless: restore-on-startup points at OUR url, so a page that
         * paints ahead of the navigation is the chart and never a start page; and the saved
         * window placement is maximized on the PRIMARY work area, so a clamped window lands
         * where the app is about to live anyway. msFirstRunExperience dies on the command
         * line for the same reason - Edge's after-update start page is still a start page.
         * Preferences is hand-written JSON on purpose: this profile is ours alone (the site's
         * own state lives in Local Storage, a different directory), so overwriting it whole
         * on every launch is deterministic where a merge would be a bug farm. */
        void SeedProfilePreferences(string profile, string url, Rectangle work)
        {
            try
            {
                string dir = Path.Combine(profile, "Default");
                Directory.CreateDirectory(dir);
                string json =
                    "{\n" +
                    "  \"browser\": {\n" +
                    "    \"show_home_button\": false,\n" +
                    "    \"window_placement\": {\n" +
                    "      \"maximized\": true,\n" +
                    "      \"work_area_left\": " + work.Left + ", \"work_area_top\": " + work.Top + ",\n" +
                    "      \"work_area_right\": " + work.Right + ", \"work_area_bottom\": " + work.Bottom + ",\n" +
                    "      \"left\": " + work.Left + ", \"top\": " + work.Top + ",\n" +
                    "      \"right\": " + work.Right + ", \"bottom\": " + work.Bottom + "\n" +
                    "    }\n" +
                    "  },\n" +
                    "  \"homepage\": \"" + url + "\",\n" +
                    "  \"homepage_is_newtabpage\": false,\n" +
                    "  \"profile\": { \"exit_type\": \"Normal\", \"exited_cleanly\": true },\n" +
                    "  \"session\": { \"restore_on_startup\": 4, \"startup_urls\": [ \"" + url + "\" ] }\n" +
                    "}\n";
                File.WriteAllText(Path.Combine(dir, "Preferences"), json);
                log("profile seeded: startup " + url);
            }
            catch (Exception ex) { log("seed: " + ex.Message); }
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
                        int pid = Convert.ToInt32((uint)o["ProcessId"]);
                        try
                        {
                            // Process.Kill, not a "taskkill /F" command line: the same result,
                            // but the launcher stops resembling the command-line killers that
                            // antivirus heuristics are trained to distrust.
                            Process.GetProcessById(pid).Kill();
                            log("stale sweep: killed " + pid);
                        }
                        catch { }
                    }
                }
                Thread.Sleep(1200);
                /* A killed browser takes seconds to FULLY exit, and a launch that arrives while the
                   old one still owns the profile is swallowed by it - the command line is handed to
                   a dying process, the URL is lost, and what opens instead is the browser's own
                   start page. Wait until NOTHING carries our profile before the caller relaunches. */
                for (int i = 0; i < 16 && ProfileInUse(profile); i++) Thread.Sleep(500);
            }
            catch (Exception ex) { log("stale sweep: " + ex.Message); }
        }

        /* Is any browser process still running with OUR profile? The sweep's exit condition. */
        bool ProfileInUse(string profile)
        {
            try
            {
                using (var q = new System.Management.ManagementObjectSearcher(
                    "SELECT CommandLine FROM Win32_Process WHERE Name='msedge.exe' OR Name='chrome.exe'"))
                    foreach (var o in q.Get())
                        if (((o["CommandLine"] as string) ?? "").IndexOf(profile, StringComparison.OrdinalIgnoreCase) >= 0)
                            return true;
            }
            catch { }
            return false;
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

        /* OUR kiosk window, whoever owns it now: Chromium hands a launch to an existing process
           and exits, so the window can belong to a pid we never saw. Enumerate the browser
           processes carrying OUR profile and match a visible top-level window against any of
           them, preferring the one whose page title says liquidity. */
        IntPtr FindOurWindow()
        {
            var pids = new System.Collections.Generic.List<uint>();
            try
            {
                using (var q = new System.Management.ManagementObjectSearcher(
                    "SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name='msedge.exe' OR Name='chrome.exe'"))
                    foreach (var o in q.Get())
                    {
                        string cl = (o["CommandLine"] as string) ?? "";
                        if (cl.IndexOf("browser-profile", StringComparison.OrdinalIgnoreCase) >= 0)
                            pids.Add((uint)o["ProcessId"]);
                    }
            }
            catch { }
            IntPtr[] best = new IntPtr[] { IntPtr.Zero }, plain = new IntPtr[] { IntPtr.Zero };
            EnumWindows(delegate(IntPtr h, IntPtr l)
            {
                uint p;
                GetWindowThreadProcessId(h, out p);
                if (!pids.Contains(p) || !IsWindowVisible(h)) return true;
                var sb = new StringBuilder(64);
                GetClassName(h, sb, 64);
                if (sb.ToString() != "Chrome_WidgetWin_1") return true;
                var tb = new StringBuilder(128);
                GetWindowText(h, tb, 128);
                if (tb.ToString().IndexOf("liquidity", StringComparison.OrdinalIgnoreCase) >= 0) best[0] = h;
                else if (plain[0] == IntPtr.Zero) plain[0] = h;
                return best[0] == IntPtr.Zero;
            }, IntPtr.Zero);
            return best[0] != IntPtr.Zero ? best[0] : plain[0];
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
                // THE MORPH: the loading box grows into the app frame now that the chart is
                // actually here - the swap reads as one continuous launch, splash to software.
                var work = Screen.PrimaryScreen.WorkingArea;
                Bounds = new Rectangle(work.X + (work.Width - 1600) / 2,
                    work.Y + (work.Height - 900) / 2, 1600, 900);
                if (marquee != null) marquee.Visible = false;
                PlaceChild();
                /* THE KEYS (owner: "won't let me type in the software - the tick size and the
                   settings search both ignore the keyboard"): a cross-process WS_CHILD can
                   never be given the OS focus - keystrokes kept landing in this form, which
                   has nowhere to put them, while clicks (routed by position) worked. Merge
                   the two threads' input queues so the browser CAN hold focus, then hand it
                   over; anything that still lands here is forwarded by WndProc below, so not
                   one keystroke is lost whichever way Windows rules. */
                try
                {
                    uint mine = GetCurrentThreadId();
                    uint pidDummy;
                    uint theirs = GetWindowThreadProcessId(h, out pidDummy);
                    if (theirs != 0 && theirs != mine) AttachThreadInput(mine, theirs, true);
                    SetFocus(h);
                }
                catch (Exception ex) { log("focus: " + ex.Message); }
                Invalidate();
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

        /* THE KEYS, PART TWO. While the chart holds the OS focus this form sees nothing; if
         * focus ever falls back here - queue attach refused, an alt-tab back, Windows reset -
         * a keydown would simply vanish, and that vanish is exactly what the owner reported.
         * So every key message that arrives is posted to the chart instead. KEYDOWN/KEYUP and
         * the SYS pair only: forwarding WM_CHAR too would double-type, because the browser
         * translates its own characters from the keydowns it receives. Alt+F4 stays native -
         * it belongs to this frame's close, not to the page. */
        const int WM_KEYDOWN = 0x0100, WM_KEYUP = 0x0101, WM_SYSKEYDOWN = 0x0104, WM_SYSKEYUP = 0x0105;
        const int VK_F4 = 0x73;
        protected override void WndProc(ref Message m)
        {
            if (child != IntPtr.Zero &&
                (m.Msg == WM_KEYDOWN || m.Msg == WM_KEYUP || m.Msg == WM_SYSKEYDOWN || m.Msg == WM_SYSKEYUP) &&
                !(m.Msg == WM_SYSKEYDOWN && m.WParam.ToInt64() == VK_F4))
            {
                PostMessage(child, m.Msg, m.WParam, m.LParam);
                return;
            }
            base.WndProc(ref m);
        }

        /* The one thing this path will never do again is hand the URL to the default browser:
            that window is the owner's own browser on its own start page - which is exactly the
            Bing he kept seeing. A clear native message and a clean close instead; relaunching
            is one click. */
        void NoBrowser(string why)
        {
            log("frame fallback: " + why);
            try
            {
                BeginInvoke((Action)(() =>
                {
                    try
                    {
                        MessageBox.Show("Liquidity Charts needs Microsoft Edge or Google Chrome to show the chart, " +
                            "and the embedded browser did not start.\r\n\r\n" +
                            "Check that Edge or Chrome is installed, then start Liquidity Charts again.",
                            "Liquidity Charts", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    }
                    catch { }
                    Close();
                }));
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

