// Character-independent path. The WASM optimizer owns all stat and damage rules.
const {engine,config,art}=require('./engine')
const {identify,positions}=require('./search')
const {pairs,histories,ids,stats,titles,sets}=require('./outcomes')
const fs=require('fs')
const fields=['flower','feather','sand','goblet','head']
const complete=row=>fields.every(k=>row[k]!=null)&&Number.isFinite(row.value)
const validSet=(pieces,mode)=>{
 const n=s=>pieces.filter(t=>t.set_name===s).length
 if(mode.Set4)return n(mode.Set4)>=4
 if(mode.Set22){let [l,r]=mode.Set22;return l===r?n(l)>=4:n(l)>=2&&n(r)>=2}
 return true
}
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
function input(d,id,name,self){
 const p=d['mona_account_presets_'+id]?.[name]?.item
 if(!p?.targetFunction||!p.character||!p.weapon)throw Error('预设不完整，请在计算器中补全角色、武器和目标并保存。')
 const cfg=config(p)
 if(cfg.target_function.use_dsl&&!cfg.target_function.dsl_source?.trim())throw Error('该预设启用了 DSL，但未保存表达式。')
 const raw=Object.values(d['mona_account_artifacts_'+id]).flat().map(a=>({...a}))
 identify(raw,JSON.parse(fs.readFileSync('data/old.json')).find(x=>x.name===d.mona_accounts.allAccounts.find(x=>x.id==id).name)?.list||[])
 const inventory=raw.filter(a=>!a.omit&&a.level===20&&a.star===5).map(a=>({...a,i:positions.indexOf(a.position),item:art(a)}))
 const list=inventory.filter(a=>{
 const allowed=cfg.filter[fields[a.i]+'_main_stat']
 return !allowed?.length||allowed.includes(a.item.main_stat[0])
 })
 if(self!=='manual'&&fields.some((_,i)=>!list.some(a=>a.i===i)))throw Error('主属性筛选后部分部位缺少五星满级圣遗物。')
 return {cfg,list,inventory}
}
async function generic(d,{id=1,name,m=4,random=true,fixed=false,overrides={},samples=64,only=0,deep=false,burst=false,self='',weights,exact=true,parallel=true,core='native',resume=false,reference=true,algorithm='AStarV2'},tick=()=>{}){
 if(self&&!['manual','both','remove','delta'].includes(self))throw Error('未知单件策略')
 const revision=['native-14',core]
 const manual=self==='manual'
 const {cfg,list,inventory}=input(d,id,name,self),wasm=manual?null:await engine()
 if(!['AStar','AStarV2','AStarMobile','Naive'].includes(algorithm))throw Error('不支持的配装算法')
 cfg.algorithm=algorithm
 const candidates=self?inventory:list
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
 tick(0,list.length,'正在用莫娜搜索仓库基准 · '+label)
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
 const targets=only?candidates.filter(a=>a.no===Number(only)):candidates
 if(!targets.length)throw Error('该编号不在当前预设允许的满级候选中。')
 function companion(a){
 const key=[a.i,mode.Set4?a.item.set_name===mode.Set4:a.item.set_name,a.item.main_stat[0]].join('/')
 if(cache.has(key))return cache.get(key)
 const others=base.filter((_,i)=>i!==a.i)
 if(fixed)return validSet([...others,a.item],mode)?others:null
 let pool=all.filter(x=>x.slot!==a.item.slot)
 if(mode.Set4&&a.item.set_name!==mode.Set4)pool=pool.filter(x=>x.set_name===mode.Set4)
 if(fields.some((_,i)=>i!==a.i&&!pool.some(t=>lookup.get(t.id).i===i)))return null
 if(deep){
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
 // Keep several alternatives per slot from the native best builds.
 // Include required set pieces even when the former best used an off-piece.
 const choices=fields.map(()=>new Map())
 const append=t=>{const i=lookup.get(t.id).i;if(i!==a.i)choices[i].set(t.id,t)}
 others.forEach(append)
 for(const r of ranked)for(const t of values(r)){
 let i=lookup.get(t.id).i
 if(choices[i].size<3)append(t)
 }
 for(let i=0;i<5;i++)if(i!==a.i){
 const candidates=pool.filter(t=>lookup.get(t.id).i===i)
 if(!candidates.length){cache.set(key,null);return null}
 for(const set of mode.Set4?[mode.Set4]:mode.Set22||[]){
 if(![...choices[i].values()].some(t=>t.set_name===set)){
 // Force this set with the native optimizer when a displaced piece is required.
 let forced=candidates.filter(t=>t.set_name===set)
 if(!forced.length)continue
 const options=solve([...pool.filter(t=>t.slot!==forced[0].slot),...forced,a.item])
 for(const r of options.slice(0,6))for(const t of values(r))if(choices[lookup.get(t.id).i].size<5)append(t)
 for(const t of forced.slice(0,3))append(t)
 }
 }
 }
 if(!validSet([...aSubset(choices),a.item],mode)){cache.set(key,null);return null}
 let result=aSubset(choices).filter(t=>pool.includes(t))
 cache.set(key,result)
 return result
 }
 function aSubset(choices){return choices.flatMap(group=>[...group.values()])}
 const batch=require('./batch'),workers=batch.pool()
 const statsRun={computed:0,reused:0,projected:0,merged:0,pruned:0}
 const {journal,signature}=require('./incremental')
 const stats=Object.assign(statsRun,{...flags,rowsReused:0,restricted:0,batches:0,batched:0,refilled:0})
 const disk=resume&&!reference&&(exact||!evaluator?.weights)?journal([revision,id,cfg,self,fixed,deep],stats,inventory,tick):null
 const idsByItem=new Map(all.map(t=>[t.id,signature(t)]))
 const env=self?[base.map(signature),ref,evaluator.weights]:null
 let total=0
 try{
 for(const a of targets){
 tick(++total,targets.length,exact?'枚举重塑结果':'抽样预览')
 const others=self?[]:companion(a)
 if(!self&&!others?.length)continue
 const plan=exact?null:samplePlan(a,m,random,overrides,draws)
 if(!exact&&!plan){skipped.push(a.no);continue}
 let fallback=fixed||self?0:ref
 if(!fixed&&!self&&base.includes(a.item)){
   const backup=ranked.find(r=>r[fields[a.i]]!==a.id)
   fallback=backup?.value??solve(all.filter(t=>t.id!==a.id))[0]?.value??0
 }
 const memo=disk?.item(a,others,env,[m,random,exact,exact?0:N,overrides[a.id]],ref,fallback)
 const savedRow=memo?.readRow()
 if(savedRow){
   rows.push({...savedRow,id:a.id,no:a.no})
   stats.rowsReused++;stats.reused++
   continue
 }
 const personal=evaluator?.make(a),items=new Map()
 function score(v,pool=others,detail=false){
   if(self)return personal(v)
   const variant={...a.item,sub_stats:a.item.sub_stats.map(([stat],j)=>[stat,v[j]])}
   const row=optimize([...pool,variant])[0]
   return detail?[row?.value??0,row&&fields.filter((k,i)=>i!==a.i).map(k=>row[k])]:row?.value??0
 }
 const raw=a.normalTags.map(t=>t.value)
 const before=score(raw)
 let peak=-Infinity,rolls=plan?.rolls
 const results=pairs.map(pair=>({pair,gain:0,p:0,avg:0,mass:0}))
 function add(t,value,w){
   peak=Math.max(peak,value)
   const g=self?value:Math.max(value,fallback),r=self?g:g/ref-1
   t.mass+=w;t.avg+=g*w
   if(r>1e-10){t.p+=w;t.gain+=r*w}
 }
 function record(v,pairs,q){
   if(evaluator?.weights){
     const value=personal(v)
     for(const [i,w] of pairs)add(results[i],value,w*q)
     return
   }
   const coords=v.map((x,j)=>Math.round(x*1e9))
   const key=coords.join(',')
   let t=items.get(key)
   if(!t){t={key,coords,sum:coords.reduce((a,b)=>a+b,0),v:v.slice(),p:[0,0,0,0,0,0]};items.set(key,t)}else statsRun.merged++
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
   const pools=memo?.load(items,deep&&!self&&!fixed)||[]
   const allEntries=[...items.values()]
   stats.reused+=allEntries.filter(t=>t.saved!=null).length
   let checkpoint=Date.now()
   const progress=(n,count,eta)=>tick(total,targets.length,'#'+a.no+' · '+n+'/'+count+' 组合 · 本件约余 '+eta+' 秒 · 已复用 '+stats.reused)
   async function calculate(pending){
     if(!pending.length)return
     const incremental=pending.filter(t=>t.lower!=null)
     const jobs=[[others,pending.filter(t=>t.lower==null)]]
     for(const t of incremental)t.saved=t.lower
     for(const pool of pools)if(fields.every((_,i)=>i===a.i||pool.some(t=>lookup.get(t.id).i===i)))jobs.push([pool,incremental])
     stats.restricted+=incremental.length
     for(const [pool,part] of jobs){
       if(!part.length)continue
       stats.computed+=part.length
       function acceptValue(t,result){
         if(self){t.saved=result;return}
         const [x,ids]=result
         if(t.saved==null||x>t.saved){
           t.saved=x;t.witness=ids?.map(id=>idsByItem.get(id))
         }
       }
       if(parallel&&part.length>=32)await workers.run({a,cfg,others:pool,base,ref,self},part,acceptValue,(...args)=>{
         progress(...args)
         // A lower bound is not a finished optimum until all added slots have run.
         if(memo&&!incremental.length&&Date.now()-checkpoint>=8000){
           memo.save(allEntries)
           checkpoint=Date.now()
         }
       },stats)
       else for(const t of part)acceptValue(t,score(t.v,pool,true))
     }
   }
   await calculate(allEntries.filter(t=>t.saved==null))
   memo?.save(allEntries)
   for(const t of allEntries)accept(t,t.saved)
 }
 for(const t of results){
   if(Math.abs(t.mass-1)>1e-7)throw Error('概率总和错误')
   t.cond=t.p?t.gain/t.p:null
 }
 rows.push({no:a.no,id:a.id,slot:a.position,setKey:a.setName,mainKey:a.mainTag.name,set:sets[a.setName]||a.setName,main:titles[a.mainTag.name]||a.mainTag.name,tags:a.normalTags.map(t=>[titles[t.name],t.value]),rolls,results,before,peak})
 memo?.saveRow(rows.at(-1))
 }
 disk?.finish()
 }finally{disk?.close();await workers.close()}
 if(!rows.length)throw Error('该范围没有能组成套装且可反推的候选，请检查预设或编号。')
 const route=manual?'手动权重':'莫娜原生 '+require('./release.json').runtime+' · 逐次计算'
 return {core,route,revision,statsRun,id,name,m,random,fixed,ref,target:label,base:base.map(t=>lookup.get(t.id).no),rows,skipped,self,weights:evaluator?.weights,exact,samples:exact?0:N,deep,generic:true}
}
module.exports={generic,input,samplePlan,design}
