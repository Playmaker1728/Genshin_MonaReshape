// One WASM instance per worker. Send the invariant four-slot inventory once per item.
const {Worker,parentPort,workerData}=require('node:worker_threads')
const {availableParallelism}=require('node:os')
const {createHash}=require('node:crypto')
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
if(workerData?.reshapeBatch){
 const api=require('./engine').engine()
 let evaluate,counts
 parentPort.on('message',async ({job,vectors})=>{
   try{
     if(job){
       const {cfg,a,others,base,ref,self}=job,wasm=await api
       const personal=self&&require('./personal').personal(self,null,wasm,cfg,base,ref)
       counts={batches:0,batched:0,refilled:0}
       if(self)evaluate=personal.make(a)
       else{
         const opts={...cfg,algorithm:cfg.algorithm||'AStarV2'},variant=structuredClone(a.item)
         const items=[...others,variant]
         evaluate=v=>{
           variant.sub_stats.forEach((tag,j)=>tag[1]=v[j])
           const row=wasm.OptimizeSingleWasm.optimize(opts,items).find(r=>Number.isFinite(r.value)&&['flower','feather','sand','goblet','head'].every(k=>r[k]!=null))
           return [row?.value??0,row&&[row.flower,row.feather,row.sand,row.goblet,row.head].filter(id=>id!==a.item.id)]
         }
       }
     }
     parentPort.postMessage({values:vectors.map(evaluate),counts})
     counts.batches=counts.batched=counts.refilled=0
   }catch(e){parentPort.postMessage({error:e.message})}
 })
}
function pool(){
 const workers=[]
 function spawn(){
   const w=new Worker(__filename,{workerData:{reshapeBatch:true}})
   workers.push(w)
   return w
 }
 async function run(job,entries,accept,progress,stats){
   const count=Math.min(6,Math.max(1,availableParallelism()-1),Math.ceil(entries.length/8))
   while(workers.length<count)spawn()
   let next=0,done=0,last=Date.now(),start=last
   const size=job.self||job.others.length===4?192:8
   await Promise.all(workers.slice(0,count).map(async w=>{
     let first=true
     while(next<entries.length){
       const part=entries.slice(next,next+=size)
       const values=await new Promise((resolve,reject)=>{
         const error=e=>{w.off('message',message);reject(e)}
         const message=r=>{w.off('error',error);if(r.error)return reject(Error(r.error));for(const k in r.counts)stats[k]+=r.counts[k];resolve(r.values)}
         w.once('message',message);w.once('error',error)
         w.postMessage({job:first?job:null,vectors:part.map(t=>t.v)})
       })
       first=false
       if(!values.every(v=>Number.isFinite(job.self?v:v[0])))throw Error('目标值无效')

       part.forEach((t,i)=>accept(t,values[i]))
       done+=part.length
       const now=Date.now()
       if(now-last>600||done===entries.length){
         progress(done,entries.length,Math.ceil((now-start)*(entries.length-done)/done/1000))
         last=now
       }
     }
   }))
 }
 return {run,close:()=>Promise.all(workers.map(w=>w.terminate()))}
}
module.exports={pool}
