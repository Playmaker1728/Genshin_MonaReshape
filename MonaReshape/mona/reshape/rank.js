const {generic}=require('./generic')
async function rank(d,opts={},tick=()=>{}){
 const {core='auto',exact=true,algorithm='AStarV2'}=opts
 if(opts.self&&opts.fixed)throw Error('评价方式冲突')
 const weighted=opts.self&&opts.self!=='delta'
 if(!weighted&&!['auto','native'].includes(core))throw Error('未知计算核心')
 const native=core==='native'||opts.reference
 const request={...opts,algorithm,exact,deep:!opts.self&&!opts.fixed,burst:false}
 let reason=''
 if(weighted)return generic(d,{...request,core:'weights',reference:false,resume:false},tick)
 if(!native){
  try{
   if(opts.fixed||opts.self==='delta')return await generic(d,{...request,core:'auto',reference:false,resume:!!opts.resume&&!opts.cold},tick)
   return await require('./auto').automatic(d,request,tick)
  }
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
