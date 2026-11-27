$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class WindowInspection {
    private delegate bool EnumProc(IntPtr h, IntPtr state);
    [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc callback, IntPtr state);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int index);
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint command);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    public static IntPtr FindWindow(int processId) {
        IntPtr found = IntPtr.Zero;
        EnumWindows(delegate(IntPtr h, IntPtr state) {
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            if (pid == processId && IsWindowVisible(h)) { found = h; return false; }
            return true;
        }, IntPtr.Zero);
        return found;
    }
}
public sealed class CoverWindow : System.Windows.Forms.Form {
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int height, uint flags);
    public CoverWindow() {
        ClientSize = new System.Drawing.Size(1120, 740);
        StartPosition = System.Windows.Forms.FormStartPosition.CenterScreen;
        FormBorderStyle = System.Windows.Forms.FormBorderStyle.None;
        ShowInTaskbar = false;
        BackColor = System.Drawing.Color.Magenta;
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override System.Windows.Forms.CreateParams CreateParams {
        get { var p = base.CreateParams; p.ExStyle |= 0x08000080; return p; }
    }
    protected override void OnShown(EventArgs e) {
        base.OnShown(e);
        SetWindowPos(Handle, new IntPtr(1), 0, 0, 0, 0, 0x0013);
    }
}
'@

$appDirectory = Split-Path $PSScriptRoot -Parent
$outputFile = Join-Path $appDirectory 'shots/now.png'
$stdoutFile = Join-Path $appDirectory 'shots/window-test.stdout.log'
$stderrFile = Join-Path $appDirectory 'shots/window-test.stderr.log'
New-Item -ItemType Directory -Path (Split-Path $outputFile) -Force | Out-Null
if (Test-Path -LiteralPath $outputFile) { Remove-Item -LiteralPath $outputFile }

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
$listener.Start()
$env:PORT = [string]$listener.LocalEndpoint.Port
$listener.Stop()
$env:HOST = '127.0.0.1'
$env:NODE_ENV = 'production'
# The automated session may have no other windows. This passive cover also opens
# at the bottom, without activation, then the capture must open behind it.
$cover = [CoverWindow]::new()
$cover.Show()
[System.Windows.Forms.Application]::DoEvents()
$started = Get-Date
$process = Start-Process -FilePath (Join-Path $appDirectory 'Build/comerium-acesso.exe') `
    -ArgumentList @('--screenshot', ('"' + $outputFile + '"')) `
    -WindowStyle Hidden -PassThru -RedirectStandardOutput $stdoutFile -RedirectStandardError $stderrFile
$null = $process.Handle # Retain the process handle so ExitCode survives exit on PowerShell 5.
$observed = $false
$covered = $false
$foregroundWasUnchanged = $true
$foreground = [WindowInspection]::GetForegroundWindow()
try {
    while (-not $process.HasExited) {
        [System.Windows.Forms.Application]::DoEvents()
        if (((Get-Date) - $started).TotalSeconds -gt 35) { throw 'Capture did not exit in time.' }
        $windows = Get-Process -Name 'comerium-status' -ErrorAction SilentlyContinue |
            Where-Object { $_.StartTime -ge $started }
        foreach ($windowProcess in $windows) {
            $windowProcess.Refresh()
            $handle = [WindowInspection]::FindWindow($windowProcess.Id)
            if ($null -eq $handle -or $handle -eq [IntPtr]::Zero -or -not [WindowInspection]::IsWindowVisible($handle)) { continue }
            $observed = $true
            if (([WindowInspection]::GetWindowLong($handle, -20) -band 0x08000000) -eq 0) {
                throw 'Screenshot window lacks WS_EX_NOACTIVATE.'
            }
            if ([WindowInspection]::GetForegroundWindow() -eq $handle) { throw 'Screenshot took focus.' }
            if ([WindowInspection]::GetForegroundWindow() -ne $foreground) { $foregroundWasUnchanged = $false }
            $above = [WindowInspection]::GetWindow($handle, 3)
            while ($above -ne [IntPtr]::Zero) {
                if ([WindowInspection]::IsWindowVisible($above)) { $covered = $true; break }
                $above = [WindowInspection]::GetWindow($above, 3)
            }
        }
        Start-Sleep -Milliseconds 30
        $process.Refresh()
    }
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw (Get-Content $stderrFile -Raw) }
    if (-not $observed) { throw 'No visible native status window was observed.' }
    if (-not $covered) { throw 'Capture window was not behind another visible window.' }
    $bitmap = [System.Drawing.Bitmap]::new($outputFile)
    try {
        if ($bitmap.Width -ne 1120 -or $bitmap.Height -ne 740) { throw 'Unexpected PNG dimensions.' }
        $colors = [System.Collections.Generic.HashSet[int]]::new()
        for ($y = 0; $y -lt $bitmap.Height; $y += 4) {
            for ($x = 0; $x -lt $bitmap.Width; $x += 4) {
                $null = $colors.Add($bitmap.GetPixel($x, $y).ToArgb())
            }
        }
        if ($colors.Count -lt 100) { throw 'PNG appears blank or lacks rendered text.' }
        if ($bitmap.GetPixel(500, 300).ToArgb() -eq [System.Drawing.Color]::Magenta.ToArgb()) { throw 'PNG captured the covering window.' }
        Write-Output "PASS: 1120x740 PNG, $($colors.Count) sampled colors; window visible, behind other windows, never focused. Foreground unchanged: $foregroundWasUnchanged."
    } finally { $bitmap.Dispose() }
    Get-Content $stdoutFile | Select-Object -Last 1
} finally {
    if (-not $process.HasExited) { Stop-Process -Id $process.Id }
    $process.Dispose()
    $cover.Dispose()
}
