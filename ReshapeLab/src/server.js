const fs=require('node:fs'),http=require('node:http'),crypto=require('node:crypto')
const path=require('node:path')
const dir=path.join(__dirname,'..','data')
const file=path.join(dir,'accounts.json')
if(!fs.existsSync(file)){
 if(fs.existsSync(file+'.previous')||fs.existsSync(file+'.tmp')||fs.existsSync(path.join(__dirname,'..','accounts.json')))throw Error('检测到旧账号库或备份，请先恢复到 data/accounts.json')
 fs.mkdirSync(dir,{recursive:true})
 fs.copyFileSync(path.join(__dirname,'../config/accounts.example.json'),file,fs.constants.COPYFILE_EXCL)
}
const token=crypto.randomUUID()
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
let origin
const server=http.createServer(async(req,res)=>{
 function send(code,body='',type='text/plain'){res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'"});res.end(body)}
 try{
 if('http://'+req.headers.host!==origin)return send(403)
 let name=req.url.slice(1)
 if(req.method==='GET'&&['','core.js','model.js','app.js','worker.js'].includes(name)){
 return send(200,fs.readFileSync(path.join(__dirname,name||'index.html'),'utf8').replace('SESSION_KEY',token),name?'text/javascript':'text/html')
 }
 if(name!=='db'||req.headers.session!==token)return send(403)
 if(req.method==='GET'){
 const data=fs.readFileSync(file)
 res.setHeader('rev',hash(data));return send(200,data,'application/json')
 }
 if(req.method!=='POST'||req.headers.origin!==origin)return send(403)
 let chunks=[],size=0
 for await(let c of req){if((size+=c.length)>32000000)return send(413);chunks.push(c)}
 let data=Buffer.concat(chunks),db=JSON.parse(data)
 if(!db.accounts?.[db.active]?.list)return send(400)
 if(hash(fs.readFileSync(file))!==req.headers.rev)return send(409)
 fs.writeFileSync(file+'.tmp',data)
 fs.copyFileSync(file,file+'.previous')
 fs.renameSync(file+'.tmp',file)
 send(200,hash(data))
 }catch(e){console.error(e.message);send(500)}
})
server.listen(0,'127.0.0.1',()=>{
 origin='http://127.0.0.1:'+server.address().port
 console.log('Reshape Lab   '+origin+'   |   Ctrl+C to exit')
 if(!process.argv.includes('--no-browser'))require('node:child_process').spawn('cmd.exe',['/c','start','',origin],{windowsHide:true}).on('error',()=>console.log('Open the URL above.'))
})

module.exports=server
