const {positions}=require('./search')
const {sets,titles}=require('./outcomes')
const {stats}=require('./engine')
const labels=['生之花','死之羽','时之沙','空之杯','理之冠']

// Count exclusions where they occur. Panel checks apply to individual
// outcomes, not to the eligibility of a whole candidate.
function candidates(raw,inventory,list,cfg,full){
 const mode=cfg.constraint.set_mode
 const pair=mode.Set22
 const four=mode.Set4||(pair&&pair[0]===pair[1]?pair[0]:null)
 const required=!full?[]:four?[four]:pair||[]
 const names=required.map(set=>{
   const a=inventory.find(x=>x.item.set_name===set)
   return sets[a?.setName]||set
 })
 const slots=positions.map((key,i)=>{
   const items=list.filter(a=>a.i===i)
   return {key,main:items.length,inside:required.map(k=>items.filter(a=>a.item.set_name===k).length),excluded:0,ranked:0}
 })
 function explainGap(i){
   const slot=positions[i],label=labels[i]
   const present=inventory.filter(a=>a.i===i&&a.item.set_name===four)
   if(!present.length)return names[0]+'的'+label+'没有未锁定的满级五星。'
   const keys=cfg.filter[(slot==='cup'?'goblet':slot)+'_main_stat']
   const allowed=keys?.map(k=>titles[Object.keys(stats).find(x=>stats[x]===k)]||k)
   const found=[...new Set(present.map(a=>titles[a.mainTag.name]||a.mainTag.name))]
   return '「'+names[0]+'」的'+label+'仅有'+found.join('、')+'，'+(allowed?'预设要求'+allowed.join('或'):'未通过自动主词条筛选')+'。'
 }
 const missing=slots.flatMap((s,i)=>s.inside[0]===0?[i]:[])
 const locked=raw.filter(a=>a.omit).length
 const info={total:raw.length,locked,under:raw.length-locked-inventory.length,eligible:inventory.length,
   main:list.length,excluded:0,slots,names,full,reason:''}
 if(full&&four&&missing.length>1)throw Error('主词条合格 '+list.length+' 件，'+names[0]+'缺少符合条件的'+missing.map(i=>labels[i]).join('、')+'，无法组成四件套。')
 function exclude(a){
   slots[a.i].excluded++
   info.excluded++
 }
 function finish(rows,skipped){
   for(const a of rows)slots[positions.indexOf(a.slot)].ranked++
   info.ranked=rows.length
   info.skipped=skipped.length
   info.groups=rows.reduce((n,r)=>n+r.results.length,0)
   if(info.main!==info.excluded+info.skipped+info.ranked)throw Error('候选统计与计算范围不一致')
   if(!full)info.reason='此方法不按候选套装筛除圣遗物。'
   else if(!required.length)info.reason='预设不限套装。'
   else if(four){
     info.reason=missing.length?explainGap(missing[0])+'散件只能放在'+labels[missing[0]]+'，其余四个部位必须使用套内件。':
       '「'+names[0]+'」的五个部位都有符合条件的套内件，任一部位都能使用散件。'
   }else info.reason=names.join(' + ')+(info.excluded?' 要求各两件。被排除的候选无法与其余四个部位凑齐两套二件效果。':' 各两件，所有候选均有可行搭配。')
   return info
 }
 return {exclude,finish}
}
module.exports={candidates}
