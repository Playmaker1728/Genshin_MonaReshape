const {keys,zero,range,oracle}=require('./base')
const {build}=require('./graph')
const {extract}=require('./generate')
const {attach}=require('./models')

function totals(items){
 const main=zero(),subs=zero()
 for(const item of items){
  const [k,v]=item.main_stat,j=keys.indexOf(k)
  if(j>=0)main[j]+=v
  for(const [key,value] of item.sub_stats){
   const i=keys.indexOf(key)
   if(i<0)throw Error('未知副词条')
   subs[i]+=value
  }
 }
 return {main,subs,x:main.map((v,i)=>v+subs[i])}
}
function check(y,expected){
 if(!Number.isFinite(expected)||!Number.isFinite(y)||Math.abs(y-expected)>1e-9*Math.max(1,Math.abs(expected)))throw Error('虚拟配装与原生复核不一致')
}
// Set identities always come from the baseline. Only special mains change
// the model; ordinary mains are added to the numeric coordinates once.
function deltaModel(api,cfg,base,ref,disk,stats,fixed){
 const models=new Map()
 function model(items){
  const signature=['frozen',items.map(t=>[t.set_name,keys.includes(t.main_stat[0])?null:t.main_stat])]
  const key=JSON.stringify(signature)
  if(models.has(key))return models.get(key)
  const probe=oracle(api,cfg,items.map(item=>({item})))
  const cached=disk?.graphs(signature)
  const g=cached||build(api,probe,cfg)
  const {fn}=attach(g,extract(cfg))
  for(let k=0;k<12;k++){
   const x=range.map((v,j)=>v*((k*47+j*31+k*j*17)%103)/103)
   check(fn(x.concat(0,0,0)),probe.F(x))
  }
  if(!cached)disk?.graphs(signature,g)
  models.set(key,fn)
  stats.modelReuse=!!cached||!!stats.modelReuse
  stats.models=models.size
  return fn
 }
 const {main,subs,x:initial}=totals(base),baseline=model(base)
 check(baseline(initial),ref)
 const common=fixed?base.map((_,i)=>totals(base.filter((_,j)=>j!==i)).x):null
 return function make(a,native){
  const indices=a.item.sub_stats.map(([k])=>keys.indexOf(k))
  if(indices.length!==4||new Set(indices).size!==4||indices.some(i=>i<0))throw Error('无效候选副词条')
  const offset=fixed?common[a.i].slice():initial
  let fn=baseline
  if(fixed){
   const [key,value]=a.item.main_stat,i=keys.indexOf(key)
   if(i>=0)offset[i]+=value
   fn=model(base.map((t,j)=>a.i===j?a.item:t))
  }
  const x=offset.slice()
  let high=-Infinity,low=Infinity,highest,lowest
  function evaluate(v){
   for(let j=0;j<4;j++){
    const i=indices[j]
    x[i]=fixed?offset[i]+v[j]:main[i]+Math.max(0,subs[i]+(v[j]-a.normalTags[j].value))
   }
   const score=fn(x),y=fixed?score:score/ref-1
   if(!Number.isFinite(y))throw Error('虚拟配装结果无效')
   if(!highest)check(y,native(v))
   if(y>high){high=y;highest=v.slice()}
   if(y<low){low=y;lowest=v.slice()}
   return y
  }
  function verify(){
   if(highest)check(high,native(highest))
   if(lowest)check(low,native(lowest))
  }
  return {evaluate,verify}
 }
}
module.exports={deltaModel}
