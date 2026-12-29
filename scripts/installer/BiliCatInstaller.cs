using System;
using System.Drawing;
using System.Diagnostics;
using System.IO;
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

    [STAThread] static void Main() {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.Run(new BiliCatInstaller());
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
            var pkg=new JavaScriptSerializer().DeserializeObject(File.ReadAllText(Path.Combine(root,"package.json"))) as System.Collections.Generic.Dictionary<string,object>;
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
            string found=await Execute(Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe"),
                "-NoProfile -ExecutionPolicy Bypass -File \""+Path.Combine(root,@"scripts\setup.ps1")+"\" -Locate",false);
            if(found.Length!=0 && File.Exists(Path.Combine(found,client))) folder=found;
            log.Text="卸载会保留个人配置，请保留完整发行目录。";
        } catch(Exception e) { log.Text=e.Message; }
        finally { busy=false; browse.Enabled=true; Inspect(); }
    }

    Process[] Running() {
        return Process.GetProcessesByName("哔哩哔哩").Where(p=>{
            try { return String.Equals(p.MainModule.FileName,Exe,StringComparison.OrdinalIgnoreCase); }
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
            state.Text=(injected?"已安装 BiliCat":"原版客户端")+"     ·     "+(Running().Length>0?"正在运行":"未运行");
            install.Enabled=true;
            restore.Enabled=injected;
        } catch(Exception e) { state.Text="未找到可用客户端 · "+e.Message; }
    }

    async Task<string> Execute(string exe,string args,bool electron) {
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
            var running=Running();
            if(running.Length>0 && MessageBox.Show("请先保存工作。要结束该目录的哔哩哔哩进程并继续吗？",Text,MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes) return;
            log.Text="正在处理，请稍候…";
            await Task.Run(()=>{
                foreach(var p in running) {
                    try { if(!p.HasExited) p.Kill(); } catch(InvalidOperationException) {}
                    if(!p.WaitForExit(8000)) throw new Exception("请先完全退出客户端");
                }
            });
            if(Running().Length>0) throw new Exception("客户端仍在运行");
            await Execute(Exe,"\""+Path.Combine(root,@"scripts\install.js")+"\" --app \""+folder.TrimEnd('\\')+"\""+(remove?" --uninstall":""),true);
            log.Text=remove?"已还原原版，个人配置已保留":"安装成功";
            if(!remove && launch.Checked) Process.Start(new ProcessStartInfo(Exe){ WorkingDirectory=folder });
        } catch(Exception e) { log.Text=e.Message; MessageBox.Show(e.Message,Text); }
        finally { busy=false; browse.Enabled=true; Inspect(); }
    }
}
