// Shared eligibility, baseline, native scoring and virtual evaluation.
const {engine,config,art}=require('./engine')
const {identify,positions}=require('./search')
const {pairs,histories,ids,stats,titles,sets}=require('./outcomes')
const fs=require('fs')
const fields=['flower','feather','sand','goblet','head']
const complete=row=>fields.every(k=>row[k]!=null)&&Number.isFinite(row.value)
// Reuse the same stratified draws for each lock pair. One stratum per
// elementary group-hit pattern at N=32, independently shuffle other axes.
function design(N){
 let seed=18713
 const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const columns=Array.from({length:12},()=>{
 let col=Array.from({length:N},(_,i)=>(i+next())/N)
 for(let i=N-1;i>0;i--){let j=Math.floor(next()*(i+1));[col[i],col[j]]=[col[j],col[i]]}
 return col
 })
 return Array.from({length:N},(_,i)=>columns.map(col=>col[i]))
}
function samplePlan(a,m,random,overrides,draws){
 const hs=histories(a).filter(h=>!overrides[a.id]||h.n===overrides[a.id])
 if(!hs.length)return null
 const mass=hs.reduce((s,x)=>s+x.q,0)
 const rolls=a.normalTags.map(t=>stats[ids.indexOf(t.name)].slice(1).map(x=>x/(t.name.endsWith('Static')||t.name==='elementalMastery'?100:10000)))
 const avg=rolls.map(row=>row.reduce((s,x)=>s+x)/4)
 const plan=draws.map(u=>{
 let x=u[0]*mass,h=hs[0]
 for(h of hs)if((x-=h.q)<=0)break
 let bits=Math.floor(u[1]*(1<<h.n)),hits=0
 for(;bits;bits>>=1)hits+=bits&1
 return {base:h.f.map((t,i)=>rolls[i][t]),n:h.n,hits:Math.min(h.n,Math.max(m,hits)),u}
 })
 return {rolls:[...new Set(hs.map(h=>h.n))].sort().join('/'),draw(pair,j){
 const {base,n,hits,u}=plan[j],v=base.slice()
 for(let t=0;t<n;t++){
 let k=pair[(t<hits?0:2)+(u[2+t]<.5?0:1)]
 v[k]+=random?rolls[k][Math.floor(u[7+t]*4)]:avg[k]
 }
 return v
 }}
}
async function input(d,id,name,self,api){
 const p=d['mona_account_presets_'+id]?.[name]?.item
 if(!p?.targetFunction||!p.character||!p.weapon)throw Error('预设不完整，请在计算器中补全角色、武器和目标并保存。')
 const cfg=config(p)
 if(cfg.target_function.use_dsl&&!cfg.target_function.dsl_source?.trim())throw Error('该预设启用了 DSL，但未保存表达式。')
 const raw=Object.values(d['mona_account_artifacts_'+id]).flat().map(a=>({...a}))
 identify(raw,JSON.parse(fs.readFileSync('data/old.json')).find(x=>x.name===d.mona_accounts.allAccounts.find(x=>x.id==id).name)?.list||[])
 const inventory=raw.filter(a=>!a.omit&&a.level===20&&a.star===5).map(a=>({...a,i:positions.indexOf(a.position),item:art(a)}))
 let list=inventory.filter(a=>{
 const allowed=cfg.filter[fields[a.i]+'_main_stat']
 return !allowed?.length||allowed.includes(a.item.main_stat[0])
 })
 if(self!=='manual'&&fields.some((_,i)=>!list.some(a=>a.i===i)))throw Error('主属性筛选后部分部位缺少五星满级圣遗物。')
 // Explicit slot choices take priority. Use a legal witness for the other
 // slots when probing Mona's optional target-based filter.
 if(cfg.filter.auto_by_target_function&&fields.slice(2).some(k=>!cfg.filter[k+'_main_stat'])){
   api??=await engine()
   const opt={...cfg,constraint:{set_mode:'Any'},algorithm:'AStarV2'}
   // Filter decisions depend only on slot and main key. Avoid an unrestricted
   // inventory search just to obtain a five-slot witness.
   const items=[...new Map(list.map(a=>[a.i+':'+a.item.main_stat[0],a.item])).values()]
   const row=api.OptimizeSingleWasm.optimize(opt,items).find(complete)
   if(!row)throw Error('自动主词条筛选未找到完整配装，请指定主词条。')
   const witness=fields.map(k=>items.find(t=>t.id===row[k]))
   const allowed=new Map()
   list=list.filter(a=>{
     if(a.i<2||cfg.filter[fields[a.i]+'_main_stat'])return true
     const key=a.i+':'+a.item.main_stat[0]
     if(!allowed.has(key)){
       const pieces=witness.slice();pieces[a.i]=a.item
       allowed.set(key,api.OptimizeSingleWasm.optimize({...opt,algorithm:'Naive'},pieces).some(complete))
     }
     return allowed.get(key)
   })
 }
 if(!list.length)throw Error('没有符合主词条要求的未锁定满级五星圣遗物。')
 return {cfg,list,inventory,raw}
}
async function generic(d,{id=1,name,m=4,random=true,fixed=false,overrides={},samples=64,only=0,deep=false,burst=false,self='',weights,exact=true,parallel=true,core='native',resume=false,reference=true,algorithm='AStarV2'},tick=()=>{}){
 if(self&&!['manual','both','remove','delta'].includes(self))throw Error('未知单件策略')
 const fastMode=core==='auto'&&(fixed||self==='delta')
 const revision=[require('./auto/version'),core]
 const manual=self==='manual'
 const wasm=manual?null:await engine(),{cfg,list,inventory,raw}=await input(d,id,name,self,wasm)
 if(!['AStar','AStarV2','AStarMobile','Naive'].includes(algorithm))throw Error('不支持的配装算法')
 const counts=only?null:require('./candidates').candidates(raw,inventory,list,cfg,!self&&!fixed)
 cfg.algorithm=algorithm

 const N=[32,64,128,256,512].includes(samples)?samples:64,draws=design(N)
 const mode=cfg.constraint.set_mode,lookup=new Map(list.map(a=>[a.id,a])),all=list.map(a=>a.item)
 if(burst)throw Error('单件通用复算使用已保存的目标函数，请切换为原预设通用融化。')
 const label=cfg.target_function.use_dsl?'DSL':cfg.target_function.name
 function optimize(pool){
 try{return wasm.OptimizeSingleWasm.optimize({...cfg,algorithm:cfg.algorithm||'AStarV2'},pool).filter(complete)}
 catch(e){throw Error('莫娜无法计算该预设，请检查目标、增益与限制。'+(wasm.lastError()||e.message))}
 }
 function solve(pool){
 if(!fields.every((_,i)=>pool.some(t=>lookup.get(t.id).i===i)))return []
 return optimize(pool)
 }
 const values=r=>fields.map(k=>lookup.get(r[k]).item)
 if(!manual)tick(0,list.length,'正在用莫娜搜索仓库基准 · '+label)
 const flags={baseReused:false}
 const shared=resume&&!reference&&!manual?require('./incremental').journal(['base',revision,id,cfg],flags,[],()=>{}):null
 let ranked
 try{ranked=manual?[{value:1}]:shared?shared.baseline(all,()=>solve(all)):solve(all)}
 finally{shared?.close()}
 const best=ranked[0]
 if(!best)throw Error('莫娜没有找到满足套装、主属性和面板限制的完整五件套。请在计算器中检查预设。')
 if(!(best.value>0))throw Error('预设的最优目标值不大于零，无法计算相对提升。')
 const base=manual?[]:values(best),ref=best.value,rows=[],skipped=[],cache=new Map()
 const evaluator=self?require('./personal').personal(self,weights,wasm,cfg,base,ref):null
 // Single-item probes are internal to offline verification. The desktop API always evaluates the full list.
 const targets=only?list.filter(a=>a.no===Number(only)):list
 if(!targets.length)throw Error('该编号不在当前预设允许的满级候选中。')
 function companion(a){
   if(fixed)return base.filter((_,i)=>i!==a.i)
   const key=[a.i,mode.Set4?a.item.set_name===mode.Set4:a.item.set_name].join('/')
   if(cache.has(key))return cache.get(key)
   let pool=all.filter(x=>x.slot!==a.item.slot)
   if(mode.Set4&&a.item.set_name!==mode.Set4)pool=pool.filter(x=>x.set_name===mode.Set4)
   if(fields.some((_,i)=>i!==a.i&&!pool.some(t=>lookup.get(t.id).i===i)))return null
   if(mode.Set4){
     // If another slot must be the off-piece, all other slots must match.
     const missing=fields.map((_,i)=>i).filter(i=>i!==a.i&&!pool.some(t=>lookup.get(t.id).i===i&&t.set_name===mode.Set4))
     if(missing.length>1)return null
     if(missing.length)pool=pool.filter(t=>lookup.get(t.id).i===missing[0]||t.set_name===mode.Set4)
   }
   if(mode.Set22){
     // Exclude only companions that cannot participate in ANY legal 2+2.
     const [l,r]=mode.Set22
     const possible=(forced)=>{
       let states=new Set([0])
       for(let i=0;i<5;i++){
         const names=i===a.i?[a.item.set_name]:i===forced.i?[forced.set]:new Set(pool.filter(t=>lookup.get(t.id).i===i).map(t=>t.set_name))
         const next=new Set()
         for(const x of states)for(const name of names)next.add(x+(name===l?10:0)+(name===r?1:0))
         states=next
       }
       return [...states].some(x=>l===r?x>=44:x>=20&&x%10>=2)
     }
     const legal=new Map()
     pool=pool.filter(t=>{
       const i=lookup.get(t.id).i,k=i+'/'+t.set_name
       if(!legal.has(k))legal.set(k,possible({i,set:t.set_name}))
       return legal.get(k)
     })
   }
   cache.set(key,pool)
   return pool
 }
 // Keep the baseline set identity, even when the candidate is off-set.
 const frozen=fixed?{...cfg,algorithm:'Naive',filter:{auto_by_target_function:false},constraint:{set_mode:mode}}:cfg
 const batch=require('./batch'),workers=batch.pool()
 const statsRun={computed:0,reused:0,projected:0,merged:0,pruned:0}
 const {journal}=require('./incremental')
 const stats=Object.assign(statsRun,flags)
 const disk=resume&&fastMode?journal([revision,id,cfg,self,fixed,deep],stats,inventory,tick):null
 let total=0
 try{
 if(fastMode)tick(0,targets.length,'准备基准配装表达式')
 const project=fastMode?require('./auto/delta').deltaModel(wasm,cfg,base,ref,disk,stats,fixed):null
 for(const a of targets){
 tick(++total,targets.length,exact?'枚举重塑结果':'抽样预览')
 const others=self?[]:companion(a)
 if(!self&&(!others?.length||fields.some((_,i)=>i!==a.i&&!others.some(t=>lookup.get(t.id).i===i)))){counts?.exclude(a);continue}
 const plan=exact?null:samplePlan(a,m,random,overrides,draws)
 if(!exact&&!plan){skipped.push(a.no);continue}
 let fallback=fixed||self?0:ref
 if(!fixed&&!self&&base.includes(a.item)){
   const backup=ranked.find(r=>r[fields[a.i]]!==a.id)
   fallback=backup?.value??solve(all.filter(t=>t.id!==a.id))[0]?.value??0
 }
 const candidate=fixed?{...a,item:{...a.item,set_name:base[a.i].set_name}}:a
 const personal=evaluator?.make(a),items=new Map()
 function score(v){
   if(self)return personal(v)
   const variant={...candidate.item,sub_stats:a.item.sub_stats.map(([stat],j)=>[stat,v[j]])}
   const row=wasm.OptimizeSingleWasm.optimize(frozen,[...others,variant]).find(complete)
   if(fixed&&!row)throw Error('原生虚拟单件替换失败')
   return row?.value??0
 }
 const fast=project?.(candidate,score)
 const raw=a.normalTags.map(t=>t.value)
 const before=self?0:score(raw)
 let peak=-Infinity,rolls=plan?.rolls
 const results=pairs.map(pair=>({pair,gain:0,p:0,avg:0,mass:0}))
 function add(t,value,w){
   peak=Math.max(peak,value)
   const g=self?value:Math.max(value,fallback),r=self?g:g/ref-1
   t.mass+=w;t.avg+=g*w
   if(r>1e-10){t.p+=w;t.gain+=r*w}
 }
 function record(v,pairs,q){
   if(fast||evaluator?.weights){
     const value=fast?fast.evaluate(v):personal(v)
     stats.computed++
     if(fast)stats.projected++
     for(const [i,w] of pairs)add(results[i],value,w*q)
     return
   }
   const coords=v.map((x,j)=>Math.round(x*1e9))
   const key=coords.join(',')
   let t=items.get(key)
   if(!t){t={v:v.slice(),p:[0,0,0,0,0,0]};items.set(key,t)}else statsRun.merged++
   for(const [i,w] of pairs)t.p[i]+=w*q
 }
 if(exact){
   // Marginalize only proven irrelevant rolls, keeping the allocation probabilities.
   const used=evaluator?.weights?a.normalTags.map(t=>!!evaluator.weights[ids.indexOf(t.name)]):null
   rolls=require('./outcomes').outcomes({...a,forceN:overrides[a.id]},m,random,true,true,(v,q,probs)=>{
     if(q)record(v,probs,q)
   },true,used)
   if(!rolls){skipped.push(a.no);continue}
 }else results.forEach((t,i)=>{
   const order=t.pair.concat([0,1,2,3].filter(j=>!t.pair.includes(j)))
   for(let j=0;j<N;j++)record(plan.draw(order,j),[[i,1]],1/N)
 })
 if(items.size){
   const accept=(t,x)=>t.p.forEach((p,i)=>{if(p)add(results[i],x,p)})
   const pending=[...items.values()]
   stats.computed+=pending.length
   if(parallel&&pending.length>=32){
     const progress=(n,count,eta)=>tick(total,targets.length,'#'+a.no+' · '+n+'/'+count+' 组合 · 本件约余 '+eta+' 秒')
     await workers.run({a:candidate,cfg:frozen,others,base,ref,self,fixed},pending,accept,progress)
   }else for(const t of pending)accept(t,score(t.v))
 }
 fast?.verify()
 for(const t of results){
   if(!Number.isFinite(t.mass+t.avg+t.gain+t.p)||Math.abs(t.mass-1)>1e-7)throw Error('概率总和错误')
   t.cond=t.p?t.gain/t.p:null
 }
 rows.push({no:a.no,id:a.id,slot:a.position,setKey:a.setName,mainKey:a.mainTag.name,set:sets[a.setName]||a.setName,main:titles[a.mainTag.name]||a.mainTag.name,tags:a.normalTags.map(t=>[titles[t.name],t.value]),rolls,results,before,peak})
 }
 disk?.finish()
 }finally{disk?.close();await workers.close()}
 if(!rows.length)throw Error('没有可评价的重塑结果，请检查预设、套装条件及强化历史。')
 const route=fastMode?'自动搜索 · '+(fixed?'单件替换表达式':'单件增量表达式')+(stats.modelReuse?'（复用）':''):manual?'手动权重':evaluator?.weights?'原生生成权重 · 线性求值':'莫娜原生 '+require('./release.json').runtime+' · 逐次计算'
 return {selection:counts?.finish(rows,skipped),core,route,virtualSet:fixed,revision,statsRun,id,name,m,random,fixed,ref,target:label,base:base.map(t=>lookup.get(t.id).no),rows,skipped,self,weights:evaluator?.weights,exact,samples:exact?0:N,deep,generic:true}
}
module.exports={generic,input,samplePlan,design}
