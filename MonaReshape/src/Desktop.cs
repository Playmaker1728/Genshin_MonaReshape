using System;
using System.Diagnostics;
using System.Windows.Forms;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class Desktop : Form {
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool SetDllDirectory(string path);
 [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
 static readonly string root=AppDomain.CurrentDomain.BaseDirectory;
 static Mutex single;
 Process server;
 WebView2 web;
 string profile;
 bool closing;
 [STAThread] static void Main(string[] args){
  Directory.SetCurrentDirectory(root);
  if(!File.Exists(Path.Combine(root,"data","snapshot.json")) || !File.Exists(Path.Combine(root,"data","old.json"))){
   MessageBox.Show("请先恢复 data 中的快照和编号映射。新环境请按 README.md 初始化。");
   return;
  }
  bool created;
  single=new Mutex(true,"Local\\MonaReshapeApp",out created);
  if(!created){MessageBox.Show("程序已打开，请切回莫娜重塑窗口。");return;}
  SetDllDirectory(Path.Combine(root,"tools","webview"));
  SetProcessDPIAware(); Application.EnableVisualStyles();
  Application.Run(new Desktop());
  GC.KeepAlive(single);
 }
 Desktop(){
  Text="莫娜占卜铺 · 重塑计算"; Width=1520; Height=920; MinimumSize=new Size(900,560);
  StartPosition=FormStartPosition.CenterScreen;
  Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
  WindowState=FormWindowState.Maximized;
  profile=Path.Combine(root,"data","desktop-profile");
  Directory.CreateDirectory(profile);
  var temp=Path.Combine(root,"cache","temp");
  Directory.CreateDirectory(temp);
  Environment.SetEnvironmentVariable("TEMP",temp);
  Environment.SetEnvironmentVariable("TMP",temp);
  Shown+=Start;
 }
 void Fail(Exception e){
  if(closing)return;
  Environment.ExitCode=1;
  MessageBox.Show("启动失败。若旧版命令窗口还在运行，请先关闭。\n"+e.Message,Text);
  Close();
 }
 async void Start(object sender,EventArgs ev){
  try{
   string node=File.Exists(@"tools\node.exe")?Path.GetFullPath(@"tools\node.exe"):"node.exe";
   var info=new ProcessStartInfo(node,@"mona\reshape\server.js --desktop");
   info.UseShellExecute=false;info.CreateNoWindow=true;info.WorkingDirectory=root;
   info.RedirectStandardOutput=true;info.RedirectStandardInput=true;info.RedirectStandardError=true;
   info.EnvironmentVariables["NODE_COMPILE_CACHE"]=Path.Combine(root,"cache","node-cache");
   server=Process.Start(info);
   string url=await server.StandardOutput.ReadLineAsync();
   if(url==null)throw new Exception(await server.StandardError.ReadToEndAsync());
   if(closing)return;
   web=new WebView2();web.Dock=DockStyle.Fill;Controls.Add(web);
   var env=await CoreWebView2Environment.CreateAsync(null,profile);
   await web.EnsureCoreWebView2Async(env);
   var view=web.CoreWebView2;
   view.Settings.AreDevToolsEnabled=false;
   view.NewWindowRequested+=(s,e)=>{e.Handled=true;};
   view.NavigationStarting+=(s,e)=>{if(!e.Uri.StartsWith(new Uri(url).GetLeftPart(UriPartial.Authority)+"/"))e.Cancel=true;};
   view.Navigate(url);
  }catch(Exception e){Fail(e);}
 }
 protected override void OnFormClosed(FormClosedEventArgs e){
  closing=true;
  if(web!=null)web.Dispose();
  if(server!=null&&!server.HasExited){
   server.StandardInput.Close();
   if(!server.WaitForExit(2000)&&!server.HasExited)server.Kill();
  }
  base.OnFormClosed(e);
 }
}
