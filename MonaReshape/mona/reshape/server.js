const pagesByName=require('./release.json').pages
const http=require('node:http'),fs=require('fs'),path=require('path'),{Worker,isMainThread,parentPort,workerData}=require('worker_threads')
processRoot()
function processRoot(){
 if(!isMainThread){
 require('./rank').rank(workerData.data,{...workerData.opts,resume:!workerData.opts.reference&&!workerData.opts.cold},(i,n,stage)=>{if(stage||i%10===0)parentPort.postMessage({i,n,stage})}).then(result=>parentPort.postMessage({result})).catch(e=>parentPort.postMessage({error:e.message}))
 return
 }
 process.chdir(path.join(__dirname,'../..'))
 const port=18713,host='127.0.0.1:'+port,url='http://'+host
 const vendor=['vue/dist/vue.global.prod.js','vue-router/dist/vue-router.global.prod.js','echarts/dist/echarts.min.js','vue-echarts/dist/index.umd.min.js']
 let idx=0,active=0
 let html=fs.readFileSync('dist/index.html','utf8').replace(/<script>[\s\S]*?<\/script>/g,'').replace(/https:\/\/npm.elemecdn.com\/[^"]+/g,()=>'/local/'+idx++ +'.js')
 const {shell,bundle,presetPage,plan}=require('./integrate')(html)
 const s=http.createServer(async(req,res)=>{
 function send(type,data,status=200){
 res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; connect-src 'self'; img-src 'self' data: blob: https://upload-bbs.mihoyo.com https://upload-bbs.miyoushe.com https://act-webstatic.mihoyo.com https://fastcdn.mihoyo.com; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'"})
 res.end(data)}
 const json=x=>send('application/json',JSON.stringify(x))
 try{
 if(req.headers.host!==host||req.headers['sec-fetch-site']==='cross-site')return send('text/plain','Denied',403)
 const u=new URL(req.url,url),k=u.pathname
 if(k==='/core')return json({version:require('./auto/version'),runtime:require('./release.json').runtime})
 if((k==='/memo'||k==='/memo/legacy')&&req.headers['x-reshape']==='local'&&(req.method==='GET'||req.method==='POST'&&req.headers.origin===url)){
   if(active)return json({error:'请等待计算结束后再管理缓存'})
   return json(require('./incremental').manage(req.method==='POST'?(k==='/memo/legacy'?'legacy':true):false))
 }
 if(k==='/run'&&req.method==='POST'&&req.headers.origin===url&&req.headers['content-type']==='application/json'){
 if(active>=2)return json({error:'已有两个任务在运行，请稍后重试'})
 let buf=[],n=0
 for await(const c of req){n+=c.length;if(n>20000000)throw Error('数据太大');buf.push(c)}
 let body=JSON.parse(Buffer.concat(buf)),o=body.opts
 delete o.only // retired UI field, including requests from an old window
 if(![2,3,4].includes(o.m))throw Error('保底应在 2 到 4 之间')
 let worker=new Worker(__filename,{workerData:body});active++
 res.writeHead(200,{'Content-Type':'application/x-ndjson'})
 worker.on('message',v=>{res.write(JSON.stringify(v)+'\n');if(v.error||v.result)res.end()})
 worker.on('error',e=>res.end(JSON.stringify({error:e.message})+'\n'))
 worker.on('exit',()=>{active--;if(!res.writableEnded&&!res.destroyed)res.end(JSON.stringify({error:'计算线程意外结束'})+'\n')})
 res.on('close',()=>worker.terminate());return
 }
 if(req.method!=='GET')return send('text/plain','Denied',403)
 if(k==='/snapshot'&&req.headers['x-reshape']==='local')return send('application/json',fs.readFileSync('data/snapshot.json'))
 if(k==='/'+pagesByName.plan)return send('text/javascript',plan)
 if(k==='/'||k==='/reshape'||k==='/mona'){
 res.writeHead(302,{Location:k==='/mona'?'/app#/artifacts':'/app#/reshape'});return res.end()
 }
 if(k==='/'+pagesByName.presets)return send('text/javascript',presetPage)
 if(k==='/'+pagesByName.app)return send('text/javascript',bundle)
 if(/^\/local\/[0-3]\.js$/.test(k))return send('text/javascript',fs.readFileSync('tools/node_modules/'+vendor[k[7]]))
 if(/^\/[\w./-]+$/.test(k)&&!k.includes('..')){
 let mime={'.js':'text/javascript','.css':'text/css','.ico':'image/x-icon','.wasm':'application/wasm','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.jpg':'image/jpeg'}[path.extname(k)]
 if(mime&&fs.existsSync('dist'+k))return send(mime,fs.readFileSync('dist'+k))
 }
 if(req.headers.accept?.includes('text/html'))return send('text/html; charset=utf-8',shell)
 send('text/plain','Missing',404)
 }catch(e){if(!res.headersSent)json({error:e.message});else res.end()}
 })
 s.on('error',e=>{console.error(e.message);process.exitCode=1})
 s.listen(port,'127.0.0.1',()=>console.log(url+'/app#/reshape'))
 if(process.argv.includes('--desktop')){process.stdin.resume();process.stdin.on('end',()=>process.exit(0))}
 module.exports=s
}
