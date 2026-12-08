using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Diagnostics;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using System.Drawing;

[assembly: AssemblyTitle("小毕错题本")]
[assembly: AssemblyProduct("小毕错题本")]
[assembly: AssemblyDescription("Windows 本地错题整理与复习")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Xiaobi {
    const string Name = "小毕错题本";
    static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "XiaobiNotebook");
    static bool silent;
    static Form window;
    static Label status;
    static ProgressBar bar;

    [STAThread] static int Main(string[] args) {
        silent = Array.IndexOf(args, "--no-browser") >= 0;
        try {
            bool project = Array.IndexOf(args, "--project") >= 0;
            string here = AppDomain.CurrentDomain.BaseDirectory;
            // A portable destination can also be used for acceptance testing.
            int d = Array.IndexOf(args, "--directory");
            string home = d < 0 ? Home : Path.GetFullPath(args[d+1]);
            string data = project ? Path.GetFullPath(Path.Combine(here, "..", "本地服务数据")) : Path.Combine(home, "data");
            if (!Environment.Is64BitOperatingSystem) throw new Exception("此部署包需要 64 位 Windows。");
            string mutexKey;
            using (var hash = SHA256.Create())
                mutexKey = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(Path.GetFullPath(data).ToUpperInvariant()))).Replace("-", "");
            Application.EnableVisualStyles();
            using (var mutex = new Mutex(false, @"Local\Xiaobi-" + mutexKey)) {
                bool locked = false;
                try {
                    try { locked = mutex.WaitOne(TimeSpan.FromMinutes(4)); }
                    catch (AbandonedMutexException) { locked = true; }
                    if (!locked) throw new Exception("另一次部署仍在运行。请稍后重新打开。");
#if INSTALLER
                    ShowProgress();
                    here = Install(home);
#endif
                    string url = StartServer(here, data);
#if INSTALLER
                    if (!silent && d < 0) CreateShortcut(here);
#endif
                    if (window != null) window.Close();
                    if (!silent) Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                } finally { if (locked) mutex.ReleaseMutex(); }
            }
            return 0;
        } catch (Exception ex) {
            if (!silent) MessageBox.Show(ex.Message, Name, MessageBoxButtons.OK, MessageBoxIcon.Error);
            else Console.Error.WriteLine(ex.Message);
            return 1;
        }
    }

    static void ShowProgress() {
        if (silent) return;
        window = new Form {Text=Name, Width=420, Height=130, StartPosition=FormStartPosition.CenterScreen,
            FormBorderStyle=FormBorderStyle.FixedDialog, ControlBox=false, Font=SystemFonts.MessageBoxFont};
        status = new Label {Left=20, Top=14, Width=365, Text="正在准备本地服务…"};
        bar = new ProgressBar {Left=20, Top=46, Width=365, Height=12, Maximum=100};
        window.Controls.Add(status); window.Controls.Add(bar); window.Show(); Application.DoEvents();
    }
    static void Progress(string message, int percent) {
        if (window==null) return;
        status.Text=message; bar.Value=percent; Application.DoEvents();
    }

#if INSTALLER
    static string Install(string home) {
        string releases = Path.Combine(home, "versions");
        string target = Path.Combine(releases, Build.Id);
        string marker = Path.Combine(target, "installed.ok");
        if (File.Exists(marker) && File.ReadAllText(marker) == Build.Id) return target;
        Directory.CreateDirectory(releases);
        string staging = Path.Combine(releases, "t-" + Guid.NewGuid().ToString("N").Substring(0,12));
        Directory.CreateDirectory(staging);
        try {
        using (var raw = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
        using (var zip = new ZipArchive(raw, ZipArchiveMode.Read)) {
            int index = 0, last = -1;
            foreach (var entry in zip.Entries) {
                string file = Path.GetFullPath(Path.Combine(staging, entry.FullName.Replace('/', Path.DirectorySeparatorChar)));
                if (!file.StartsWith(staging + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("部署包路径无效。");
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                using (var input = entry.Open())
                using (var output = new FileStream(file, FileMode.CreateNew, FileAccess.Write))
                    input.CopyTo(output);
                int percent = ++index * 90 / zip.Entries.Count;
                if (percent != last) { Progress("正在安装小毕错题本… " + percent + "%", percent); last = percent; }
            }
        }
        File.WriteAllText(Path.Combine(staging,"installed.ok"),Build.Id);
        Directory.Move(staging, target);
        return target;
        } finally {
            if (Directory.Exists(staging) && Path.GetDirectoryName(Path.GetFullPath(staging)) == releases)
                Directory.Delete(staging, true);
        }
    }
    static void CreateShortcut(string app) {
        string desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
        if (String.IsNullOrEmpty(desktop) || !Directory.Exists(desktop)) return;
        try {
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
            dynamic link = shell.CreateShortcut(Path.Combine(desktop, Name + ".lnk"));
            link.TargetPath = Path.Combine(app, Name + ".exe"); link.WorkingDirectory = app;
            link.Description = "打开本机的小毕错题本"; link.Save();
        } catch (System.Runtime.InteropServices.COMException) { /* Managed desktops may block shortcuts. */ }
    }
#endif

    static string ReadLocal(string url) {
        try {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.Proxy=null; req.Timeout=1200; req.ReadWriteTimeout=1200; req.AllowAutoRedirect=false;
            using (var response = req.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream())) return reader.ReadToEnd();
        } catch (WebException) { return ""; }
    }
    static bool Ready(int port) {
        string root="http://127.0.0.1:"+port;
        return ReadLocal(root+"/api/health").Contains("\"status\":\"ok\"")
            && ReadLocal(root+"/manifest.webmanifest").Contains("\"name\":\"小毕错题本\"");
    }
    static int ChoosePort() {
        for (int p=39318;p<=39418;p++) {
            var tcp=new TcpListener(IPAddress.Loopback,p);
            try {tcp.ExclusiveAddressUse=true; tcp.Start(); return p;}
            catch(SocketException) {} finally {tcp.Stop();}
        }
        throw new IOException("本地服务端口均被占用。请关闭多余的错题本实例后重试。");
    }
    static string BrowserUrl(string data,int port) {
        string url="http://127.0.0.1:"+port;
        string token=Path.Combine(data,"config","setup-token");
        return File.Exists(token) ? url+"/initialize?token="+Uri.EscapeDataString(File.ReadAllText(token).Trim()) : url+"/";
    }
    static string StartServer(string app,string data) {
        Progress("正在启动本地服务…",95);
        Directory.CreateDirectory(data);
        string state=Path.Combine(data,"xiaobi-instance.txt");
        if(File.Exists(state)) {
            string[] old=File.ReadAllLines(state);
            int pid,port; long ticks;
            if(old.Length==3 && Int32.TryParse(old[0],out pid) && Int64.TryParse(old[1],out ticks) && Int32.TryParse(old[2],out port)) {
                Process prev=null;
                try { prev=Process.GetProcessById(pid); } catch(ArgumentException){}
                if(prev!=null && !prev.HasExited && prev.StartTime.ToUniversalTime().Ticks==ticks) {
                    if (!Ready(port))
                        throw new IOException("上次启动的服务未通过就绪检查。请查看 "+Path.Combine(data,"logs","xiaobi-server.log"));
                    string binary = Path.GetFullPath(prev.MainModule.FileName);
                    if (String.Equals(binary, Path.GetFullPath(Path.Combine(app,"node","node.exe")), StringComparison.OrdinalIgnoreCase))
                        return BrowserUrl(data,port);
                    // 仅可替换同一部署目录下、标记与版本目录名一致的受管服务。
                    var versions = Directory.GetParent(Path.GetFullPath(app).TrimEnd(Path.DirectorySeparatorChar));
                    var previous = Directory.GetParent(Path.GetDirectoryName(binary));
                    if (versions == null || previous == null || previous.Parent == null ||
                        !String.Equals(versions.Name,"versions",StringComparison.OrdinalIgnoreCase) ||
                        !String.Equals(versions.FullName,previous.Parent.FullName,StringComparison.OrdinalIgnoreCase) ||
                        !String.Equals(binary,Path.Combine(previous.FullName,"node","node.exe"),StringComparison.OrdinalIgnoreCase) ||
                        !File.Exists(Path.Combine(previous.FullName,"installed.ok")) ||
                        File.ReadAllText(Path.Combine(previous.FullName,"installed.ok")) != previous.Name)
                        throw new IOException("数据目录已有其他服务在使用，请先关闭该服务。");
                    prev.Kill();
                    if (!prev.WaitForExit(10000)) throw new IOException("上一版本仍在运行，请稍后重试。");
                }
            }
        }
        int chosen=ChoosePort();
        var info=new ProcessStartInfo(Path.Combine(app,"node","node.exe"),
            "\"" + Path.Combine(app,"service.cjs") + "\" \"" + data + "\" " + chosen);
        info.WorkingDirectory=app; info.CreateNoWindow=true; info.UseShellExecute=false;
        info.RedirectStandardOutput=true; info.RedirectStandardError=true;
        int workerId;
        using(var bootstrap=Process.Start(info)) {
            string id=bootstrap.StandardOutput.ReadToEnd(); string error=bootstrap.StandardError.ReadToEnd();
            bootstrap.WaitForExit();
            if(bootstrap.ExitCode!=0 || !Int32.TryParse(id,out workerId)) throw new Exception("启动失败。"+error);
        }
        using(var server=Process.GetProcessById(workerId)) {
            File.WriteAllLines(state,new string[]{workerId.ToString(),server.StartTime.ToUniversalTime().Ticks.ToString(),chosen.ToString()});
            var watch=Stopwatch.StartNew();
            while(!server.HasExited && watch.Elapsed.TotalSeconds<100) {
                if(Ready(chosen)) return BrowserUrl(data,chosen);
                Application.DoEvents(); Thread.Sleep(350);
            }
        }
        throw new IOException("服务未能就绪，请查看 "+Path.Combine(data,"logs","xiaobi-server.log"));
    }
}

