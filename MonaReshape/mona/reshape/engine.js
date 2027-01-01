const fs=require('fs'),vm=require('vm')
const release=require('./release.json')
const read=f=>fs.readFileSync(f,'utf8')
async function engine(){
 const binary=fs.readFileSync('dist/'+release.wasm)
 if(require('node:crypto').createHash('sha256').update(binary).digest('hex')!==release.runtimeSha)
   throw Error('原生核心与 release.json 版本不符，请核对资源后再计算')
 return new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(Error('7.3.1 计算引擎初始化超时，请核对 dist 文件')),15000)
 const c=vm.createContext({console:{...console,error:(...args)=>{c.lastError=args.join(" ").split("Stack:")[0].slice(0,300)}},TextEncoder,TextDecoder,performance,Response,fetch:async url=>{
   if(url!=='/'+release.wasm){clearTimeout(timer);reject(Error('工作线程与原生核心版本不匹配'));return new Response(null,{status:404})}
   return new Response(binary,{headers:{'Content-Type':'application/wasm'}})
 },postMessage:()=>{clearTimeout(timer);resolve({...c.api,lastError:()=>c.lastError})}})
 c.self=c;c.importScripts=url=>vm.runInContext(read('dist'+url),c)
 vm.runInContext(read('dist/'+release.worker).replace('self.onmessage=function(t)','self.api=n;self.onmessage=function(t)'),c)
 })
}
const src=read('mona/src/utils/converter.ts')
function map(name){let i=src.indexOf('const '+name+':');return Function('return '+src.slice(src.indexOf('{',i),src.indexOf('}',i)+1))()}
const sets=map('nameMap'),slots=map('slotMap'),stats=map('statNameMap')
const tag=t=>[stats[t.name],t.value]
function art(a){return {id:a.id,level:a.level,star:a.star,set_name:sets[a.setName]||a.setName,slot:slots[a.position],main_stat:tag(a.mainTag),sub_stats:a.normalTags.map(tag)}}
function config(p){
 let c=p.constraint||{},s=(c.setNames||[]).map(x=>sets[x]||x),f=p.filter||{}
 let filter={auto_by_target_function:!!f.autoByTargetFunction}
 for(let k of ['sand','goblet','head'])if(f[k+'MainStats']?.length)filter[k+'_main_stat']=f[k+'MainStats'].map(x=>stats[x])
 return {character:p.character,weapon:p.weapon,buffs:(p.buffConfigGroups?.[p.activeBuffConfigGroupIndex??0]?.buffs??p.buffs??[]).filter(b=>!b.lock),target_function:{...p.targetFunction,use_dsl:!!(p.useDSL||p.targetFunction.use_dsl),dsl_source:p.dslSource??p.targetFunction.dsl_source??""},artifact_config:p.artifactEffectMode==='custom'?p.artifactConfig:null,algorithm:p.algorithm||"AStarV2",filter,constraint:{set_mode:s.length===1?{Set4:s[0]}:s.length===2?{Set22:s}:'Any',hp_min:c.minHp,atk_min:c.minAtk,def_min:c.minDef,recharge_min:c.minRecharge,em_min:c.minElementalMastery,crit_min:c.minCritical,crit_dmg_min:c.minCriticalDamage}}
}
module.exports={engine,art,config,stats}

