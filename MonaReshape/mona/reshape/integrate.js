const pagesByName=require('./release.json').pages
// Bind this release's Vue router and Element Plus menu before Vue mounts.
const fs=require('fs')
module.exports=html=>{
 const read=file=>fs.readFileSync(__dirname+'/'+file,'utf8')
 const inline=name=>read(name).replace(/^export /gm,'')
 const js=inline('history.js')+'\n'+inline('data.js')+'\n'+inline('records.js')+'\n'+inline('ui.js')
 const markup=JSON.stringify(read('index.html'))
 const shell=html.replace('</head>','<style>'+read('style.css')+'</style></head>')
 let bundle=fs.readFileSync('dist/'+pagesByName.app,'utf8')
 function insert(old,next){
 if(bundle.split(old).length!==2)throw Error('不匹配的莫娜前端版本 '+old)
 bundle=bundle.replace(old,()=>next)
 }
 // Read from the same reactive account, artifact and preset stores used by Mona.
 insert('v(),o.A.on("cancelFileBackend"', 'v().then(()=>{window.reshapeRead=()=>g?null:JSON.parse(JSON.stringify({accounts:S(),artifacts:i.L(),presets:c.L()}));window.dispatchEvent(new Event("mona-saved"))}),o.A.on("cancelFileBackend"')
 insert('function _(e,t){if(g)return;const a=`mona_account_', 'function _(e,t){if(g)return;window.dispatchEvent(new Event("mona-saved"));const a=`mona_account_')
 const loader=bundle.match(/__name:"NewArtifactPlanPageWrapper".*?loader:(\(\)=>Promise.all.*?then\(a.bind\(a,14776\)\))/)?.[1]
 if(!loader)throw Error('找不到计算器加载器')
 insert('i=(0,n.defineComponent)({__name:"NewArtifactPlanPageWrapper"', 'i=(window.loadMonaEditor='+loader+',(0,n.defineComponent))({__name:"NewArtifactPlanPageWrapper"')
 const plan=require('./native')(fs.readFileSync('dist/'+pagesByName.plan,'utf8'))
 insert('Yn=()=>Promise.all([a.e(285),a.e(413)]).then(a.bind(a,14646))',
   'Yn=window.loadReshapePresetCard=()=>Promise.all([a.e(285),a.e(413)]).then(a.bind(a,14646))')
 // Both hosts serve /app and route locally via the hash.
 insert('Un.createWebHistory','Un.createWebHashHistory')
 const route='{path:"/calculate",name:"calculate"'
 insert(route,'{path:"/reshape",name:"reshape",meta:{keepAlive:true,title:"重塑计算"},component:ReshapePage},'+route)
 const menu='(0,n.createVNode)(d,{index:"/calculate"}'
 insert(menu,'n.h(d,{index:"/reshape"},{default:()=>[n.h(c,null,{default:()=>n.h("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":2},[n.h("path",{d:"M20 11a8 8 0 1 0-1.5 6M20 4v7h-7"})])}),"重塑计算"]}),'+menu)
 const page='const ReshapePage={name:"ReshapePage",render(){return Vue.h("div",{class:"mona-reshape"})},mounted(){this.$el.innerHTML='+markup+';this.refreshReshape=mountReshape(this.$el,load,local,this.$.appContext);this.refreshReshape()},activated(){this.refreshReshape?.()},beforeUnmount(){this.refreshReshape?.dispose?.()}};'
 bundle='(async function(){\n'+js+'\n'+page+'\nawait load();\n'+bundle+'\n})().catch(e=>{document.getElementById("app").textContent="启动失败 "+e.message;console.error(e)})'
 const presets=fs.readFileSync('dist/'+pagesByName.presets,'utf8')
 const end=' "onRename","class","onClick"])],42,J)'.trim()
 if(presets.split(end).length!==2)throw Error('不匹配的计算预设页面')
 const card='var S=b,T=l(76955)'
 if(presets.split(card).length!==2)throw Error('无法匹配原生预设卡片')
 const presetPage=presets.replace(card,'window.reshapePresetUI={card:b,locale:k.s9,sets:l(91420).Yj,buffs:()=>l(75892).c$,characters:d.m,weapons:v.z,targets:m.o};'+card).replace(end,()=>end.replace('],42,J)',',x.value?null:r.h("button",{class:"reshape-entry",type:"button",onClick:t=>{t.stopPropagation();sessionStorage.setItem("reshape.open",e.name);location.hash="/reshape"}},"重塑计算")],42,J)'))
 return {shell,bundle,presetPage,plan}
}
