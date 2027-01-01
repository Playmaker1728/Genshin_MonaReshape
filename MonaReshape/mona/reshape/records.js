export function recordPanel({$,db,identity,current,busy,show,fail}){
 let rows=[],undo=[],version=0,armed,writing=false
 const size=n=>n>=1048576?(n/1048576).toFixed(2)+' MiB':(n/1024).toFixed(1)+' KiB'
 const selected=()=>Array.from($('recordList').querySelectorAll('input:checked'),el=>el.item)
 function select(){
   const n=selected().length,total=$('recordList').childElementCount
   $('allRuns').checked=n>0&&n===total
   $('allRuns').indeterminate=n>0&&n<total
   $('allRuns').disabled=!total
   $('removeRuns').disabled=!n
   $('removeRuns').textContent=n?'删除选中（'+n+'）':'删除选中'
 }
 function paint(){
   const q=$('findRun').value.trim().toLowerCase(),method=$('runMethod').value
   const visible=rows.filter(r=>(!method||r.method===method)&&(r.title+' '+r.name).toLowerCase().includes(q))
   const list=$('recordList')
   list.replaceChildren()
   for(const r of visible){
     const row=document.createElement('div')
     row.className='runRow'+(current()?.key===r.key?' current':'')
     row.innerHTML='<input type="checkbox"><button class="trash"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg><span>删除</span></button><button class="loadRun"></button>'
     const [box,del,load]=row.children
     box.item=r;box.onchange=select;box.setAttribute('aria-label','选择 '+r.title)
     del.setAttribute('aria-label','删除 '+r.title);del.onclick=()=>write('remove',[r])
     load.textContent=r.title
     const info=document.createElement('small');info.textContent='约 '+size(r.bytes);load.append(info)
     load.onclick=async()=>{
       try{
         const run=await db('get',r.key)
         if(run?.account!==identity()||busy()||run.time!==r.time)return
         $('records').close();$('storageDialog').close();$('config').close('cancel')
         show(run,'已加载')
       }catch(e){fail(e)}
     }
     list.append(row)
   }
   select()
   $('recordStats').textContent='显示 '+visible.length+' / '+rows.length+' 条 · 合计约 '+size(rows.reduce((s,r)=>s+r.bytes,0))
   $('undoArea').hidden=!undo.length
   $('deletedCount').textContent='已删除 '+undo.length+' 条'
 }
 async function list(restore=false){
   const id=++version,account=identity()
   const all=await db('list',account)
   if(id!==version||account!==identity())return
   all.sort((a,b)=>b.time-a.time)
   if(restore&&!current()&&all.length&&!busy()){
     const run=await db('get',all[0].key)
     if(id===version&&run?.account===identity()&&!busy()&&!current())show(run,'已恢复')
   }
   if(!$('records').open&&!$('storageDialog').open)return
   const old=all.filter(r=>r.bytes==null)
   const extra=old.length?await db('details',{account,items:old}):[]
   if(id!==version||account!==identity())return
   const meta=new Map(extra.map(r=>[r.key,r]))
   rows=all.map(r=>meta.get(r.key)||r).filter(r=>r.bytes!=null)
   $('historySize').textContent=rows.length+' 条 · 约 '+size(rows.reduce((s,r)=>s+r.bytes,0))
   const choice=$('runMethod'),prev=choice.value
   choice.replaceChildren(new Option('全部策略',''))
   for(const m of new Set(rows.map(r=>r.method).filter(Boolean)))choice.add(new Option(m,m))
   if(rows.some(r=>r.method===prev))choice.value=prev
   paint()
 }
 async function write(op,items){
   if(writing||busy()||!items.length)return
   const account=identity()
   writing=true;$('records').inert=true
   try{
     const changed=await db(op,{account,items})
     if(account!==identity())return
     undo=op==='remove'?changed:[]
     if(changed.some(r=>r.key===current()?.key&&r.time===current()?.time)){
       $('history').textContent=undo.length?'历史结果':current().title
       $('shown').textContent=$('shown').textContent.replace(' · 已删除，仅本页保留','')+(undo.length?' · 已删除，仅本页保留':'')
     }
     await list()
   }catch(e){$('recordStats').textContent=e.message}
   finally{writing=false;$('records').inert=false}
 }
 $('allRuns').onchange=()=>{
   for(const box of $('recordList').querySelectorAll('input'))box.checked=$('allRuns').checked
   select()
 }
 $('findRun').oninput=$('runMethod').onchange=paint
 $('removeRuns').onclick=()=>write('remove',selected())
 $('undoRemove').onclick=()=>write('undo',undo)
 $('history').onclick=$('manageHistory').onclick=()=>{
   if(busy())return
   $('findRun').value=$('runMethod').value=''
   rows=[];paint();$('records').showModal()
   list().catch(e=>$('recordStats').textContent=e.message)
 }
 $('closeRecords').onclick=()=>$('records').close()
 function disarm(){
   if(armed){clearTimeout(armed.timer);armed.button.textContent=armed.text;armed=null}
 }
 let request=0
 async function cache(which){
   const token=++request
   $('clearMemo').disabled=$('clearLegacy').disabled=true
   try{
     const res=await fetch(which==='clearLegacy'?'/memo/legacy':'/memo',{method:which?'POST':'GET',headers:{'X-Reshape':'local'}})
     const info=await res.json()
     if(token!==request)return
     if(!res.ok||info.error)throw Error(info.error||'无法读取缓存')
     $('memoSize').textContent=size(info.bytes)+' / '+size(info.limit)+' · '+info.count+' 条'
     $('legacySize').textContent=size(info.legacy)
     $('clearMemo').disabled=!info.count||busy()
     $('clearLegacy').disabled=!info.legacy||busy()
     const changes=current()?.result.statsRun?.changes
     $('cacheInfo').textContent='增量缓存 '+$('memoSize').textContent+(info.legacy?' · 旧版 '+size(info.legacy):'')+(changes?'。报告对应仓库新增编号 '+(changes.added.join('、')||'无')+'，移除编号 '+(changes.removed.join('、')||'无')+'。属性修改计为一删一增。':'')
     $('storageStatus').textContent=which?(which==='clearLegacy'?'旧版缓存':'增量缓存')+'已清理':''
   }catch(e){$('storageStatus').textContent=$('cacheInfo').textContent=e.message}
 }
 for(const key of ['clearMemo','clearLegacy'])$(key).onclick=()=>{
   if(busy())return
   const yes=armed?.button===$(key)
   disarm()
   if(yes)return cache(key)
   armed={button:$(key),text:$(key).textContent,timer:setTimeout(disarm,5000)}
   $(key).textContent='再次点击'+armed.text
 }
 $('storage').onclick=$('manageStorage').onclick=()=>{
   $('historySize').textContent=$('memoSize').textContent=$('legacySize').textContent='正在读取…'
   $('manageHistory').disabled=busy()
   $('storageDialog').showModal();cache();list().catch(e=>$('historySize').textContent=e.message)
 }
 $('storageDialog').onclose=disarm
 $('closeStorage').onclick=()=>$('storageDialog').close()
 return {list,cache,reset(){
   ++version;undo=[];rows=[];paint();disarm()
   $('history').textContent='历史结果';$('records').close();$('storageDialog').close()
 }}
}

export async function reportFacts($,esc,run,draft,now,inventory,appContext){
 const {draft:p,options:o,result:r}=run
 const facts=$('facts')
 facts.innerHTML='<p>'+esc(run.title)+'</p><div class="presetVisual" inert></div><div class="factsBody"></div>'
 const host=facts.querySelector('.presetVisual'),body=host.nextElementSibling
 const group=x=>x?.buffConfigGroups?.[x.activeBuffConfigGroupIndex||0]
 const buffs=x=>(group(x)?.buffs||x?.buffs||[]).filter(b=>!b.lock)
 const groups={
   角色:x=>x?.character,武器:x=>x?.weapon,目标函数:x=>[x?.targetFunction,x?.useDSL,x?.dslSource],
   增益:x=>[group(x)?.name,buffs(x)],配装限制:x=>[x?.constraint,x?.filter],
   圣遗物效果:x=>[x?.artifactConfig,x?.artifactEffectMode],搜索算法:x=>x?.algorithm||'AStarV2'
 }
 const diff=Object.keys(groups).filter(k=>JSON.stringify(groups[k](p))!==JSON.stringify(groups[k](draft)))
 const strategy=x=>[x.self|| (x.fixed?'fixed':x.deep||!x.native?'full':'pool'),x.self==='manual'?x.weights:null,x.burst||false]
 if(JSON.stringify(strategy(o))!==JSON.stringify(strategy(now)))diff.push('评价方法')
 if((o.core||'legacy')!==now.core||!!o.reference!==now.reference||!!o.audit!==now.audit||o.native!==now.native)diff.push('计算核心或复核方式')
 const compare=(name,a,b)=>{
   if(a!==b)diff.push(name+'（报告 '+a+'，当前 '+b+'）')
 }
 compare('保底次数',o.m,now.m)
 compare('强化幅度',o.random?'随机四档':'固定平均档',now.random?'随机四档':'固定平均档')
 compare('样本数',o.samples||'全部枚举',now.samples||'全部枚举')
 if(o.only)compare('历史限定编号',o.only,'全部')
 if(o.fixed&&!r.virtualSet)diff.push('旧版替换会检查套装和面板，本版保留基准套装效果')
 compare('最低充能',Math.round((p.constraint?.minRecharge??1)*100)+'%',Math.round((draft?.constraint?.minRecharge??1)*100)+'%')
 compare('增益组',group(p)?.name||'默认',group(draft)?.name||'默认')
 compare('缓存方式',o.cold?'完整重算':'自动复用',now.cold?'完整重算':'自动复用')
 if(JSON.stringify(o.overrides||{})!==JSON.stringify(now.overrides))diff.push('跳数校正')
 const summary='<p>'+(inventory===run.inventory?'仓库与当时一致':'仓库已改变，再次计算使用当前仓库')+'</p><p>'+(diff.length?'与当前试算不同的项目 · '+esc(diff.join('、')):'主要计算条件与当前试算一致')+'</p>'
 let api={},ta=x=>x
 function render(){
   const tr=(key,fallback)=>key?ta(key)||fallback:fallback
   const stat={elementalMastery:'元素精通',attackPercentage:'攻击力%',defendPercentage:'防御力%',lifePercentage:'生命值%',critical:'暴击率',criticalDamage:'暴击伤害',recharge:'元素充能效率',cureEffect:'治疗加成',physicalBonus:'物理伤害加成'}
   for(const [k,v] of Object.entries({fire:'火',ice:'冰',water:'水',rock:'岩',wind:'风',thunder:'雷',grass:'草',pyro:'火',cryo:'冰',dendro:'草',anemo:'风',hydro:'水',electro:'雷',geo:'岩'}))stat[k+'Bonus']=v+'元素伤害加成'
   const c=p.constraint||{},ch=p.character,w=p.weapon
   const items=[
     ['计算核心',r.fallback?r.route+' · '+r.fallback:r.route||(!r.generic?'旧版公式':'旧记录未标注')],
     ['搜索算法',r.generic?o.algorithm||'AStarV2':'公式加速'],
     ['角色',tr(api.characters?.[ch.name]?.nameLocale,ch.name)+' · '+ch.level+' 级 · '+ch.constellation+' 命 · 技能 '+[1,2,3].map(i=>ch['skill'+i]+1).join('/')],
     ['武器',tr(api.weapons?.[w.name]?.nameLocale,w.name)+' · '+w.level+' 级 · 精炼 '+w.refine],
     ['目标',p.useDSL?'自定义 DSL':tr(api.targets?.[run.target]?.nameLocale,run.target)],
     ['套装',c.setNames?.map(k=>tr(api.sets?.[k]?.nameLocale,k)).join(' + ')||'不限'],
     ...['sand','goblet','head'].map((k,i)=>[['时之沙','空之杯','理之冠'][i],p.filter?.[k+'MainStats']?.map(t=>stat[t]||t).join(' / ')||'不限']),
     ['最低充能',Math.round((c.minRecharge??1)*100)+'%']
   ]
   for(const [k,label] of Object.entries({minCritical:'暴击率',minCriticalDamage:'暴击伤害',minElementalMastery:'精通',minAtk:'攻击',minDef:'防御',minHp:'生命'}))
     if(c[k])items.push(['最低'+label,k.startsWith('minCritical')?+(c[k]*100).toFixed(3)+'%':c[k]])
   if(o.self==='manual'&&o.weights){
     const fields=['暴击率','暴击伤害','攻击力%','固定攻击','生命值%','固定生命','防御力%','固定防御','精通','充能效率']
     items.push(['手动权重',o.weights.map((v,i)=>fields[i]+' '+v).join(' · ')])
   }
   const meta=api.buffs?.()||{}
   const lines=buffs(p).map(b=>{
     const m=meta[b.name],values=b.config?.[b.name]||{}
     const params=Object.entries(values).map(([key,value])=>{
       const field=m?.config?.find?.(f=>f.name===key)
       return tr(field?.title,key)+' '+(typeof value==='boolean'?value?'是':'否':value)
     })
     return '<div class="buffLine">'+(m?.badge?'<img alt="" src="'+esc(m.badge)+'">':'')+'<div>'+esc(tr(m?.nameLocale,b.name))+'<small>'+esc(params.join(' · '))+'</small></div></div>'
   })
   body.innerHTML=summary+'<div class="factGrid">'+items.map(([k,v])=>'<div><small>'+k+'</small>'+esc(v)+'</div>').join('')+'</div><details open><summary>增益组 · '+esc(group(p)?.name||'默认')+' · '+lines.length+' 项</summary>'+lines.join('')+'</details>'
 }
 render()
 await Promise.all([window.loadReshapePresetCard(),window.loadMonaEditor()])
 if(!host.isConnected||!$('conditions').open)return
 api=window.reshapePresetUI
 const vnode=Vue.h({setup(){
   ta=api.locale().ta
   const item=structuredClone(p)
   return ()=>Vue.h(api.card,{item,name:run.name,toolbar:false,calculateIcon:false})
 }})
 vnode.appContext=appContext;Vue.render(vnode,host);render()
}
