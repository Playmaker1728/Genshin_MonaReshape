// Keep results apart from Mona's account database. Never mutate a stored snapshot.
export function openHistory(){
 const summary=({key,time,title,account,name,method})=>({key,time,title,account,name,method})
 const bytes=run=>new Blob([JSON.stringify(run)]).size
 const db=new Promise((resolve,reject)=>{
   const r=indexedDB.open('reshape-history-v2',2)
   r.onupgradeneeded=event=>{
     const meta=r.result.createObjectStore('titles',{keyPath:'key'})
     meta.createIndex('account','account')
     if(!event.oldVersion)r.result.createObjectStore('runs',{keyPath:'key'})
     else{
       const cursor=r.transaction.objectStore('runs').openCursor()
       cursor.onsuccess=()=>{const c=cursor.result;if(c){meta.put(summary(c.value));c.continue()}}
     }
   }
   r.onsuccess=()=>resolve(r.result)
   r.onerror=()=>reject(r.error)
 })
 return async (op,arg)=>{
   const conn=await db
   return new Promise((resolve,reject)=>{
     const tx=conn.transaction(['runs','titles'],['put','remove','undo'].includes(op)?'readwrite':'readonly'),store=tx.objectStore('runs')
     const titles=tx.objectStore('titles')
     if(op==='remove'||op==='undo'||op==='details'){
       const result=[]
       for(const item of arg.items){
         const req=store.get(item.key)
         req.onsuccess=()=>{
           const run=req.result
           if(op==='undo'){
             if(!run&&item.account===arg.account){
               store.add(item);titles.add({...summary(item),bytes:bytes(item)});result.push(item)
             }
           }else if(run&&run.account===arg.account&&run.time===item.time){
             if(op==='remove'){store.delete(item.key);titles.delete(item.key);result.push(run)}
             else result.push({...summary(run),bytes:bytes(run)})
           }
         }
       }
       tx.oncomplete=()=>resolve(result)
       tx.onabort=()=>reject(tx.error||Error('历史操作失败'))
       return
     }
     if(op==='put')titles.put({...summary(arg),bytes:bytes(arg)})
     const req=op==='list'?titles.index('account').getAll(arg):store[op](arg)
     tx.oncomplete=()=>resolve(req.result)
     tx.onabort=()=>reject(tx.error||Error('无法访问历史记录'))
   })
 }
}
