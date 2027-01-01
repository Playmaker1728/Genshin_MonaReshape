const slots={flower:'生之花',feather:'死之羽',sand:'时之沙',cup:'空之杯',head:'理之冠'}
const ids='critical criticalDamage attackPercentage attackStatic lifePercentage lifeStatic defendPercentage defendStatic elementalMastery recharge'.split(' ')
const titles=Object.fromEntries(ids.map((k,i)=>[k,stats[i][0]]))
Object.assign(titles,{thunderBonus:'雷伤',fireBonus:'火伤',waterBonus:'水伤',iceBonus:'冰伤',windBonus:'风伤',rockBonus:'岩伤',dendroBonus:'草伤',physicalBonus:'物伤',cureEffect:'治疗加成'})
const sets={heartOfTheFurnace:'炉火融炼之心',scarletProof:'血红之证',ADayCarvedFromRisingWinds:'风起之日',DisenchantmentInDeepShadow:'影中沉凝的幻灭',AubadeOfMorningstarAndMoon:'晨星与月的晓歌',MarechausseeHunter:'逐影猎人',emblemOfSeveredFate:'绝缘之旗印',GildedDreams:'饰金之梦',tenacityOfTheMillelith:'千岩牢固',ScrollOfTheHeroOfCinderCity:'烬城勇者绘卷',shimenawaReminiscence:'追忆之注连',gladiatorFinale:'角斗士的终幕礼',ObsidianCodex:'黑曜秘典',wandererTroupe:'流浪大地的乐团',viridescentVenerer:'翠绿之影',DeepwoodMemories:'深林的记忆',noblesseOblige:'昔日宗室之仪',GoldenTroupe:'黄金剧团',thunderingFury:'如雷的盛怒',instructor:'教官',blizzardStrayer:'冰风迷途的勇士',maidenBeloved:'被怜爱的少女',crimsonWitch:'炽烈的炎之魔女',FragmentOfHarmonicWhimsy:'谐律异想断章',paleFlame:'苍白之火',heartOfDepth:'沉沦之心',VourukashasGlow:'花海甘露之光',lavaWalker:'渡过烈火的贤人',EchoesOfAnOffering:'来歆余响',NymphsDream:'水仙之梦',FlowerOfParadiseLost:'乐园遗落之花',DesertPavilionChronicle:'沙上楼阁史话',NighttimeWhispersInTheEchoingWoods:'回声之林夜话',SpinMoonSerenade:'纺月的夜歌',RealmMirrorNight:'穹境示现之夜'}
const units=t=>t.name.endsWith('Static')||t.name==='elementalMastery'?1:100
const tagVal=t=>+(t.value*units(t)).toFixed(6)
const ready=a=>a.star===5&&a.level===20
const baseConfig=()=>({w:[1,1,.8,.2,0,0,0,0,.5,.5],mode:'own',strategy:'gain',m:2,random:0,H:6,L:1,same:true})
function validate(a){
 const valid=t=>t&&typeof t.name==='string'&&t.name&&Number.isFinite(t.value)&&t.value>=0
 if(!a||!Object.hasOwn(slots,a.position)||!Number.isInteger(a.star)||a.star<1||a.star>5||!Number.isInteger(a.level)||a.level<0||a.level>20||!valid(a.mainTag)||typeof a.setName!=='string'||!a.setName.trim()||!Array.isArray(a.normalTags)||a.normalTags.length>4||ready(a)&&a.normalTags.length!==4||!a.normalTags.every(t=>valid(t)&&ids.includes(t.name))||new Set(a.normalTags.map(t=>t.name)).size!==a.normalTags.length)throw Error('字段、等级或副词条异常')
}
function parseMona(d){
 let list=[]
 for(let position in slots){
 const items=d[position]??[]
 if(!Array.isArray(items))throw Error(position+' 格式错误')
 items.forEach((item,i)=>{
 try{let a={...item,position,lock:!!(item.lock||item.locked),manual:null}
 if(item.position&&item.position!==position)throw Error('部位不符')
 validate(a);list.push(a)}catch(e){throw Error(slots[position]+' 第 '+(i+1)+' 件：'+e.message)}
 })
 }
 if(!list.length)throw Error('未找到 Mona 五部位数组')
 return list
}
// Enumerate ordered rolls once. Match rounded display values with tolerance for hidden decimals.
const catalog=stats.map((row,i)=>{
 let out=[]
 function add(n,sum,first){out.push({n,sum,first});if(n<6)for(let k=0;k<4;k++)add(n+1,sum+row[k+1],first??k)}
 for(let k=0;k<4;k++)add(1,row[k+1],k)
 return out
})
const matches=new Map()
function possible(t){
 let i=ids.indexOf(t.name),x=tagVal(t)*100,key=i+':'+x
 if(matches.has(key))return matches.get(key)
 let map=new Map()
 for(let r of catalog[i]){
 if(Math.abs(x-r.sum)>(units(t)===1?50:5)+.51*r.n)continue
 let k=r.n*10+r.first
 if(!map.has(k))map.set(k,{n:r.n,first:r.first,count:0})
 map.get(k).count++
 }
 let v=[...map.values()];matches.set(key,v);return v
}
function histories(a){
 if(a.manual&&a.manual.f.every(k=>k>=0))return [a.manual]
 let out=[]
 function visit(j,n,c,f,q){
 if(n+4-j>9)return
 if(j===4){if(n>=8)out.push({n:n-4,c,f,q:q*[24,120][n-8]/4**(2*n-4)});return}
 for(let r of possible(a.normalTags[j]))if(!a.manual||(a.manual.c[j]===r.n-1&&(a.manual.f[j]<0||a.manual.f[j]===r.first)))visit(j+1,n+r.n,[...c,r.n-1],[...f,r.first],q*r.count/[1,1,2,6,24,120][r.n-1])
 }
 visit(0,0,[],[],1)
 return out
}
function values(a,cfg){
 let ix=a.normalTags.map(t=>ids.indexOf(t.name)),w=ix.map(i=>Math.round(cfg.w[i]*1e5)*10)
 let rolls=ix.map((i,j)=>cfg.random?rollScores(w[j]/10,i):[w[j]])
 let cases=new Map(),hs=histories(a)
 for(let h of hs){
 let b=0,g=0
 for(let j=0;j<4;j++){
 b+=rolls[j][cfg.random?h.f[j]:0]
 g+=cfg.random?Math.round(w[j]*400*tagVal(a.normalTags[j])/stats[ix[j]].slice(1).reduce((x,y)=>x+y)):w[j]*(1+h.c[j])
 }
 let k=[b,g,h.n].join()
 if(!cases.has(k))cases.set(k,{b,g,n:h.n,q:0})
 cases.get(k).q+=h.q
 }
 let cs=[...cases.values()],sum=cs.reduce((v,h)=>v+h.q,0)
 for(let h of cs)h.q/=sum
 return {a,rolls,cs,score:cs.reduce((v,h)=>v+h.g*h.q,0),counts:[...new Set(hs.map(h=>h.c.join('/')))],ns:[...new Set(cs.map(h=>h.n))],uncertain:cs.length>1}
}
// For each total number of selected hits, convolve the two within-group distributions.
function distribution(rolls,n,m,i,j){
 const other=[0,1,2,3].filter(k=>k!==i&&k!==j)
 let d=new Map()
 for(let x=m;x<=n;x++){
 let p=(x===m?C[n].slice(0,m+1).reduce((a,b)=>a+b):C[n][x])/2**n
 let f=new Map([[0,p]])
 for(let h=0;h<n;h++){
 let next=new Map(),vals=(h<x?[i,j]:other).flatMap(k=>rolls[k])
 for(let [t,q] of f)for(let v of vals)next.set(t+v,(next.get(t+v)||0)+q/vals.length)
 f=next
 }
 for(let [t,q] of f)d.set(t,(d.get(t)||0)+q)
 }
 return d
}
function evaluate(item,best,cfg){
 const {cs,rolls}=item,rows=[]
 for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){
 let gain=0,p=0,avg=0
 for(let n of item.ns){
 let d=distribution(rolls,n,cfg.m,i,j)
 for(let h of cs)if(h.n===n){
 let threshold=cfg.mode==='own'?h.g:cfg.mode==='best'?Math.max(best,h.g):cfg.H*1e6
 let pos=0,inc=0,mean=0
 for(let [t,q] of d){let g=t+h.b;mean+=g*q;if(g>threshold+1e-6){pos+=q;inc+=(g-threshold)*q}}
 gain+=inc*h.q;p+=pos*h.q;avg+=mean*h.q
 }
 }
 gain/=1e6;avg/=1e6
 rows.push({i,j,gain,p,avg,cond:p?gain/p:null,weighted:gain+cfg.L*p})
 }
 return rows.sort(compare(cfg.strategy))
}
function compare(k){return (a,b)=>{for(let name of [k,'gain','p']){let diff=(b[name]??-1)-(a[name]??-1);if(Math.abs(diff)>1e-10)return diff}return 0}}
function analyze(items,cfg){
 let arr=items.filter(ready).map(a=>values(a,cfg)),best=new Map()
 const group=a=>JSON.stringify([a.position,a.mainTag.name,cfg.same?a.setName:''])
 for(let v of arr)if(v.cs.length)best.set(group(v.a),Math.max(best.get(group(v.a))||0,v.score))
 return arr.map(v=>{
 let {a,cs,rolls,...info}=v
 let ref=best.get(group(a))||0
 return {id:a.id,...info,ref:ref/1e6,score:v.score/1e6,rows:cs.length?evaluate(v,ref,cfg):[]}
 })
}

