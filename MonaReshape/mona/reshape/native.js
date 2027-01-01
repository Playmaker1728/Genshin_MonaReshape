// Reuse the calculator's compiled Vue controls and hooks, scoped to a separate instance.
// Anchor checks intentionally fail on a different dist version.
module.exports=function adapt(plan){
 function replaceOnce(text,from,to){
   if(text.split(from).length!==2)throw Error('无法匹配计算器控件 '+from)
   return text.replace(from,()=>to)
 }
 const at=plan.indexOf('__name:"NewArtifactPlanPage",async setup(e)')
 function slice(start,end){
   const i=plan.indexOf(start,at),j=plan.indexOf(end,i+start.length)
   if(at<0||i<0||j<0)throw Error('计算器资源不匹配 '+start)
   return plan.slice(i,j)
 }
 const div='(0,l.createElementVNode)("div",',node='(0,l.createVNode)('
 const aliases=slice('const a=$.kZ,o=O','return(0,l.openBlock)')
 const dialogs=(slice(node+'a,{modelValue:Da.',','+node+'a,{modelValue:kl.')+','+
   slice(node+'a,{modelValue:Ot.',','+node+'se,{class:"big-container"')).replaceAll(node+'a,{',node+'a,{appendToBody:true,')
 const body=slice(div+'Ir,',','+div+'oi,')+','+
   'l.h("div",{class:"reshape-controls-slot",ref:bridge.attachControls}),'+slice(div+'ni,',',Vl.value.length>0?')+']),'+
   slice(node+'k),'+div+'Si,',']),_:1}),'+node+'ne,{sm:24,md:12')
 plan=replaceOnce(plan,'__name:"NewArtifactPlanPage",async setup(e)','__name:"NewArtifactPlanPage",props:["reshapeBridge"],async setup(e)')
 plan=replaceOnce(plan,'const s=m.presets.value[e];if(!s||!s.item)return;', 'const s=typeof e==="object"?{item:e}:m.presets.value[e];if(!s||!s.item)return;')
 const marker='return(0,l.watch)(()=>f.currentAccountId.value,()=>{Vl.value=[]'
 plan=replaceOnce(plan,marker,`
 if(e.reshapeBridge){
   const bridge=e.reshapeBridge
   if(bridge.initial)ha(bridge.initial)
   Gt.value=bridge.name||null
   const read=()=>JSON.parse(JSON.stringify(ma()))
   l.nextTick(()=>{
     bridge.ready(read(),{limits:Pt,effects:qt,sets:a(42052).A,stats:Xt.A})
     l.watch(()=>[Gt.value,read()],([name,p])=>bridge.update(name,p),{deep:true,flush:'post'})
   })
   return (e,t)=>{
     ${aliases}
     return l.h("div",{class:"reshape-native"},[${dialogs},${body}])
   }
 }
 `+marker)
 return replaceOnce(plan,'function S(){const e=v.params.presetName','const inEditor=!!e.reshapeBridge;function S(){if(inEditor)return;const e=v.params.presetName')
}
