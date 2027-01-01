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
 const aliases=slice('const a=E.kZ,o=w','return(0,l.openBlock)')
 const dialogs=(slice(node+'a,{modelValue:ya.',','+node+'a,{modelValue:il.')+','+
   slice(node+'a,{modelValue:Gt.',','+node+'Se,{class:"big-container"')).replaceAll(node+'a,{',node+'a,{appendToBody:true,')
 const body=slice(div+'Cr,',','+div+'Or,')+','+
   'l.h("div",{class:"reshape-controls-slot",ref:bridge.attachControls}),'+slice(div+'Hr,',',dl.value.length>0?')+']),'+
   slice(node+'M),'+div+'Jr,',']),_:1}),'+node+'ke,{sm:24,md:12')
 plan=replaceOnce(plan,'__name:"NewArtifactPlanPage",async setup(e)','__name:"NewArtifactPlanPage",props:["reshapeBridge"],async setup(e)')
 plan=replaceOnce(plan,'const s=V.presets.value[e];if(!s||!s.item)return;', 'const s=typeof e==="object"?{item:e}:V.presets.value[e];if(!s||!s.item)return;')
 const marker='return(0,l.watch)(()=>I.currentAccountId.value,()=>{dl.value=[]'
 plan=replaceOnce(plan,marker,`
 if(e.reshapeBridge){
   const bridge=e.reshapeBridge
   if(bridge.initial)la(bridge.initial)
   Yt.value=bridge.name||null
   const read=()=>JSON.parse(JSON.stringify(aa()))
   l.nextTick(()=>{
     bridge.ready(read(),{limits:Ht,effects:Wt,sets:A.A,stats:Ft.A})
     l.watch(()=>[Yt.value,read()],([name,p])=>bridge.update(name,p),{deep:true,flush:'post'})
   })
   return (e,t)=>{
     ${aliases}
     return l.h("div",{class:"reshape-native"},[${dialogs},${body}])
   }
 }
 `+marker)
 return replaceOnce(plan,'function G(){const e=$.params.presetName','const inEditor=!!e.reshapeBridge;function G(){if(inEditor)return;const e=$.params.presetName')
}
