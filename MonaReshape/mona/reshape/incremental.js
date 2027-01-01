// A cached optimum is reusable only if its witness still exists.
// No inventory ids or full reports are needed to identify equivalent items.
const fs=require('node:fs'),z=require('node:zlib')
const digest=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex')
const signature=({id,...a})=>digest(a)
const file=process.env.MONA_INCREMENT_DB||'cache/incremental/increment-v1.sqlite'
const limit=128*1024*1024
function open(){
 const {DatabaseSync}=require('node:sqlite')
 fs.mkdirSync(require('node:path').dirname(file),{recursive:true})
 const db=new DatabaseSync(file)
 db.exec('PRAGMA busy_timeout=1500; PRAGMA auto_vacuum=FULL; PRAGMA journal_mode=DELETE; CREATE TABLE IF NOT EXISTS memo(k TEXT PRIMARY KEY,stamp INTEGER,v BLOB); CREATE INDEX IF NOT EXISTS age ON memo(stamp)')
 return db
}
function manage(clear=false){
 const legacy=process.env.MONA_INCREMENT_DB?file+'.legacy':'cache/incremental/reshape-v3.sqlite'
 const size=f=>fs.statSync(f,{throwIfNoEntry:false})?.size||0
 if(clear==='legacy'&&fs.existsSync(legacy)){
   if(!fs.lstatSync(legacy).isFile()||['-wal','-journal','-shm'].some(x=>fs.existsSync(legacy+x)))throw Error('旧缓存可能正在使用，请退出旧版后重试')
   fs.unlinkSync(legacy)
 }
 const info={legacy:size(legacy),bytes:size(file),limit,count:0}
 if(!info.bytes)return info
 const {DatabaseSync}=require('node:sqlite')
 const db=new DatabaseSync(file,{readOnly:clear!==true})
 try{
   if(clear===true)db.exec('DELETE FROM memo; VACUUM')
   return {...info,bytes:size(file),count:db.prepare('SELECT count(*) n FROM memo').get().n}
 }finally{db.close()}
}
function journal(scope,stats,inventory,tick){
 let db
 try{
   db=open()
   const read=db.prepare('SELECT v FROM memo WHERE k=?'),write=db.prepare('INSERT OR REPLACE INTO memo VALUES(?,?,?)')
   const key=digest(['2026.12.29.1',scope])
   // Short write transactions only. Never hold a database lock during optimization.
   const pending=new Map()
   let buffered=0
   function flush(){
     if(!pending.size)return
     try{
       db.exec('BEGIN IMMEDIATE')
       for(const [k,v] of pending)write.run(k,Date.now(),v)
       db.exec('COMMIT')
       if(fs.statSync(file).size>limit){
         db.exec('DELETE FROM memo WHERE k IN (SELECT k FROM (SELECT k,sum(length(v)+160) OVER (ORDER BY stamp DESC,k) total FROM memo) WHERE total>100663296)')
       }
     }catch{if(db.isTransaction)db.exec('ROLLBACK');stats.cacheError=true}
     pending.clear();buffered=0
   }
   function get(k){
     try{
       const b=pending.get(k)??read.get(k)?.v
       if(b)return JSON.parse(z.inflateRawSync(b))
     }catch{stats.cacheError=true}
   }
   function put(k,data){
     try{
       const v=z.deflateRawSync(JSON.stringify(data),{level:2})
       if(v.length>limit/8)return
       pending.set(k,v);buffered+=v.length
       if(buffered>=2**20||pending.size>=256||k===snapshot)flush()
     }catch{stats.cacheError=true}
   }
   const snapshot=digest([key,'inventory']),prev=get(snapshot),now=inventory.map(a=>[signature(a.item),a.no,a.position])
   if(prev){
     function diff(a,b){
       const counts=new Map()
       for(const [k] of b)counts.set(k,(counts.get(k)||0)+1)
       return a.filter(([k])=>{if(!counts.get(k))return true;counts.set(k,counts.get(k)-1);return false}).map(t=>t[1])
     }
     stats.changes={added:diff(now,prev),removed:diff(prev,now)}
     tick(0,0,'可用仓库新增 '+stats.changes.added.length+' · 移除 '+stats.changes.removed.length+'（属性修改计为一删一增）')
   }
   return {
     graphs(signature,entry){
       const k=digest(['models',scope,signature])
       return entry?put(k,entry):get(k)
     },
     baseline(items,solve){
       const k=digest(['baseline-713-v1',scope,items])
       const cached=get(k)
       if(Array.isArray(cached)&&cached.length){stats.baseReused=true;return cached}
       const rows=solve()
       if(rows.length)put(k,rows)
       return rows
     },
     close(){flush();db.close()},finish(){put(snapshot,now)}
   }
 }catch{db?.close();stats.cacheError=true;return null}
}
module.exports={journal,manage,signature,digest}
