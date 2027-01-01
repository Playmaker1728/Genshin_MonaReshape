const positions=['flower','feather','sand','cup','head'],keys=['critical','criticalDamage','attackPercentage','attackStatic','elementalMastery','recharge']
function identify(list,old){
 const key=a=>[a.position,a.setName,...[a.mainTag,...a.normalTags].map(t=>t.name+':'+t.value.toFixed(6))].join('/')
 let used=new Set(),idx=Math.max(0,...old.map(a=>a.id))
 for(let a of list){
 let b=old.find(b=>!used.has(b.id)&&key(b)===key(a))
 a.no=b?b.id:++idx;used.add(a.no)
 }
}
module.exports={positions,keys,identify}
