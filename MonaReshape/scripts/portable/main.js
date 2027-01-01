'use strict'
const {app,BrowserWindow,protocol,session,dialog,Menu}=require('electron')
const path=require('node:path'),fs=require('node:fs'),{Worker}=require('node:worker_threads')
process.chdir(__dirname)
const base=path.dirname(process.execPath)
const home=path.join(base,'..','Data')
const folder=n=>{const dir=path.join(home,n);fs.mkdirSync(dir,{recursive:true});return dir}
app.setPath('userData',folder('Profile'))
app.setPath('sessionData',app.getPath('userData'))
app.setPath('temp',folder('Temp'))
app.setPath('crashDumps',folder('Temp/Crash'))
app.setAppLogsPath(folder('Temp/Logs'))
process.env.TMP=process.env.TEMP=app.getPath('temp')
process.env.MONA_INCREMENT_DB=path.join(folder('Cache'),'increment-v1.sqlite')
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-component-update')
app.commandLine.appendSwitch('disable-sync')
app.commandLine.appendSwitch('disable-http-cache')
app.commandLine.appendSwitch('disable-breakpad')
app.commandLine.appendSwitch('lang','zh-CN')
app.disableHardwareAcceleration()
protocol.registerSchemesAsPrivileged([{scheme:'mona',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}])
const origin='mona://local'
let win,task
const json=x=>Response.json(x)
const mime={'.css':'text/css','.js':'text/javascript','.html':'text/html; charset=utf-8','.wasm':'application/wasm','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.ico':'image/x-icon','.svg':'image/svg+xml','.woff2':'font/woff2'}
async function request(req){
 try{
  const u=new URL(req.url),k=u.pathname
  if(u.host!=='local')return new Response(null,{status:403})
  if(k==='/run'&&req.method==='POST'){
   if(task)return json({error:'已有计算正在进行'})
   const data=await req.json()
   delete data.opts.only
   if(![2,3,4].includes(data.opts?.m))throw Error('保底设置无效')
   const job=task=new Worker(path.join(__dirname,'worker.js'),{workerData:data})
   const enc=new TextEncoder()
   const body=new ReadableStream({
    start(ctrl){
     let ended=false
     const finish=msg=>{
      if(ended)return
      ended=true
      if(task===job)task=null
      if(msg)ctrl.enqueue(enc.encode(JSON.stringify(msg)+'\n'))
      ctrl.close()
      job.terminate()
     }
     job.on('message',v=>{
       if(ended)return
       if(v.error||v.result)finish(v)
       else ctrl.enqueue(enc.encode(JSON.stringify(v)+'\n'))
     })
     job.on('error',e=>finish({error:e.message}))
     job.on('exit',()=>finish({error:'计算已停止'}))
    },
    cancel(){if(task===job)task=null;job.terminate()}
   })
   return new Response(body,{headers:{'Content-Type':'application/x-ndjson'}})
  }
  if(k==='/cancel'&&req.method==='POST'){if(task)await task.terminate();return json({})}
  if(k==='/snapshot')return json({})
  if(k==='/core')return json({version:require('./mona/reshape/auto/version'),runtime:require('./mona/reshape/release.json').runtime})
  if(k==='/memo'||k==='/memo/legacy'){
   if(task)return json({error:'请等待计算完成'})
   return json(require('./mona/reshape/incremental').manage(req.method==='POST'?(k==='/memo/legacy'?'legacy':true):false))
  }
  if(req.method!=='GET'||!/^\/[\w./-]+$/.test(k)||k.includes('..'))return new Response(null,{status:404})
  const file='dist'+(k==='/app'||k==='/'?'/index.html':k)
  const type=mime[path.extname(file)]
  if(!type||!fs.existsSync(file))return new Response(null,{status:404})
  const headers={'Content-Type':type,'Cache-Control':'no-store'}
  if(file.endsWith('.html'))headers['Content-Security-Policy']="default-src 'self'; connect-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; worker-src 'self' blob:; font-src 'self' data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
  return new Response(fs.readFileSync(file),{headers})
 }catch(e){return json({error:e.message})}
}
function fail(e){dialog.showErrorBox('莫娜重塑 · 启动失败',e.message);app.quit()}
if(!app.requestSingleInstanceLock())app.quit()
else{
 app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}})
 app.whenReady().then(async()=>{
  Menu.setApplicationMenu(null)
  protocol.handle('mona',request)
  const ses=session.defaultSession
  ses.setPermissionRequestHandler((_,perm,cb)=>cb(false))
  ses.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_,cb)=>cb({cancel:true}))
  win=new BrowserWindow({show:false,width:1510,height:900,minWidth:900,minHeight:560,backgroundColor:'#f4f7fb',icon:path.join(__dirname,'dist/favicon.ico'),title:'莫娜占卜铺 · 重塑计算',webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,devTools:false,spellcheck:false}})
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith(origin+'/'))e.preventDefault()})
  win.webContents.on('will-attach-webview',e=>e.preventDefault())
  win.on('closed',()=>{win=null;app.quit()})
  win.once('ready-to-show',()=>{win.maximize();win.show()})
  await win.loadURL(origin+'/app#/reshape')
 }).catch(fail)
 app.on('before-quit',()=>{if(task)task.terminate();session.defaultSession.flushStorageData()})
}
