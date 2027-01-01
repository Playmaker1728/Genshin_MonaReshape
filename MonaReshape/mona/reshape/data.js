export async function local(url){return (await fetch(url,{headers:{'X-Reshape':'local'}})).json()}
export async function load(){
 const db=await new Promise((resolve,reject)=>{
 const o=indexedDB.open('localforage')
 o.onupgradeneeded=()=>o.result.createObjectStore('keyvaluepairs')
 o.onsuccess=()=>resolve(o.result);o.onerror=()=>reject(o.error)
 })
 try{
 let snap=await local('/snapshot')
 return await new Promise((resolve,reject)=>{
 let tx=db.transaction('keyvaluepairs','readwrite'),s=tx.objectStore('keyvaluepairs'),data={}
 tx.onerror=tx.onabort=()=>reject(tx.error)
 tx.oncomplete=()=>{
 const live=window.reshapeRead?.()
 if(live){
 const id=live.accounts.currentAccountId
 data.mona_accounts=live.accounts
 data['mona_account_presets_'+id]=live.presets
 data['mona_account_artifacts_'+id]=live.artifacts
 }
 resolve(data)
 }
 let r=s.get('mona_meta')
 r.onsuccess=()=>{
 if(!r.result){
 data={...snap,mona_meta:{version:1},backend_meta:{version:1,lastModified:Date.now()}}
 for(let [k,v] of Object.entries(data))s.put(v,k)
 }else{
 let cur=s.openCursor()
 cur.onsuccess=()=>{let t=cur.result;if(t){if(String(t.key).startsWith('mona_account'))data[t.key]=t.value;t.continue()}}
 }
 }
 })
 }finally{db.close()}
}
