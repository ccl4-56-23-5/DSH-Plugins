using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Windows.Forms;

internal sealed class LanzouLogin : Form
{
    private const string LoginUrl = "https://accounts.woozooo.com/accounts.php?action=login&ref=pc.woozooo.com";
    private const string DiskUrl = "https://pc.woozooo.com/mydisk.php?item=files&action=index";
    private static readonly string[] CookieNames = { "ylogin", "phpdisk_info", "PHPSESSID", "acw_sc__v2" };

    private readonly string profile;
    private readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill };
    private readonly Label status = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleLeft };
    private readonly Timer poll = new Timer { Interval = 800 };
    private bool reading;
    private bool ready;
    private int exitCode = 2;

    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length != 1 || !Path.IsPathRooted(args[0]) || !Directory.Exists(args[0])) return 3;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var window = new LanzouLogin(args[0]))
        {
            Application.Run(window);
            return window.exitCode;
        }
    }

    private LanzouLogin(string profile)
    {
        this.profile = profile;
        Text = "蓝奏云官网登录";
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(840, 660);
        MinimumSize = new Size(530, 420);
        AutoScaleMode = AutoScaleMode.Dpi;
        var bar = new Panel { Dock = DockStyle.Bottom, Height = 43, Padding = new Padding(14, 7, 10, 7) };
        var reload = new Button { Text = "刷新", Dock = DockStyle.Right, Width = 74, Enabled = false };
        reload.Click += delegate { if (web.CoreWebView2 != null) web.CoreWebView2.Reload(); };
        status.Text = "正在加载蓝奏云官网…";
        bar.Controls.Add(status);
        bar.Controls.Add(reload);
        Controls.Add(web);
        Controls.Add(bar);
        Shown += async delegate
        {
            try
            {
                var environment = await CoreWebView2Environment.CreateAsync(null, profile);
                var options = environment.CreateCoreWebView2ControllerOptions();
                options.IsInPrivateModeEnabled = true;
                await web.EnsureCoreWebView2Async(environment, options);
                var core = web.CoreWebView2;
                core.Settings.IsWebMessageEnabled = false;
                core.Settings.AreHostObjectsAllowed = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Profile.IsPasswordAutosaveEnabled = false;
                core.Profile.IsGeneralAutofillEnabled = false;
                core.PermissionRequested += (_, args) => args.State = CoreWebView2PermissionState.Deny;
                core.DownloadStarting += (_, args) => args.Cancel = true;
                core.NavigationStarting += (_, args) =>
                {
                    if (!Allowed(args.Uri)) args.Cancel = true;
                };
                core.NewWindowRequested += (_, args) =>
                {
                    args.Handled = true;
                    if (Allowed(args.Uri)) core.Navigate(args.Uri);
                };
                core.NavigationCompleted += (_, args) =>
                {
                    if (IsDisposed) return;
                    if (!args.IsSuccess)
                    {
                        status.Text = "网页加载未完成，可点击刷新。";
                        return;
                    }
                    if (!ready)
                    {
                        ready = true;
                        Console.WriteLine("ready");
                    }
                    status.Text = "请在官网输入账号和密码，按页面要求完成验证。";
                };
                poll.Tick += CheckSession;
                poll.Start();
                reload.Enabled = true;
                core.Navigate(LoginUrl);
            }
            catch
            {
                if (IsDisposed) return;
                exitCode = 3;
                Close();
            }
        };
    }

    private static bool Allowed(string address)
    {
        Uri uri;
        return Uri.TryCreate(address, UriKind.Absolute, out uri) && uri.Scheme == Uri.UriSchemeHttps &&
            uri.IsDefaultPort && String.IsNullOrEmpty(uri.UserInfo) &&
            (uri.Host == "accounts.woozooo.com" || uri.Host == "pc.woozooo.com");
    }

    private async void CheckSession(object sender, EventArgs args)
    {
        if (reading || web.Source == null || web.Source.Host != "pc.woozooo.com") return;
        reading = true;
        try
        {
            var cookies = await web.CoreWebView2.CookieManager.GetCookiesAsync(DiskUrl);
            if (IsDisposed) return;
            var selected = CookieNames.Select(name => cookies
                .Where(cookie => cookie.Name == name && !String.IsNullOrEmpty(cookie.Value) && cookie.Value.IndexOfAny(new[] { '\r', '\n', ';' }) < 0)
                .OrderByDescending(cookie => cookie.Path.Length)
                .ThenByDescending(cookie => cookie.Domain == "pc.woozooo.com")
                .FirstOrDefault()).ToArray();
            if (selected[0] == null || selected[1] == null) return;
            var header = String.Join("; ", selected.Where(cookie => cookie != null).Select(cookie => cookie.Name + "=" + cookie.Value));
            if (header.Length > 8192) return;
            Console.WriteLine("session " + header);
            Console.Out.Flush();
            exitCode = 0;
            Close();
        }
        catch
        {
            if (!IsDisposed) status.Text = "暂时无法读取会话，请刷新网页。";
        }
        finally
        {
            reading = false;
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) poll.Dispose();
        base.Dispose(disposing);
    }
}
