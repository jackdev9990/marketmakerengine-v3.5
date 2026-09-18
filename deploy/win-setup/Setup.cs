/* LiquidityCharts for Windows - setup + launcher + self-updater in one small exe.
 *
 * BUILD (local dev box):
 *   deploy\win-setup\build.cmd          <- bump APP_VERSION below FIRST, then build. Prints the
 *                                          SHA-256 to paste into deploy/site/index.html and
 *                                          writes version.txt next to the exe.
 *   Upload together: LiquidityCharts-Setup.exe + version.txt -> /opt/liquiditycharts/site/dl/
 *
 * WHAT IT DOES
 *   First run ("setup"): copies itself to %LOCALAPPDATA%\LiquidityCharts\LiquidityCharts.exe,
 *                        puts LiquidityCharts + Uninstall shortcuts on the Desktop and in the
 *                        Start Menu, registers a proper Add/Remove Programs entry, then
 *                        launches the app.
 *   Later runs:          checks dl/version.txt on the site and silently swaps itself if the
 *                        site is newer (the launcher is tiny, so updating costs nothing) -
 *                        the CHART itself always comes fresh from the site anyway.
 *   --version:           shows the version.
 *   --uninstall:         confirms, removes shortcuts + the install folder + the ARP entry.
 *
 * THE APP WINDOW is the site running in Edge or Chrome's app mode - a chromeless window of its
 * own, its own taskbar entry, its own icon: what a desktop app IS, minus bundling a browser.
 * APP_HOST below is the one line to change if the domain ever moves (deploy/DOMAIN-SWAP.md).
 */
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Threading;

[assembly: AssemblyTitle("Liquidity Charts")]
[assembly: AssemblyProduct("Liquidity Charts")]
[assembly: AssemblyDescription("Footprint orderflow charts - installer and launcher")]
[assembly: AssemblyCompany("Liquidity Charts")]
[assembly: AssemblyCopyright("Copyright (C) 2026 Liquidity Charts")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

class Setup
{
    // THE ONE LINE to edit when the domain changes. The launcher probes this host first and
    // falls back to the plain domain's /chart.html so an un-propagated DNS move never dead-ends.
    const string APP_HOST = "app.liquiditycharts.xyz";
    const string APP_URL = "https://" + APP_HOST + "/";
    const string FALLBACK_URL = "https://liquiditycharts.xyz/chart.html";

    // Release plumbing: bump APP_VERSION, run build.cmd, upload the exe + version.txt together.
    public const string APP_VERSION = "1.0.0";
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

            if (args.Length > 0 && args[0] == "--uninstall") return Uninstall();
            if (args.Length > 0 && args[0] == "--version")
            {
                System.Windows.Forms.MessageBox.Show("Liquidity Charts " + APP_VERSION,
                    "Liquidity Charts", System.Windows.Forms.MessageBoxButtons.OK,
                    System.Windows.Forms.MessageBoxIcon.Information);
                return 0;
            }

            bool firstRun = !File.Exists(InstalledExe);
            string self = Assembly.GetExecutingAssembly().Location;
            bool runningInstalled = self.Equals(InstalledExe, StringComparison.OrdinalIgnoreCase);

            if (firstRun && !runningInstalled)
            {
                Directory.CreateDirectory(InstallDir);
                File.Copy(self, InstalledExe, true);
                Shortcut(Path.Combine(Desktop(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                Shortcut(Path.Combine(Menu(), "LiquidityCharts.lnk"), InstalledExe, InstallDir, false);
                Shortcut(Path.Combine(Menu(), "Uninstall LiquidityCharts.lnk"), InstalledExe, InstallDir, true);
                RegisterArp();
                System.Windows.Forms.MessageBox.Show(
                    "Liquidity Charts is installed.\n\nA shortcut is on your desktop and in the Start menu.",
                    "Liquidity Charts", System.Windows.Forms.MessageBoxButtons.OK,
                    System.Windows.Forms.MessageBoxIcon.Information);
            }
            else if (!firstRun && runningInstalled)
            {
                CleanOld();                       // sweep a .old the previous update could not delete
            }

            bool updatePending = runningInstalled && !firstRun && SiteIsNewer();
            Launch();
            if (updatePending) SwapInNewVersion();  // after Launch: the browser window is already up
            return 0;
        }
        catch (Exception ex)
        {
            System.Windows.Forms.MessageBox.Show(ex.Message, "Liquidity Charts",
                System.Windows.Forms.MessageBoxButtons.OK, System.Windows.Forms.MessageBoxIcon.Error);
            return 1;
        }
    }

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

    // ---- self-update ---------------------------------------------------------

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

    // ---- install bookkeeping -------------------------------------------------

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
        var r = System.Windows.Forms.MessageBox.Show(
            "Remove Liquidity Charts and its shortcuts?", "Uninstall Liquidity Charts",
            System.Windows.Forms.MessageBoxButtons.YesNo, System.Windows.Forms.MessageBoxIcon.Question);
        if (r != System.Windows.Forms.DialogResult.Yes) return 0;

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
