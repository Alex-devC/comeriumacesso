using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Windows.Forms;

// A real, continuously painted Windows status view of the running API.
// DrawToBitmap captures this same client view even when other windows cover it.
internal sealed class StatusWindow : Form
{
    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr window, IntPtr after,
        int x, int y, int width, int height, uint flags);

    private readonly Timer timer = new Timer();
    private readonly string output;
    private readonly string url;
    private readonly Process parent;
    private readonly Probe live;
    private readonly Probe ready;
    private readonly Stopwatch elapsed = Stopwatch.StartNew();
    private int frames;
    private bool saving;
    private bool saved;
    public int ExitCode { get { return saved ? 0 : 1; } }

    private sealed class Probe
    {
        public string Body;
        public int Status;
        public long Milliseconds;
    }

    private static Probe ReadEndpoint(string endpoint)
    {
        var watch = Stopwatch.StartNew();
        var request = (HttpWebRequest)WebRequest.Create(endpoint);
        request.Proxy = null;
        // Readiness may legitimately return HTTP 503 while the database is offline.
        request.Timeout = 125000;
        request.ReadWriteTimeout = 125000;
        HttpWebResponse result;
        try { result = (HttpWebResponse)request.GetResponse(); }
        catch (WebException error)
        {
            result = error.Response as HttpWebResponse;
            if (result == null) throw;
        }
        using (var response = result)
        using (var reader = new StreamReader(response.GetResponseStream()))
        {
            return new Probe { Body = reader.ReadToEnd(),
                Status = (int)response.StatusCode, Milliseconds = watch.ElapsedMilliseconds };
        }
    }

    public StatusWindow(string file, string baseUrl, int parentId)
    {
        output = Path.GetFullPath(file);
        url = baseUrl;
        parent = Process.GetProcessById(parentId);
        live = ReadEndpoint(url + "/health");
        ready = ReadEndpoint(url + "/health/ready");
        Text = "COMERIUM ACESSO - Status da API";
        ClientSize = new Size(1120, 740);
        AutoScaleMode = AutoScaleMode.None;
        FormBorderStyle = FormBorderStyle.None;
        MaximizeBox = false;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.CenterScreen;
        DoubleBuffered = true;
        SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint |
            ControlStyles.OptimizedDoubleBuffer, true);
        timer.Interval = 16;
        timer.Tick += delegate {
            if (parent.HasExited || elapsed.Elapsed.TotalSeconds > 25) { Close(); return; }
            // Paint synchronously on every tick, even while covered or unfocused.
            Invalidate();
            Update();
            if (frames >= 120 && !saving)
            {
                saving = true;
                try
                {
                    using (var bitmap = new Bitmap(ClientSize.Width, ClientSize.Height))
                    {
                        DrawToBitmap(bitmap, ClientRectangle);
                        bitmap.Save(output, ImageFormat.Png);
                    }
                    saved = true;
                    Console.WriteLine("Screenshot saved after " + frames + " paint frames: " + output);
                }
                catch (Exception error) { Console.Error.WriteLine("PNG capture failed: " + error.Message); }
                Close();
            }
        };
    }

    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams
    {
        get
        {
            var value = base.CreateParams;
            value.ExStyle |= 0x08000000 | 0x00000080; // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
            return value;
        }
    }
    protected override void WndProc(ref Message message)
    {
        if (message.Msg == 0x0021) { message.Result = new IntPtr(3); return; } // MA_NOACTIVATE
        base.WndProc(ref message);
    }
    protected override void OnShown(EventArgs args)
    {
        base.OnShown(args);
        // HWND_BOTTOM, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE. Never lower on other OSes.
        if (!SetWindowPos(Handle, new IntPtr(1), 0, 0, 0, 0, 0x0013))
            throw new InvalidOperationException("Could not place the screenshot window behind other windows.");
        timer.Start();
    }
    protected override void OnFormClosed(FormClosedEventArgs args)
    {
        timer.Dispose();
        parent.Dispose();
        base.OnFormClosed(args);
    }

    private static Color Ink = Color.FromArgb(26, 43, 62);
    private static Color Muted = Color.FromArgb(106, 122, 140);
    private static Color Green = Color.FromArgb(21, 137, 104);
    private static void Fill(Graphics g, Color color, float x, float y, float width, float height)
    {
        using (var brush = new SolidBrush(color)) g.FillRectangle(brush, x, y, width, height);
    }
    private static void Label(Graphics g, string text, float x, float y, float size, Color color, bool bold)
    {
        using (var font = new Font("Segoe UI", size, bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel))
        using (var brush = new SolidBrush(color)) g.DrawString(text, font, brush, x, y);
    }
    private static void Dot(Graphics g, float x, float y, Color? color = null)
    {
        using (var brush = new SolidBrush(color ?? Green)) g.FillEllipse(brush, x, y, 8, 8);
    }
    private static void Endpoint(Graphics g, string route, string caption, Probe probe, int y)
    {
        Fill(g, Color.White, 264, y, 816, 126);
        Fill(g, Color.FromArgb(231, 246, 240), 284, y + 20, 56, 27);
        Label(g, "GET", 296, y + 25, 13, Green, true);
        Label(g, route, 354, y + 22, 19, Ink, true);
        Label(g, caption, 285, y + 59, 14, Muted, false);
        using (var font = new Font("Segoe UI", 11, FontStyle.Regular, GraphicsUnit.Pixel))
        using (var brush = new SolidBrush(Ink))
            g.DrawString(probe.Body, font, brush, new RectangleF(285, y + 80, 770, 42));
        var statusColor = probe.Status < 400 ? Green : Color.FromArgb(182, 58, 47);
        Dot(g, 933, y + 29, statusColor);
        Label(g, "HTTP " + probe.Status, 949, y + 23, 14, statusColor, true);
        Label(g, probe.Milliseconds + " ms", 972, y + 63, 14, Muted, false);
    }
    protected override void OnPaint(PaintEventArgs args)
    {
        base.OnPaint(args);
        var g = args.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
        g.Clear(Color.FromArgb(244, 247, 250));
        Fill(g, Color.FromArgb(18, 35, 53), 0, 0, 224, 740);
        Fill(g, Color.FromArgb(41, 188, 151), 28, 35, 34, 34);
        Label(g, "C", 36, 35, 26, Color.White, true);
        Label(g, "COMERIUM", 74, 34, 18, Color.White, true);
        Label(g, "ACESSO", 75, 57, 11, Color.FromArgb(148, 170, 189), false);
        Label(g, "MONITORAMENTO", 28, 127, 11, Color.FromArgb(148, 170, 189), true);
        Fill(g, Color.FromArgb(32, 61, 78), 16, 157, 192, 47);
        Fill(g, Color.FromArgb(41, 188, 151), 16, 157, 3, 47);
        Label(g, "Status da API", 39, 171, 15, Color.White, true);
        Label(g, "API / ETAPA 02", 28, 655, 12, Color.FromArgb(148, 170, 189), true);
        Label(g, "Estrutura e saude do servico", 28, 680, 11, Color.FromArgb(148, 170, 189), false);
        Fill(g, Color.White, 224, 0, 896, 81);
        Label(g, "COMERIUM ACESSO  /  API", 264, 30, 14, Muted, true);
        Dot(g, 959, 36);
        Label(g, "Em execucao", 978, 29, 14, Green, true);
        Label(g, "Status da API", 260, 111, 32, Ink, true);
        Label(g, "Disponibilidade e prontidao do servico.", 264, 158, 16, Muted, false);
        Fill(g, Color.White, 264, 210, 816, 119);
        Fill(g, Color.FromArgb(41, 188, 151), 264, 210, 4, 119);
        Label(g, "SERVICO ONLINE", 287, 230, 12, Green, true);
        Label(g, url, 285, 255, 25, Ink, true);
        Label(g, "Respostas obtidas diretamente dos endpoints tecnicos.", 287, 296, 14, Muted, false);
        Label(g, "ENDPOINTS DE SAUDE", 264, 354, 12, Muted, true);
        Endpoint(g, "/health", "Verifica se a API esta funcionando.", live, 383);
        Endpoint(g, "/health/ready", "Verifica se a API esta pronta para receber requisicoes.", ready, 525);
        Label(g, "HTTP API  /  NestJS + TypeScript", 264, 685, 13, Muted, false);
        Dot(g, 918, 691);
        Label(g, "Conexao local", 934, 684, 13, Green, false);
        frames++;
    }

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            if (args.Length != 3) return 2;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var form = new StatusWindow(args[0], args[1], int.Parse(args[2])))
            {
                Application.Run(form);
                return form.ExitCode;
            }
        }
        catch (Exception error)
        {
            Console.Error.WriteLine("Status window failed: " + error.Message);
            return 1;
        }
    }
}
