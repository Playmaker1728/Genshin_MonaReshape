const fs=require('fs'),{keys}=require('./search')
const {C,stats,histories,ids,titles,sets}=Function(['core','model'].map(f=>fs.readFileSync(__dirname+'/'+f+'.js','utf8')).join('\n')+';return {C,stats,histories,ids,titles,sets}')()
const pairs=[[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]]
// Group by original roll counts. Given counts, the initial tier posteriors
// factor by stat. Convolve separately before combining the four stats.
function outcomes(a,m,random,em,er,visit,all=false,used=null){
 let hs=histories(a).filter(h=>!a.forceN||h.n===a.forceN),mass=hs.reduce((s,h)=>s+h.q,0),groups=new Map()
 if(!mass)return null
 for(let h of hs){
 let key=h.c.join()
 if(!groups.has(key))groups.set(key,{n:h.n,q:0,f:h.f.map(()=>[0,0,0,0])})
 let g=groups.get(key);g.q+=h.q
 h.f.forEach((v,i)=>g.f[i][v]+=h.q)
 }
 let indexes=all?[0,1,2,3]:a.normalTags.map(t=>keys.indexOf(t.name))
 for(let g of groups.values()){
 let n=g.n
 let tables=indexes.map((i,j)=>{
 if(used&&!used[j]||!all&&(i<0||i===4&&!em||i===5&&!er))return Array(n+1).fill([[0,1]])
 let idx=ids.indexOf(all?a.normalTags[j].name:keys[i])
 let rolls=stats[idx].slice(1),div=[3,5,7,8].includes(idx)?100:10000
 let avg=rolls.reduce((s,x)=>s+x,0)/4
 let dist=new Map(rolls.map((x,k)=>[x,g.f[j][k]/g.q]).filter(t=>t[1]))
 let table=[]
 for(let l=0;l<=n;l++){
 table.push(Array.from(dist,([x,q])=>[x/div,q]))
 let next=new Map()
 for(let [v,q] of dist)for(let r of random?rolls:[avg])next.set(v+r,(next.get(v+r)||0)+q/(random?4:1))
 dist=next
 }
 return table
 })
 for(let i=0;i<=n;i++)for(let j=0;j<=n-i;j++)for(let k=0;k<=n-i-j;k++){
 let count=[i,j,k,n-i-j-k],probs=[]
 pairs.forEach(([l,r],p)=>{
 let x=count[l]+count[r]
 if(x<m)return
 let y=count.find((_,idx)=>idx!==l&&idx!==r)
 let q=(x===m?C[n].slice(0,m+1).reduce((s,t)=>s+t):C[n][x])*C[x][count[l]]*C[n-x][y]/4**n
 probs.push([p,q*g.q/mass])
 })
 if(!probs.length)continue
 let v=all?Array(4):[0,0,0,0,0,0]
 for(let [a1,q] of tables[0][i]){v[indexes[0]]=a1
 for(let [b,r] of tables[1][j]){v[indexes[1]]=b
 for(let [c,s] of tables[2][k]){v[indexes[2]]=c
 for(let [d,t] of tables[3][count[3]]){v[indexes[3]]=d;visit(v,q*r*s*t,probs)}
 }}}
 }
 }
 return [...new Set(hs.map(h=>h.n))].sort().join('/')
}
module.exports={pairs,outcomes,titles,sets,histories,ids,stats}

