const keys=['CriticalRate','CriticalDamage','ATKPercentage','HPPercentage','DEFPercentage','ElementalMastery','Recharge','ATKFixed','HPFixed','DEFFixed'],stat=['critical','critical_damage','atk','hp','def','elemental_mastery','recharge'],range=[1.2,2.5,3,3,3,1200,2]
const zero=()=>keys.map(()=>0),sum=obj=>Object.values(obj||{}).reduce((x,y)=>x+y,0)
function oracle(api,cfg,arts){
 const pieces=structuredClone(arts.map(a=>a.item)),opts={...cfg,filter:{auto_by_target_function:false},algorithm:'Naive',constraint:{set_mode:cfg.constraint.set_mode}}
 for(const p of pieces)if(keys.includes(p.main_stat[0]))p.main_stat[1]=0
 const load=x=>{pieces.forEach((p,i)=>p.sub_stats=keys.slice(2*i,2*i+2).map((k,j)=>[k,x[2*i+j]||0]))}
 const panel=x=>{load(x);return api.CommonInterface.get_attribute({...opts,artifacts:pieces})}
 const raw=pieces=>api.OptimizeSingleWasm.optimize(opts,pieces)[0]?.value
 const F=x=>{load(x);const y=raw(pieces);if(!Number.isFinite(y))throw Error('invalid score');return y}
 const root=panel(zero()),white=['atk','hp','def'].map((k,i)=>{let x=zero();x[i+2]=1;return panel(x)[k]['圣遗物词条']-(root[k]['圣遗物词条']||0)})
 const fold=x=>{const y=x.slice(0,7);for(let i=0;i<3;i++)y[i+2]+=x[7+i]/white[i];return y}
 return {panel,F,white,fold,raw,root,pieces,opts}
}
module.exports={keys,stat,zero,range,oracle,sum}
