// One WASM instance per worker. Send the invariant four-slot inventory once per item.
const {Worker,parentPort,workerData}=require('node:worker_threads')
const {availableParallelism}=require('node:os')
if(workerData?.reshapeBatch){
 const api=require('./engine').engine()
 let evaluate
 parentPort.on('message',async ({job,vectors})=>{
   try{
     if(job){
       const {cfg,a,others,base,ref,self}=job,wasm=await api
       const personal=self&&require('./personal').personal(self,null,wasm,cfg,base,ref)
       if(self)evaluate=personal.make(a)
       else{
         const opts={...cfg,algorithm:cfg.algorithm||'AStarV2'},variant=structuredClone(a.item)
         const items=[...others,variant]
         evaluate=v=>{
           variant.sub_stats.forEach((tag,j)=>tag[1]=v[j])
           const row=wasm.OptimizeSingleWasm.optimize(opts,items).find(r=>Number.isFinite(r.value)&&['flower','feather','sand','goblet','head'].every(k=>r[k]!=null))
           if(job.fixed&&!row)throw Error('原生虚拟单件替换失败')
           return row?.value??0
         }
       }
     }
     parentPort.postMessage({values:vectors.map(evaluate)})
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
 async function run(job,entries,accept,progress){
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
         const message=r=>{w.off('error',error);if(r.error)return reject(Error(r.error));resolve(r.values)}
         w.once('message',message);w.once('error',error)
         w.postMessage({job:first?job:null,vectors:part.map(t=>t.v)})
       })
       first=false
       if(!values.every(v=>Number.isFinite(v)))throw Error('目标值无效')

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
