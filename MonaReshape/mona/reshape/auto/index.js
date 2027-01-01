const {engine}=require('../engine')
const {input,design,samplePlan}=require('../generic')
const {journal}=require('../incremental')
const {setup,generate,field}=require('./models')
const {sum,range}=require('./base'),prepare=require('./prepare')
const {pairs,outcomes,titles,sets}=require('../outcomes')
const version=require('./version')

async function automatic(d,{name,id=1,only=0,exact=true,samples=64,m=4,random=true,overrides={},resume=false,cold=false},tick){
 const api=await engine()
 let {cfg,list,inventory,raw}=await input(d,id,name,null,api)
 const counts=only?null:require('../candidates').candidates(raw,inventory,list,cfg,true)
 cfg.algorithm='AStarV2'
 const stats={computed:0,reused:0,projected:0,merged:0,pruned:0}
 // A required four-piece set can leave at most one position off-set.
 const required=cfg.constraint.set_mode.Set4
 if(required){
   const slots=new Set(list.filter(a=>a.item.set_name===required).map(a=>a.i))
   if(slots.size<4)throw Error('主词条筛选后无法组成指定四件套')
   if(slots.size===4)list=list.filter(a=>{
     if(!slots.has(a.i)||a.item.set_name===required)return true
     counts?.exclude(a)
     return false
   })
 }
 const disk=resume&&!cold?journal([version,id,cfg],stats,inventory,tick):null
 try{
 tick(0,list.length,'分析目标函数和套装')
 const ctx=generate(api,setup(api,cfg,list),tick,disk),{models}=ctx
 tick(0,list.length,'预计算其他四件的合法搭配')
 const {axes,vec,bins,combos,nrows,mins}=prepare(ctx,tick)
 let evals=0,records=0,unique=0,discard=0
 const scores=models.map(({expr,g})=>{
  expr=expr.replace(/u\[(\d+)\]/g,(_,k)=>'u'+k)
  let vars=axes.map((k,j)=>'const u'+k+'=a['+j+']+b['+j+'];').join('')
  let guard=mins.map(([j,k,f])=>'if(u'+j+'<'+((cfg.constraint[f]-sum(g.root[k]))/(j==3?g.white[1]:1)-1e-12)+')return 0;').join('')
  return Function('a','b',vars+guard+'return '+expr)
 })
 for(let b of Object.values(bins)){b.rows=[];for(let [k,r] of Object.entries(b.bs))for(let z of r){z.fn=scores[k];b.rows.push(z)}}

 // Resolve exact crit boundaries in WASM. With MaxRecharge the candidate's
 // recharge is additive and does not affect the crit constraint.
 const crit=axes.indexOf(0),er=axes.indexOf(6),edge=new Map()
 if(cfg.constraint.crit_min>0){
  if(cfg.target_function.use_dsl||cfg.target_function.name!=='MaxRecharge'||!ctx.set||mins.length!==1||crit<0||er<0)throw Error('暴击约束需要原生搜索')
  for(const b of Object.values(bins)){
   b.limits=new Set(b.rows.map(row=>(cfg.constraint.crit_min-sum(models[0].g.root.critical)-row.v[crit]).toFixed(10)))
  }
 }
 function best(rows,x,a){
  if(a&&bins[a.group].limits?.has(x[crit].toFixed(10))){
   const k=a.group+':'+x[crit]
   if(!edge.has(k)){
    const pool=list.filter(b=>b.i!==a.i&&(a.s||b.s)).map(b=>b.item)
    const item={...a.item,sub_stats:[['CriticalRate',x[crit]-a.main[crit]]]}
    const r=api.OptimizeSingleWasm.optimize(cfg,pool.concat(item)).find(r=>field.every(k=>r[k]!=null))
    edge.set(k,r?[r.value-a.main[er],field.filter((_,j)=>j!==a.i).map(k=>list.find(b=>b.id===r[k]).j)]:null)
   }
   const hit=edge.get(k)
   return hit?[hit[0]+x[er],hit[1]]:[0,null]
  }
  let y=0,w=null
  for(let b of rows){let v=b.fn(x,b.v);if(v>y){y=v;w=b.ids}}
  evals+=rows.length
  return [y,w]
 }
 let base=list.map(a=>best(bins[a.group].rows,a.v,a)),ref=Math.max(...base.map(v=>v[0]))
 if(!(ref>0&&Number.isFinite(ref)))throw Error('基准校验失败')
 const top=base.findIndex(v=>v[0]===ref),equipment=[top,...base[top][1]].map(j=>list[j]).sort((a,b)=>a.i-b.i).map(a=>a.no)
 function verify(a,y,ids,v){
  if(!ids){if(y!==0)throw Error('配装缺失');return}
  const item=v?{...a.item,sub_stats:a.item.sub_stats.map(([k],j)=>[k,v[j]])}:a.item
  const pieces=ids.map(j=>list[j].item).concat(item)
  const r=api.OptimizeSingleWasm.optimize({...cfg,algorithm:'Naive'},pieces)[0]
  if(!r||!field.every(k=>r[k]!=null)||!(Math.abs(y-r.value)<=1e-8*Math.max(1,Math.abs(r.value))))throw Error('原生配装复核不一致')
 }
 verify(list[top],...base[top])
 const targets=only?list.filter(a=>a.no===Number(only)):list
 const N=[32,64,128,256,512].includes(samples)?samples:64,draws=exact?null:design(N)
 let done=0
 let rows=[],skipped=[]
 for(let a of targets){
  tick(++done,targets.length,exact?'自动搜索 · 枚举重塑结果':'自动搜索 · 抽样预览')
  let b=bins[a.group];if(!b.n){counts?.exclude(a);continue}
  let fallback=Math.max(0,...list.filter(o=>o.i==a.i&&o!=a).map(o=>base[o.j][0]))
  let sub=a.item.sub_stats,used=sub.map(([k])=>vec([[k,1]]).some(Boolean)),map=new Map()
  function record(v,q,ps){
   if(!q)return;records++
   let key=v.join(),z=map.get(key)
   if(!z){let x=vec([a.item.main_stat,...sub.map(([k],j)=>[k,v[j]])]);z={x,v:v.slice(),w:[0,0,0,0,0,0]};map.set(key,z)}
   for(let [k,p] of ps)z.w[k]+=q*p
  }
  let rolls
  if(exact)rolls=outcomes({...a,forceN:overrides[a.id]},m,random,true,true,record,true,used)
  else{
   const plan=samplePlan(a,m,random,overrides,draws)
   rolls=plan?.rolls
   if(plan)pairs.forEach((pair,i)=>{
     const order=pair.concat([0,1,2,3].filter(j=>!pair.includes(j)))
     for(let j=0;j<N;j++)record(plan.draw(order,j),1/N,[[i,1]])
   })
  }
  if(!rolls){skipped.push(a.no);continue}
  let all=[...map.values()],results=pairs.map(pair=>({pair,mass:0,avg:0,gain:0,p:0})),high=0
  unique+=all.length
  // Clip the bound to the best forced witness already found. Even if a
  // replacement loses to the backup we still report its actual peak.
  verify(a,...base[a.j])
  const seed=all.reduce((best,z)=>z.x.reduce((v,y,k)=>v+(y-best.x[k])/range[axes[k]],0)>0?z:best)
  const [first,ids]=best(b.rows,seed.x,a)
  high=first;a.high={y:first,w:ids,v:seed.v}
  const checked=axes.map(()=>0)
  for(let z of all)for(let k=0;k<axes.length;k++)checked[k]=Math.max(checked[k],z.x[k])
  if(!b.max){b.max=axes.map(()=>0);for(let r of b.rows)for(let k=0;k<axes.length;k++)b.max[k]=Math.max(b.max[k],r.v[k])}
  if(checked.some((x,k)=>!(x>=0&&x+b.max[k]<=range[axes[k]]+1e-10)))throw Error('词条超出公式验证区间')
  function solve(items,pool){
   if(!b.limits&&items.length>=12&&pool.length>=6){
    let lo=axes.map(()=>Infinity),hi=axes.map(()=>0)
    for(let z of items)for(let j=0;j<axes.length;j++){lo[j]=Math.min(z.x[j],lo[j]);hi[j]=Math.max(z.x[j],hi[j])}
    let low=Math.max(Math.min(high,fallback),best(pool,lo)[0])*(1-1e-11)
    evals+=pool.length
    pool=pool.filter(b=>b.fn(hi,b.v)>=low)
    if(pool.length>10&&items.length>36){
     let w=hi.map((v,j)=>(v-lo[j])/range[axes[j]]),k=w.indexOf(Math.max(...w))
     items.sort((a,b)=>a.x[k]-b.x[k]);let m=items.length>>1
     solve(items.slice(0,m),pool);solve(items.slice(m),pool);return
    }
   }
   for(let z of items){
    let [y,w]=best(pool,z.x,a),g=Math.max(y,fallback),r=g/ref-1
    if(!pool.length)discard++

    if(y>high){high=y;a.high={y,w,v:z.v}}
    for(let j=0;j<6;j++){let p=z.w[j],u=results[j];u.mass+=p;u.avg+=p*g;if(r>1e-10){u.p+=p;u.gain+=r*p}}
   }
  }
  solve(all.slice(),b.rows)
  for(let r of results){if(!(Math.abs(r.mass-1)<1e-7&&Number.isFinite(r.avg)))throw Error('mass');r.cond=r.p?r.gain/r.p:null}
  let pick=all[Math.floor(all.length/2)], [y,w]=best(b.rows,pick.x,a)
  verify(a,y,w,pick.v)
  verify(a,high,a.high.w,a.high.v)
  rows.push({no:a.no,id:a.id,slot:a.position,setKey:a.setName,mainKey:a.mainTag.name,
   set:sets[a.setName]||a.setName,main:titles[a.mainTag.name]||a.mainTag.name,
   tags:a.normalTags.map(t=>[titles[t.name],t.value]),rolls,results,before:base[a.j][0],peak:high})
 }
 if(!rows.length)throw Error('无可计算候选')
 Object.assign(stats,{computed:unique,merged:records-unique,pruned:discard,projected:evals,combos,nrows,models:models.length,modelReuse:!!ctx.reused})
 disk?.finish()
 return {selection:counts?.finish(rows,skipped),id,name,m,random,ref,rows,skipped,base:equipment,target:cfg.target_function.use_dsl?'DSL':cfg.target_function.name,
   core:'auto',route:'自动搜索 · '+models.length+' 个模型'+(ctx.reused?'（复用）':''),revision:version,statsRun:stats,
   deep:true,fixed:false,self:'',generic:true,exact,samples:exact?0:N}
 }finally{disk?.close()}
}
module.exports={automatic,version}
