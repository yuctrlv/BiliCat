using System;
using System.Drawing;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;

class BiliCatInstaller : Form {
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    static readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    const string client = "哔哩哔哩.exe";
    string folder = "";
    string Exe { get { return Path.Combine(folder, client); } }
    Label pathLabel, state, log;
    Button install, restore, browse;
    CheckBox launch;
    bool busy;

    static bool Portable { get { return Directory.Exists(Path.Combine(root, @"packages\core")); } }
    const string owner = ".bilicat-client";

    [STAThread] static int Main(string[] args) {
        // 静默模式只接受明确指定的目录，不扫描、不结束进程、也不启动客户端。
        if(args.Length>0 && args[0]=="--silent") {
            try {
                if((args.Length!=3 && args.Length!=4) || args[1]!="--app" ||
                    (args.Length==4 && args[3]!="--uninstall")) return 2;
                string target=Path.GetFullPath(args[2]);
                if(Running(Path.Combine(target,client)).Length>0) throw new IOException("请先退出客户端");
                Apply(target,args.Length==4).GetAwaiter().GetResult();
                return 0;
            } catch(Exception e) { Console.Error.WriteLine(e.Message); return 1; }
        }
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.Run(new BiliCatInstaller());
        return 0;
    }

    static ZipArchive Payload() {
        return new ZipArchive(typeof(BiliCatInstaller).Assembly.GetManifestResourceStream("BiliCat.runtime.zip"),
            ZipArchiveMode.Read,false,Encoding.UTF8);
    }

    static string ReadText(string name) {
        if(Portable) return File.ReadAllText(Path.Combine(root,name));
        using(var archive=Payload())
        using(var reader=new StreamReader(archive.GetEntry(name).Open())) return reader.ReadToEnd();
    }

    static Task<string> Install(string home,string target,bool remove) {
        return Execute(Path.Combine(target,client),"\""+Path.Combine(home,@"scripts\install.js")+
            "\" --app \""+target.TrimEnd('\\')+"\""+(remove?" --uninstall":""),true);
    }

    static async Task Apply(string target,bool remove) {
        if(Portable) {
            await Install(root,target,remove);
            return;
        }
        string local=Environment.GetEnvironmentVariable("LOCALAPPDATA");
        if(String.IsNullOrEmpty(local) || !Path.IsPathRooted(local)) throw new IOException("找不到本地应用目录");
        string home=Directory.CreateDirectory(Path.Combine(local,"BiliCat")).FullName;
        string runtime=Path.Combine(home,"runtime");
        string stage=Path.Combine(home,"stage-"+Guid.NewGuid());
        string previous=Path.Combine(home,"previous-"+Guid.NewGuid());
        string profile=Environment.GetEnvironmentVariable("BILILOADER_PROFILE") ??
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"BiliLoader");
        if((Path.GetFullPath(profile)+"\\").StartsWith(runtime+"\\",StringComparison.OrdinalIgnoreCase))
            throw new IOException("个人配置目录不能位于运行目录中");
        using(var gate=new FileStream(Path.Combine(home,"install.lock"),FileMode.OpenOrCreate,
            FileAccess.ReadWrite,FileShare.None,1,FileOptions.DeleteOnClose)) {
            bool exists=Directory.Exists(runtime);
            bool owned=exists && (File.GetAttributes(runtime)&FileAttributes.ReparsePoint)==0 &&
                File.Exists(Path.Combine(runtime,owner)) &&
                String.Equals(File.ReadAllText(Path.Combine(runtime,owner)),target,StringComparison.OrdinalIgnoreCase);
            if(exists && !owned && !remove) throw new IOException("运行目录已被占用，请检查 "+runtime);
            try {
                // 卸载也使用本次下载的脚本，即使原运行目录缺失也可以还原。
                using(var archive=Payload()) archive.ExtractToDirectory(stage);
                if(remove) {
                    await Install(stage,target,true);
                    if(owned) Directory.Delete(runtime,true);
                    return;
                }
                File.WriteAllText(Path.Combine(stage,owner),target);
                if(owned) Directory.Move(runtime,previous);
                bool moved=false;
                try {
                    Directory.Move(stage,runtime);
                    moved=true;
                    // inject.js 根据自身路径写入绝对路径，必须在最终目录执行。
                    await Install(runtime,target,false);
                } catch {
                    if(moved) Directory.Move(runtime,stage);
                    if(owned) Directory.Move(previous,runtime);
                    throw;
                }
                if(owned) Directory.Delete(previous,true);
            } finally {
                if(Directory.Exists(stage)) Directory.Delete(stage,true);
            }
        }
    }

    Label Caption(string value, int x, int y, int width) {
        var label = new Label { Text=value, Bounds=new Rectangle(x,y,width,32), AutoEllipsis=true,
            TextAlign=ContentAlignment.MiddleLeft, BackColor=Color.White };
        Controls.Add(label);
        return label;
    }
    Button ActionButton(string title, int x, int y, int width, EventHandler handler) {
        var button = new Button { Text=title, Bounds=new Rectangle(x,y,width,40),
            FlatStyle=FlatStyle.Flat, BackColor=Color.FromArgb(239,242,249), Cursor=Cursors.Hand };
        button.FlatAppearance.BorderSize=0;
        button.Click+=handler;
        Controls.Add(button);
        return button;
    }
    BiliCatInstaller() {
        SuspendLayout();
        AutoScaleDimensions=new SizeF(96,96);
        AutoScaleMode=AutoScaleMode.Dpi;
        Font=new Font("Microsoft YaHei UI",10);
        Text="BiliCat 哔哩猫 安装器";
        Icon=System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        ClientSize=new Size(568,320);
        StartPosition=FormStartPosition.CenterScreen;
        FormBorderStyle=FormBorderStyle.FixedSingle;
        MaximizeBox=false;
        ForeColor=Color.FromArgb(43,48,72);
        BackColor=Color.FromArgb(246,247,252);
        Controls.Add(new PictureBox { Image=Icon.ToBitmap(), Bounds=new Rectangle(24,17,40,40), SizeMode=PictureBoxSizeMode.Zoom });
        var heading=Caption(Text,76,20,320);
        heading.Font=new Font(Font.FontFamily,16,FontStyle.Bold);
        heading.BackColor=BackColor;
        try {
            var pkg=new JavaScriptSerializer().DeserializeObject(ReadText("package.json")) as System.Collections.Generic.Dictionary<string,object>;
            Caption("v"+pkg["version"],407,20,153).BackColor=BackColor;
        } catch { Caption("缺少发行文件",410,20,140); }
        pathLabel=Caption("",40,78,397);
        state=Caption("",40,118,490);
        browse=ActionButton("浏览…",442,76,86,delegate {
            using(var dialog=new FolderBrowserDialog()) {
                dialog.SelectedPath=folder;
                if(dialog.ShowDialog()==DialogResult.OK) { folder=dialog.SelectedPath; Inspect(); }
            }
        });
        Controls.Add(new Panel { Bounds=new Rectangle(22,66,524,98), BackColor=Color.White });
        install=ActionButton("一键安装 / 更新",22,182,178,delegate { Run(false); });
        install.BackColor=Color.FromArgb(226,61,120);
        install.ForeColor=Color.White;
        restore=ActionButton("一键卸载还原",210,182,162,delegate { Run(true); });
        ActionButton("打开配置目录",382,182,164,delegate {
            try { Process.Start(Directory.CreateDirectory(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"BiliLoader")).FullName); }
            catch(Exception e) { log.Text=e.Message; }
        });
        launch=new CheckBox { Checked=true, Text="安装后立即启动哔哩哔哩", Bounds=new Rectangle(24,232,330,30) };
        Controls.Add(launch);
        log=Caption("正在查找客户端…",24,270,526);
        log.BackColor=BackColor;
        FormClosing+=(s,e)=>e.Cancel=busy;
        Shown+=async delegate {
            await Locate();
            if(folder.Length==0 || !File.Exists(Exe))
                MessageBox.Show(this,"未自动找到哔哩哔哩客户端。\n\n你可以先打开一下哔哩哔哩客户端（再切回安装器会自动识别），\n或点击“浏览…”手动选择安装目录。",
                    Text,MessageBoxButtons.OK,MessageBoxIcon.Information);

            var retry=new Stopwatch();
            Activated+=async delegate {
                if(busy) return;
                Inspect();
                if(folder.Length!=0 && File.Exists(Exe)) return;
                if(retry.IsRunning && retry.ElapsedMilliseconds<1500) return;
                retry.Restart();
                await Locate();
            };
        };
        ResumeLayout();
    }

    async Task Locate() {
        busy=true;
        browse.Enabled=false;
        try {
            string command="& {\n"+ReadText("scripts/setup.ps1")+"\n} -Locate";
            string found=await Execute(Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe"),
                "-NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand "+Convert.ToBase64String(Encoding.Unicode.GetBytes(command)),false);
            if(found.Length!=0 && File.Exists(Path.Combine(found,client))) folder=found;
            log.Text=Portable?"请保留完整发行目录。卸载会保留个人配置。":"安装后可移走安装器，卸载会保留个人配置。";
        } catch(Exception e) { log.Text=e.Message; }
        finally { busy=false; browse.Enabled=true; Inspect(); }
    }

    static Process[] Running(string exe) {
        return Process.GetProcessesByName("哔哩哔哩").Where(p=>{
            try { return String.Equals(p.MainModule.FileName,exe,StringComparison.OrdinalIgnoreCase); }
            catch { return false; }
        }).ToArray();
    }
    public static bool Installed(string archive) {
        using(var file=new BinaryReader(File.OpenRead(archive))) {
            file.BaseStream.Position=12;
            int size=file.ReadInt32();
            if(size<=0 || size>16777216) throw new InvalidDataException("无法识别客户端");
            var json=new JavaScriptSerializer { MaxJsonLength=16777216 };
            var files=json.Deserialize<System.Collections.Generic.Dictionary<string,System.Collections.Generic.Dictionary<string,object>>>(Encoding.UTF8.GetString(file.ReadBytes(size)))["files"];
            if (!files.ContainsKey("index.js")) throw new InvalidDataException("客户端缺少入口");
            return files.ContainsKey("_index.js");
        }
    }
    void Inspect() {
        install.Enabled=restore.Enabled=false;
        pathLabel.Text=folder.Length==0?"请浏览并选择客户端安装目录":folder;
        state.Text="未找到客户端";
        if(folder.Length==0 || !File.Exists(Exe)) return;
        try {
            bool injected=Installed(Path.Combine(folder,@"resources\app.asar"));
            state.Text=(injected?"已安装 BiliCat":"原版客户端")+"     ·     "+(Running(Exe).Length>0?"正在运行":"未运行");
            install.Enabled=true;
            restore.Enabled=injected;
        } catch(Exception e) { state.Text="未找到可用客户端 · "+e.Message; }
    }

    static async Task<string> Execute(string exe,string args,bool electron) {
        var info=new ProcessStartInfo(exe,args) { WorkingDirectory=root, UseShellExecute=false, CreateNoWindow=true,
            RedirectStandardOutput=true, RedirectStandardError=true, StandardOutputEncoding=Encoding.UTF8, StandardErrorEncoding=Encoding.UTF8 };
        if(electron) {
            info.EnvironmentVariables["ELECTRON_RUN_AS_NODE"]="1";
            info.EnvironmentVariables["ELECTRON_NO_ASAR"]="1";
        }
        using(var p=Process.Start(info)) {
            var output=p.StandardOutput.ReadToEndAsync();
            var error=p.StandardError.ReadToEndAsync();
            await Task.Run(()=>p.WaitForExit());
            string message=(await error).Trim();
            if(p.ExitCode!=0) throw new Exception(message.Length>0?message:"操作失败，请检查目录权限");
            return (await output).Trim();
        }
    }
    async void Run(bool remove) {
        if(busy) return;
        busy=true;
        browse.Enabled=restore.Enabled=install.Enabled=false;
        try {
            var running=Running(Exe);
            if(running.Length>0 && MessageBox.Show("请先保存工作。要结束该目录的哔哩哔哩进程并继续吗？",Text,MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) return;
            log.Text="正在处理，请稍候…";
            await Task.Run(()=>{
                foreach(var p in running) {
                    try { if(!p.HasExited) p.Kill(); } catch(InvalidOperationException) {}
                    if(!p.WaitForExit(8000)) throw new Exception("请先完全退出客户端");
                }
            });
            if(Running(Exe).Length>0) throw new Exception("客户端仍在运行");
            await Task.Run(()=>Apply(folder,remove));
            log.Text=remove?"已还原原版，个人配置已保留":"安装成功";
            if(!remove && launch.Checked) Process.Start(new ProcessStartInfo(Exe){ WorkingDirectory=folder });
        } catch(Exception e) { log.Text=e.Message; MessageBox.Show(e.Message,Text); }
        finally { busy=false; browse.Enabled=true; Inspect(); }
    }
}
