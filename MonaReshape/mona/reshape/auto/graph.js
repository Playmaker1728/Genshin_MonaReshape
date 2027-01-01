const {zero,keys,stat,range,sum}=require('./base')
const rel=(x,y)=>Math.abs(x-y)/Math.max(1,Math.abs(y))
function L(t,n){let a=[];for(let i=0;i<n;i++){let q=1;for(let j=0;j<n;j++)if(i!==j)q*=(t-j)/(i-j);a.push(q)}return a}
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
// Nonzero fourth differences locate changes between cubic-or-lower pieces.
function segments(vals,N){
 const peaks=[]
 for(let i=0;i+4<=N;i++)if(Math.abs(vals[i]-4*vals[i+1]+6*vals[i+2]-4*vals[i+3]+vals[i+4])>1e-9){
  if(!peaks.length||peaks.at(-1)[1]+1<i)peaks.push([i,i]);else peaks.at(-1)[1]=i
 }
 return peaks.map(([i,j])=>{
  if(i<3||j+7>N||j-i>3)throw Error('unresolved break '+[i,j])
  const diff=x=>dot(L(x-i+3,4),vals.slice(i-3,i+1))-dot(L(x-j-4,4),vals.slice(j+4,j+8))
  let lo=j,hi=i+4
  if(diff(lo)*diff(hi)>0)throw Error('unstable break')
  for(let n=0;n<45;n++){let m=(lo+hi)/2;if(diff(lo)*diff(m)<=0)hi=m;else lo=m}
  return (lo+hi)/2/N
 })
}
function build(api,o,cfg){
 const {F,root,white,panel}=o
 if(!white.every(v=>v>0&&Number.isFinite(v)))throw Error('panel white')
 const sources={},e0=sum(root.elemental_mastery),em=zero();em[5]=200
 const emScale=(sum(panel(em).elemental_mastery)-e0)/200
 const demand=cfg.target_function.params?.[cfg.target_function.name]?.recharge_demand
 let analysis={},skillError
 try{
  F(zero())
  const t=api.CalculatorInterface.get_damage_analysis({...o.opts,artifacts:o.pieces,skill:{index:0,config:'NoConfig'}},null)
  for(const k of ['atk_ratio','hp_ratio','def_ratio','em_ratio','bonus','critical','critical_damage','vaporize_enhance','aggravate_compose','direct_stellarconduct_compose'])if(t[k])analysis[k]=t[k]
 }catch(e){skillError=e.message}
 const graph={white,root,analysis,skillError,demand,emScale,e0,range,axes:[],sources}
 let calls=0
 function query(x){calls++;return F(x)}
 const ref=query(zero())
 if(!(ref>0))throw Error('zero anchor')
 const context=[.163,.86,.36,.23,.41,176,.23]
 for(let a=0;a<7;a++){
  const x=zero();x[a]=range[a]
  const top=panel(x),mid=panel(x.map(y=>y*.5))
  sources[stat[a]]=[]
  for(const k of Object.keys(root))for(const id of new Set([...Object.keys(root[k]),...Object.keys(top[k]),...Object.keys(mid[k])])){
   const vals=[root,mid,top].map(t=>t[k]?.[id]||0)
   if(Math.max(...vals)-Math.min(...vals)>1e-9)sources[stat[a]].push({node:k,id,vals})
  }
  function at(ctx,t){let v=ctx.slice();v[a]=range[a]*t;return query(v)/ref}
  const scans=[context,[.07,1.2,1.2,.7,.22,80,1.06]]
  if(scans.every(c=>{const z=at(c,0);return [.08,.41,1].every(t=>rel(at(c,t),z)<1e-11)}))continue
  const N=a===6?192:72,vals=Array.from({length:N+1},(_,i)=>at(context,i/N))
  const candidates=[0]
  if(a===5){
   for(const h of new Set([...require('fs').readFileSync(require('path').join(__dirname,'../../mona_core/src/damage/reaction.rs'),'utf8').matchAll(/em \+ (\d+)\.0/g)].map(m=>+m[1])))candidates.push(emScale*range[a]/(h+e0))
  }
  // Also infer an unknown rational denominator from interior samples.
   for(let j of [0,25,51]){
    const D=f=>[1,-4,6,-4,1].reduce((s,z,b)=>s+z*f(vals[j+b*5],(j+b*5)/N),0)
    let den=-D(y=>y)/D((y,t)=>y*t)
    if(den>0&&Number.isFinite(den))candidates.push(den,range[a]/Math.round(range[a]/den))
   }
  let found
  for(const den of candidates){
   try{
    const y=vals.map((x,i)=>x*(1+den*i/N))
    const knots=segments(y,N)
    if(a===6&&demand){
     const t=(demand-sum(root.recharge))/range[a]
     knots.forEach((v,j)=>{if(Math.abs(v-t)<1e-7)knots[j]=t})
    }
    const cuts=[0,...knots,1],parts=[]
    for(let m=1;m<cuts.length;m++){
     const lo=cuts[m-1],hi=cuts[m],length=hi-lo
     let degree=-1
     for(let n=1;n<=4;n++){
      const nodes=Array.from({length:n},(_,j)=>lo+length*(n===1?.5:j/(n-1)))
      if(scans.every(ctx=>{
       const values=nodes.map(t=>at(ctx,t)*(1+den*t))
       return [.04,.227,.579,.845,.98].every(s=>{
        const t=lo+length*s
        return rel(dot(L(s*(n-1),n),values)/(1+den*t),at(ctx,t))<2e-10
       })
      })){degree=n-1;break}
     }
     if(degree<0)throw Error('nonpoly')
     parts.push({lo,hi,degree})
    }
    found={a,key:stat[a],den,parts};break
   }catch{}
  }
  if(!found)throw Error('no basis '+stat[a])
  graph.axes.push(found)
 }
 let count=1
 for(const ax of graph.axes){
  ax.nodes=[]
  for(const p of ax.parts){
   p.offset=ax.nodes.length
   for(let i=0;i<=p.degree;i++)ax.nodes.push(p.lo+(p.hi-p.lo)*(p.degree?i/p.degree:.5))
  }
  ax.stride=count;count*=ax.nodes.length
 }
 if(count>5000)throw Error('tensor too large')
 graph.values=Array.from({length:count},(_,k)=>{
  const x=zero()
  for(const ax of graph.axes)x[ax.a]=range[ax.a]*ax.nodes[Math.floor(k/ax.stride)%ax.nodes.length]
  return query(x)
 })
 graph.calls=calls
 return graph
}
module.exports={build,rel}
