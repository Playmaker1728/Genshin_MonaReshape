const {generic}=require('./generic')
async function rank(d,opts={},tick=()=>{}){
 const {core='auto',deep=true,exact=true,algorithm='AStarV2'}=opts
 if(!['auto','native','dedicated','legacy'].includes(core))throw Error('未知计算核心')
 const native=core==='native'||opts.reference
 const request={...opts,algorithm,exact,deep,burst:false}
 let reason=''
 if(!native&&deep&&exact&&!opts.fixed&&!opts.self){
  try{return await require('./auto').automatic(d,request,tick)}
  catch(err){
   reason=err.message
   tick(0,0,'自动搜索回退莫娜原生 · '+reason)
  }
 }
 const result=await generic(d,{...request,core:'native',reference:true,resume:false},tick)
 if(reason){
  result.route+='（自动回退）'
  result.fallback=reason
 }
 return result
}
module.exports={rank}
