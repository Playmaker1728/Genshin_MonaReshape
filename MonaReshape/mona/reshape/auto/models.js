const {oracle,range,keys,zero}=require('./base')
const {build}=require('./graph'),{emit,extract}=require('./generate')
const field=['flower','feather','sand','goblet','head']
function setup(api,cfg,list){
 const set=cfg.constraint.set_mode.Set4
 if(!set&&cfg.constraint.set_mode!=='Any')throw Error('套装模式需原生搜索')
 if(Object.entries(cfg.constraint).some(([k,v])=>v>0&&!['hp_min','crit_min','recharge_min'].includes(k)))throw Error('面板约束需原生搜索')
 const sets=['',...new Set(list.map(a=>a.item.set_name))],spec=['',...new Set(list.map(a=>a.item.main_stat).filter(([k])=>!keys.includes(k)).map(String))]
 spec.sort((a,b)=>Number(a.startsWith('Healing'))-Number(b.startsWith('Healing')))
 const mask=field.map((_,j)=>list.find(a=>a.i===j).item)
 const valid=new Map()
 for(let [j,a] of list.entries()){
   a.j=j;a.s=sets.indexOf(a.item.set_name);a.c=Math.max(0,spec.indexOf(String(a.item.main_stat)))
   let k=a.i+':'+a.item.main_stat[0]
   if(a.c&&a.i!==3&&!(a.i===4&&spec[a.c].startsWith('Healing')))throw Error('未知特殊主词条')
  if(!valid.has(k)){
     let p=mask.slice();p[a.i]=a.item
     valid.set(k,!cfg.filter.auto_by_target_function||api.OptimizeSingleWasm.optimize({...cfg,algorithm:'Naive',constraint:{set_mode:'Any'}},p)[0]?.[field[a.i]]===a.id)
   }
   a.legal=valid.get(k)
 }
 if(set&&!sets.includes(set)||field.some((_,j)=>!list.some(a=>a.i===j&&a.legal)))throw Error('没有合法配装')
 if(sets.length>128||spec.length>16||list.length>5000)throw Error('超出预计算容量')
 return {cfg,list,set,sets,spec}
}
// Cached graphs are data only. Never load executable code from the cache.
function attach(g,src){
 const finite=x=>{if(!Number.isFinite(x))throw Error('模型数据异常')}
 g.white.forEach(finite);g.values.forEach(finite)
 if(g.axes.length>7||g.values.length>5000)throw Error('表达式过大')
 let size=1
 for(const ax of g.axes){
  if(!Number.isInteger(ax.a)||ax.a<0||ax.a>6||ax.stride!==size)throw Error('无效变量')
  finite(ax.den);ax.nodes.forEach(finite);size*=ax.nodes.length
  if(size>5000||ax.parts.length>12)throw Error('分段过多')
  for(let p of ax.parts){
   finite(p.hi)
   if(!Number.isInteger(p.degree)||p.degree<0||p.degree>3||!Number.isInteger(p.offset))throw Error('无效分段')
  }
 }
 if(size!==g.values.length)throw Error('表达式缺项')
 const {expr,init}=emit(g,src),fn=Function('x',init+'return '+expr)
 for(let k=0;k<12;k++){
   let x=range.map((v,j)=>v*((k*47+j*31+k*j*17)%103)/103).concat(0,0,0)
   let y=fn(x)
   if(!Number.isFinite(y)||y<0)throw Error('无效目标')
   for(let ax of g.axes){
    const z=x.slice();z[ax.a]=Math.min(range[ax.a],z[ax.a]+range[ax.a]/30)
    if(!(fn(z)>=y-1e-9*Math.max(1,y)))throw Error('非单调目标')
   }
 }
 return {g,expr,fn}
}
function generate(api,ctx,tick,disk){
 const {cfg,list,set,sets,spec}=ctx,dict={},models=[],cache=new Map()
 // The journal scope already includes the entire native preset and runtime.
 const signature=[sets,spec,field.map((_,j)=>[...new Set(list.filter(a=>a.i===j).map(a=>a.s+':'+a.c))].sort())]
 const cached=disk?.graphs(signature)
 if(cached){
   const src=extract(cfg)
   return {...ctx,models:cached.graphs.map(g=>attach(g,src)),dict:cached.dict,reused:true}
 }
 const pieces=field.map((_,j)=>structuredClone(list.find(a=>a.i===j)))
 const src=extract(cfg),opts={...cfg,algorithm:'Naive',constraint:{set_mode:cfg.constraint.set_mode},filter:{auto_by_target_function:false}}
 const tests=[zero(),[.06,.33,.17,.31,.25,61,.25],[.25,.61,.52,.5,.5,310,.6],[.57,1.1,.9,.71,.85,570,1.25],[1.01,2.1,2.51,2,2,1120,1.8],[.39,1.41,.35,.25,.4,147,.42]]
 const base=pieces.map(a=>keys.includes(a.item.main_stat[0])?[a.item.main_stat[0],0]:['ATKPercentage',0])
 let done=0
 function add(s1,s2,c,h){
  if(++done%300===0)tick(0,list.length,'识别套装与目标 · '+done+' 组')
  let used=[s1,s2].filter(Boolean),free=sets.map((_,j)=>j).filter(j=>j&&!used.includes(j))
  let ids=used.flatMap(j=>[j,j]).concat(free)
  if(ids.length<5&&set)ids.push(s1)
  if(ids.length<5)throw Error("套装样本不足")
  for(let [j,a] of pieces.entries()){
   a.item.set_name=sets[ids[j]]
   let special=j==3?c:j==4?h:0
   a.item.main_stat=special?list.find(b=>b.c==special).item.main_stat:base[j]
  }
  let ys=tests.map(x=>{pieces.forEach((p,j)=>p.item.sub_stats=keys.slice(j*2,j*2+2).map((k,l)=>[k,x[j*2+l]||0]));return api.OptimizeSingleWasm.optimize(opts,pieces.map(a=>a.item))[0]?.value})
  let key=ys.map(y=>y.toPrecision(13)).join(),id=cache.get(key)
  if(id==null){
    const o=oracle(api,cfg,pieces),model=attach(build(api,o,cfg),src),fn=model.fn
    id=models.length
    models.push(model);cache.set(key,id)
    for(let k=0;k<30;k++){let x=range.map((v,j)=>v*((k*47+j*31+k*j*17)%103)/103),y=o.F(x),z=fn(x.concat(0,0,0));if(!(Math.abs(z/y-1)<=1e-8))throw Error('模型交叉验证失败')}
  }
  for(let [j,x] of tests.entries()){let v=models[id].fn(x.concat(0,0,0));if(!(Math.abs(v/ys[j]-1)<=1e-8))throw Error('分组验证失败')}
  dict[[s1,s2,c,h]]=id
 }
 let cups=[...new Set(list.filter(a=>a.i==3).map(a=>a.c))],heads=[...new Set(list.filter(a=>a.i==4).map(a=>a.c))]
 let choices=set?[sets.indexOf(set)]:sets.map((_,j)=>j).filter(j=>!j||new Set(list.filter(a=>a.s===j).map(a=>a.i)).size>=2)
 for(let l of choices)for(let r of choices)if(l<=r&&(!l||l!==r||new Set(list.filter(a=>a.s===l).map(a=>a.i)).size>=4))for(let c of cups)for(let h of heads)add(l,r,c,h)

 disk?.graphs(signature,{graphs:models.map(m=>m.g),dict})
 return {...ctx,models,dict}
}
module.exports={setup,generate,field}
