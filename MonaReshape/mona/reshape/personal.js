// Frozen optimal build. Scores are changes from the observed item, never upgrades to the actual build.
const {ids,stats}=require('./outcomes')
const {stats:map}=require('./engine')
const means=stats.map((row,i)=>row.slice(1).reduce((a,b)=>a+b)/4/([3,5,7,8].includes(i)?100:10000))
function personal(kind,weights,wasm,cfg,base,ref){
 const manual=kind==='manual'
 const tags=base.flatMap(t=>t.sub_stats)
 const totals=ids.map(id=>tags.reduce((s,[k,x])=>s+(k===map[id]?x:0),0))
 // Combine duplicate stat types so a negative change never creates a negative substat.
 if(manual)base=[{sub_stats:[]}]
 const template=base.map(t=>({...t,sub_stats:t.sub_stats.map(([key])=>[key,0])}))
 const flat=template.flatMap(t=>t.sub_stats)
 const fields=ids.map(id=>{
   let t=flat.find(t=>t[0]===map[id])
   if(!t){t=[map[id],0];template[0].sub_stats.push(t)}
   return t
 })
 const frozen={...cfg,algorithm:cfg.algorithm||'AStarV2',filter:{auto_by_target_function:false},constraint:{set_mode:cfg.constraint.set_mode}}
 function value(changes){
   fields.forEach((t,i)=>t[1]=totals[i])
   for(const [i,x] of changes)fields[i][1]=Math.max(0,totals[i]+x)
   const row=wasm.OptimizeSingleWasm.optimize(frozen,template)[0]
   if(!row||!Number.isFinite(row.value))throw Error('无法评价虚拟属性，请换用手动权重。')
   return row.value/ref-1
 }
 if(!manual&&Math.abs(value([]))>1e-8)throw Error('虚拟属性基准与原配装不符，已停止。')
 if(manual&&(!Array.isArray(weights)||weights.length!==10||weights.some(x=>!Number.isFinite(x)||x<0)||!weights.some(x=>x>0)))throw Error('请输入十项非负权重，至少一项大于零。')
 const w=manual?weights:kind==='delta'?null:means.map((mu,i)=>{
   const x=totals[i]
   if(kind==='remove'&&x>0)return -value([[i,-x]])*mu/x
   const down=Math.min(x,mu)
   return (value([[i,mu]])-value([[i,-down]]))*mu/(mu+down)
 })
 if(w&&w.every(x=>Math.abs(x)<1e-12))throw Error('全部词条收益为零，请检查目标或改用手动权重。')
 return {weights:w,virtual(a){
   // Move the ten accumulated substats, in the original addition order,
   // to one carrier so independent deltas cannot cross-pair in the optimizer.
   const keys=flat.map(t=>[t[0],fields.indexOf(t)])
   const idx=a.normalTags.map(t=>ids.indexOf(t.name))
   return {config:frozen,template:template[0],fixed:template.slice(1).map(t=>({...t,sub_stats:[]})),convert(v){
     const x=totals.slice()
     idx.forEach((i,j)=>x[i]=Math.max(0,totals[i]+(v[j]-a.normalTags[j].value)))
     return keys.map(([k,i])=>[k,i<0?0:x[i]])
   }}
 },make(a){
   const idx=a.normalTags.map(t=>ids.indexOf(t.name))
   if(w)return v=>{
     let sum=0
     for(let j=0;j<4;j++){
       const i=idx[j]
       sum+=(v[j]-a.normalTags[j].value)*w[i]/means[i]
     }
     return sum
   }
   return v=>value(idx.map((i,j)=>[i,v[j]-a.normalTags[j].value]))
 }}
}
module.exports={personal,means}
