const {field}=require('./models'),{keys,zero,range}=require('./base')
function prepare({cfg,list,set,sets,spec,dict,models},tick){
 const white=models[0].g.white,active=new Set(),special=new Set(),dims=new Set()
 for(let {g} of models){if(String(white)!=String(g.white))throw Error('white');for(let ax of g.axes)dims.add(ax.a)}
 const mins=[[0,'critical','crit_min'],[3,'hp','hp_min'],[6,'recharge','recharge_min']].filter(([a,k,f])=>cfg.constraint[f]>(a==6?1:0))
 mins.forEach(([j])=>dims.add(j))
 for(let k in dict){
  let [l,r,c,h]=k.split(',').map(Number),m=dict[k]
  if(!set)for(let a of [l,r])if(a&&m!==dict[[0,l==r?0:a==l?r:l,c,h]])active.add(a)
  if(c&&m!==dict[[l,r,0,h]])special.add(c)
  if(h&&m!==dict[[l,r,c,0]])special.add(h)
 }
 const axes=[...dims],fold=x=>axes.map(j=>x[j]+(j>=2&&j<=4?x[j+5]/white[j-2]:0))
 // Remove an axis only when fixed mains saturate it for every model.
 const plateau=axes.map(k=>{
 if(mins.some(m=>m[0]==k))return false
 let low=field.map((_,j)=>Math.min(...list.filter(a=>a.i==j).map(a=>a.item.main_stat[0]===keys[k]?a.item.main_stat[1]:0))).reduce((a,b)=>a+b,0)
 return models.every(({g})=>{let part=g.axes.find(x=>x.a==k)?.parts.at(-1);return !part||part.degree==0 && part.lo*range[k]<low})
 })
 function vec(tags){let v=zero();for(let [k,y] of tags){let j=keys.indexOf(k);if(j>=0)v[j]+=y}return fold(v).map((y,j)=>plateau[j]&&tags.length===1&&tags[0][1]===1?0:plateau[j]?(tags[0][0]===keys[axes[j]]?tags[0][1]:0):y)}
 for(let a of list){
  a.s=set?+(a.item.set_name===set):active.has(a.s)?a.s:0
  a.c=special.has(a.c)?a.c:0
  a.main=vec([a.item.main_stat]);a.v=vec([a.item.main_stat,...a.item.sub_stats])
  a.group=a.legal?[a.i,a.s,a.c].join():'inactive'
 }
 if(!set&&axes.length>1){
    if(axes.length>4)throw Error('自由配装有效维度过多')
    return {axes,mins,vec,...require('./indexed')(list,axes,dict,models,mins)}
 }
 const slots=field.map((_,j)=>list.filter(a=>a.legal&&a.i===j))
 const group=new Map(list.filter(a=>a.legal).map(a=>[a.group,a]))
 function dom(v,u){for(let j=0;j<v.length;j++)if(v[j]<u[j])return false;return true}
 // Keep only undominated real witnesses within the same compatible set state.
 function insert(rows,v,ids){
  for(let b of rows)if(dom(b.v,v))return
  for(let j=rows.length-1;j>=0;j--)if(dom(v,rows[j].v)){rows[j]=rows.at(-1);rows.pop()}
  rows.push({v,ids})
 }
 const empty=axes.map(()=>0),plus=(a,b)=>a.map((x,k)=>x+b[k])
 function groupSlot(slot){
  let res=new Map()
  for(let a of slot){if(!res.has(a.group))res.set(a.group,{s:a.s,c:a.c,n:0,rows:[]});let r=res.get(a.group);r.n++;insert(r.rows,a.v,[a.j])}
  return [...res.values()]
 }
 let bins={inactive:{n:1,bs:{}}},combos=0,states=0,nrows=0,slots2=slots.map(groupSlot)
 for(let p=0;p<5;p++){
  let dp=[{s:[],c:0,n:1,rows:[{v:empty,ids:[]}]}]
  for(let j of [4,2,3,0,1].filter(j=>j!=p)){
   const out=new Map()
   for(let b of dp)for(let a of slots2[j]){
    let s=a.s?b.s.concat(a.s).sort((a,b)=>a-b):b.s,c=a.c||b.c
    if(a.c&&b.c)throw Error('复合特殊主词条')
    if(set&&s.length<b.rows[0].ids.length)continue
    const k=c+'|'+s.join()
    if(!out.has(k))out.set(k,{s,c,rows:[],n:0})
    let q=out.get(k);q.n+=a.n*b.n
    for(let w of a.rows)for(let z of b.rows)insert(q.rows,plus(w.v,z.v),z.ids.concat(w.ids))
   }
   dp=[...out.values()]
  }
  states+=dp.length
  for(let [k,a] of group)if(a.i==p){
   let bs={},n=0
   for(let b of dp){
    let s=b.s.concat(a.s).sort((a,b)=>a-b),c=a.c||b.c,eff=[]
    if(set){if(b.s.length+a.s<4)continue;if(a.c&&b.c)throw Error('复合特殊主词条');eff=[sets.indexOf(set),sets.indexOf(set)]}
    else{for(let t=1;t<s.length;t++)if(s[t]&&s[t]==s[t-1]){eff.push(s[t]);t++}while(eff.length<2)eff.unshift(0)}
    let id=dict[[...eff,spec[c]?.startsWith('Healing')?0:c,spec[c]?.startsWith('Healing')?c:0]]
    if(id==null)throw Error('missing '+[s,c,eff])
    n+=b.n
    let rows=bs[id]??=[]
    for(let w of b.rows)insert(rows,w.v,w.ids)
   }
   bins[k]={n,bs};nrows+=Object.values(bs).reduce((s,b)=>s+b.length,0)
  }
  tick(0,list.length,'预计算公共配装 '+(p+1)+'/5')
 }
 combos=list.reduce((s,a)=>s+(a.legal?bins[a.group].n:0),0)/5
 return {bins,axes,combos,states,nrows,mins,vec}
}
module.exports=prepare
