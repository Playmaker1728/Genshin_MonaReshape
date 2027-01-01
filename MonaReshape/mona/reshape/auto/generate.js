const {sum,stat,range}=require('./base'),fs=require('fs'),root=require('path').join(__dirname,'../../mona_core/src/target_functions')
const defs=new Map()
for(const f of fs.readdirSync(root,{recursive:true}).filter(f=>f.endsWith('.rs'))){
 const code=fs.readFileSync(require('path').join(root,f),'utf8').replace(/\/\/[^\n]*/g,'')
 const name=code.match(/name:\s*TargetFunctionName::(\w+)/)?.[1],body=code.split(/fn target\s*\(/).at(-1)
 if(!name||!body.includes('-> f64'))continue
 const attr=body.match(/-> f64\s*\{\s*attribute\.get_(atk|hp|def)\(\)\s*\}/)?.[1]||(/let recharge\s*=\s*attribute\.get_value\(AttributeName::Recharge\);\s*recharge\s*\}/.test(body)?'recharge':null)
 defs.set(name,{file:f,attr,limit:/\.min\(self\.recharge_demand\)/.test(body),skills:[...new Set([...body.matchAll(/\bS::(\w+)/g)].map(m=>m[1]))]})
}
function extract(cfg){return cfg.target_function.use_dsl?{dsl:true}:defs.get(cfg.target_function.name)||{}}
function emit(g,src){
 const lines=[]
 const vars=stat.map((k,i)=>'x['+i+']'+(i>=2&&i<=4?'+x['+(i+5)+']/'+g.white[i-2]:''))
 lines.push('const u=['+vars+'];','if(!u.every((x,i)=>x>=0&&x<='+JSON.stringify(range)+'[i]))throw Error("outside validated range");')
 if(src.attr&&g.axes.length===1&&g.axes[0].key===src.attr&&g.axes[0].parts.length===1&&g.axes[0].parts[0].degree===1){
  const i=g.axes[0].a,y=sum(g.root[src.attr]),s=(g.white[i-2]||1)
  if(Math.abs(g.values[0]-y)+Math.abs(g.values[1]-y-s*range[i])<1e-8){
   g.direct=true;return {expr:y+'+u['+i+']*'+s,init:lines.join('\n')}
  }
 }
 const code=(i,k)=>{
  if(i===g.axes.length)return String(g.values[k])
  const {a,parts,den,stride,nodes}=g.axes[i],v='u['+a+']'
  return '('+parts.map((p,m)=>{
   const terms=[]
   for(let j=0;j<=p.degree;j++){
    let factor=1+den*nodes[p.offset+j],prod=''
    for(let t=0;t<=p.degree;t++)if(t!==j){
     factor/=range[a]*(nodes[p.offset+j]-nodes[p.offset+t])
     prod+='*('+v+'-'+(nodes[p.offset+t]*range[a])+')'
    }
    terms.push('('+code(i+1,k+stride*(p.offset+j))+')*('+factor+')'+prod)
   }
   return (m===parts.length-1?'':v+'<='+p.hi*range[a]+'?')+'('+terms.join('+')+')'
  }).join(':')+')'+(den?'/(1+'+v+'*'+den/range[a]+')':'')
 }
 return {expr:code(0,0),init:lines.join('\n')}
}
module.exports={extract,emit}
