export function mountReshape(root,load,local,appContext){
const $=id=>root.querySelector('#'+id),slots={flower:'生之花',feather:'死之羽',sand:'时之沙',cup:'空之杯',head:'理之冠'},labels={gain:'期望净增',p:'提升概率',cond:'成功时净增',avg:'新分均值',weight:'加权得分',eff:'每尘净增'}
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),num=x=>Math.round(x).toLocaleString(),pc=x=>x==null?'—':(x*100).toFixed(3)+'%'
const names={FinaleOfTheDeepGalleries:'深廊终曲',LongNightsOath:'长夜之誓'}
let data,result,seq=0,busy=false,ctrl,refreshLater=false,refreshTimer
const readCurrent=load,keyFor=k=>k
const historyDB=openHistory()
let coreInfo
let displayed,currentInventory,editorVersion=0
const acc=()=>data?.mona_accounts.currentAccountId
const identity=()=>JSON.stringify([acc(),data?.mona_accounts.allAccounts.find(a=>a.id==acc())?.name])
async function fingerprint(value){
 const bytes=new TextEncoder().encode(JSON.stringify(value))
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.')
}
const panel=recordPanel({$,db:historyDB,identity,current:()=>displayed,busy:()=>busy,show,fail})
const listHistory=panel.list
let overrides={}
function rollKey(){return keyFor('reshape.rolls')+(acc()===1?'':'.'+acc())}
const preset=()=>$('preset').value, pick=()=>data?.['mona_account_presets_'+acc()]?.[preset()]?.item
let draft
const fields=['暴击率','暴击伤害','攻击力%','固定攻击','生命值%','固定生命','防御力%','固定防御','精通','充能效率']
$('weights').innerHTML=fields.map((x,i)=>'<label>'+x+'<input type="number" min="0" step="any" value="'+[1,1,.8,.2,0,0,0,0,.5,.5][i]+'"></label>').join('')
const selfMode=()=>$('scope').value==='self'
function opts(){
 const mode=$('mode').value,self=selfMode()?$('method').value:mode==='delta'?'delta':''
 const samples=+$('samples').value
 const core=selfMode()?'weights':$('core').value||'auto'
 return {core,cold:$('cacheMode').value==='cold',algorithm:draft?.algorithm||'AStarV2',reference:core==='native',overrides,samples,exact:!samples,self,native:true,
 weights:self==='manual'?[...$('weights').querySelectorAll('input')].map(t=>t.value===''?null:+t.value):null,
 deep:!self&&mode==='full',
 id:acc(),name:preset(),fixed:!self&&mode==='fixed',m:+$('m').value,random:!$('roll').selectedIndex,
 burst:false}
}
const methodName=()=>$(selfMode()?'method':'mode').selectedOptions[0].text
const tips={
 full:'固定重塑件，重新选择其余四件，并与不用该件的最佳结果取高。遵守预设套装、主属性和面板限制。可发现跨部位互补，耗时最长。沿用莫娜搜索规则，不保证数学全局最优。',
 fixed:'固定其余四件和原套装效果，只替换同部位主副词条。忽略替换后的套装与面板限制，结果为假想收益。',
 delta:'在最优五件上叠加候选的新旧副属性差，再求目标变化。可体现乘区联动和暴击封顶。单项副属性总量最低截到零，未验证换装可行性或充能门槛。仅表示假想增量。',
 both:'在最优五件上各加减一个平均档，按目标差除以实际跨度求每条相对收益。减量最多为现有副属性总量。计算快，深度溢出时权重可能为零，忽略多条联动。',
 remove:'将最优五件中某类副属性全部移除，用损失除以移除的平均词条数。没有该属性时用增加一条的收益。能体现已有词条价值，但平均贡献不等于下一条的收益。',
 manual:'输入每平均一条的分值。新旧副属性差除以平均档再加权求和。适合通用胚子，不反映封顶和乘区联动。结果单位为分。'
}
const help={
 roll:'指定两条合计命中 max(保底, 二项分布(n, 0.5)) 次，组内等概率。初始档位按面板反推，随机四档假设等概率。固定平均档只替换新强化幅度。4/5 跳可在详情校正。这些是模型假设。',
 accuracy:'全部枚举按反推历史和档位概率加权，六组共享相同结果。预览使用固定种子分层抽样，可能漏掉稀有提升，重复运行不提高精度。搜索范围与概率精度独立。自动搜索在验证通过时复用数学表达式和公共配装，未通过则改用原生计算。原生逐次计算可能耗时较长。',
 order:'净增先把每次负收益截为零。整体以原最优为基准，单件以自身变化为基准。\n01 期望净增兼顾幅度与概率。每尘再除以花羽 1、其余 2。\n02 提升概率偏好稳定，不计幅度。\n03 成功时净增只看成功分支，可能偏爱极小概率。\n04 均值含失败损失，忽略保留权。\n05 期望净增 + λ × 概率，λ 单位为百分点或手动分。点击表头也会重选每件保底。'
}
for(const b of root.querySelectorAll('[data-help]'))b.onclick=()=>{
 const k=b.dataset.help
 $('topic').textContent=k==='method'?methodName():({roll:'重塑分布',accuracy:'精度与耗时',order:'排名指标'})[k]
 $('explain').textContent=help[k]||tips[$(selfMode()?'method':'mode').value]+(selfMode()?'\n\n仅评价副属性的自身变化，不检查重塑后是否满足面板限制。以实测面板作原值，舍入可能影响微小提升。':'\n\n基准为当前预设的仓库最优值。仅伤害目标代表伤害，其他目标按其自身单位计算。')
 $('help').showModal()
}
const ordering=$('order'),home=ordering.parentElement,lambda=$('lambda').parentElement
let settingsBefore
const config=$('config')
$('settings').onclick=()=>{
 panel.cache();$('ranking').append(ordering,lambda)
 settingsBefore=Array.from(config.querySelectorAll('select,input'),el=>[el,el.value,el.checked])
 config.returnValue='';config.showModal()
 config.querySelector('.settingsBody').scrollTop=0
}
$('doneSettings').onclick=()=>config.close('save')
$('cancelSettings').onclick=()=>config.close('cancel')
config.onclose=()=>{
 home.prepend(ordering);home.append(lambda)
 if(!settingsBefore)return
 if(config.returnValue==='save')savePreferences()
 else{
   for(const [el,value,checked] of settingsBefore){
     el.value=value
     if(el.type==='checkbox')el.checked=checked
   }
   change().catch(fail);draw()
 }
 settingsBefore=null
}
const prefs=['core','cacheMode','scope','method','mode','m','samples','roll','order','lambda']
const prefKey=()=> 'reshape.pref.'+identity()
const weightKey=()=>prefKey()+'.weights.'+preset()
const weights=()=>[...$('weights').querySelectorAll('input')]
function savePreferences(){
 if(!data||config.open)return
 const state=Object.fromEntries(prefs.map(k=>[k,$(k).value]))
 localStorage.setItem(prefKey(),JSON.stringify(state))
 if(weights().every(t=>t.value&&t.checkValidity()))localStorage.setItem(weightKey(),JSON.stringify(weights().map(t=>+t.value)))
}
function restoreWeights(){
 const values=JSON.parse(localStorage.getItem(weightKey())||'null')||[1,1,.8,.2,0,0,0,0,.5,.5]
 weights().forEach((t,i)=>t.value=values[i])
}
const defaults=Object.fromEntries(prefs.map(k=>[k,$(k).value]))
function restorePrefs(){
 const state={...defaults,...JSON.parse(localStorage.getItem(prefKey())||'{}')}
 state.core=state.core==='native'||state.reference?'native':'auto'
 if(state.method==='delta'){
   if(state.scope==='self'){state.scope='team';state.mode='delta'}
   state.method='both'
 }
 if(!['full','fixed','delta'].includes(state.mode))state.mode='full'
 for(const k of prefs)$(k).value=state[k]
}
const selection=Vue.reactive({sets:[],stats:[]})
function mountFilters(api){
 const host=$('artifactFilters')
 if(host._vnode)return
 const component={render:()=>Vue.h(Vue.Fragment,null,[
   Vue.h(api.sets,{multiple:true,multipleLimit:1000,showCount:true,placeholder:'套装',modelValue:selection.sets,'onUpdate:modelValue':v=>{selection.sets=v||[];draw()}}),
   Vue.h(api.stats,{multiple:true,includeAny:false,placeholder:'主词条',modelValue:selection.stats,'onUpdate:modelValue':v=>{selection.stats=v||[];draw()}})
 ])}
 const v=Vue.h(component);v.appContext=appContext;Vue.render(v,host)
}
function setName(name){
 if(![...$('preset').options].some(o=>o.value===name))$('preset').add(new Option(name,name))
 $('preset').value=name;restoreWeights()
}
// Keep the same bound controls alive when a preset remounts the Vue editor.
function unmountEditor(){
 const controls=$('reshapeControls')
 controls.hidden=true
 $('params').append(controls)
 Vue.render(null,$('editor'))
}
function renderEditor(blank=false,detached=false){
 const version=++editorVersion,host=$('editor')
 unmountEditor()
 let initial=blank?null:structuredClone(draft)
 let original,loaded=detached||blank?null:preset()
 const bridge=Vue.markRaw({initial,name:loaded,
   create(){setName('未命名试算');draft=null;renderEditor(true)},
   attachControls(slot){
     if(!slot||version!==editorVersion)return
     const controls=$('reshapeControls')
     slot.append(controls)
     controls.hidden=false
   },
   ready(p,api){
     if(version!==editorVersion)return
     host.dataset.ready='1'
     original=p
     $('blank').onclick=bridge.create
     $('limits').onclick=api.limits;$('effects').onclick=api.effects
     mountFilters(api)
     if(!initial){draft=p;initial=structuredClone(p);change().catch(fail)}
   },
   update(name,p){
     if(version!==editorVersion||busy)return
     if(name&&name!==loaded){
       loaded=name;setName(name)
       initial=structuredClone(pick()||p);original=p
     }
     const next=structuredClone(initial)
     for(const k of Object.keys(p))if(k!=='name'&&JSON.stringify(original[k])!==JSON.stringify(p[k]))next[k]=p[k]
     draft=next
     change().catch(fail)
   }})
 host.dataset.ready='0'
 window.loadMonaEditor().then(mod=>{
   if(version!==editorVersion)return
   const vnode=Vue.h(Vue.Suspense,null,{default:()=>Vue.h(mod.default,{reshapeBridge:bridge})})
   vnode.appContext=appContext
   Vue.render(vnode,host)
 }).catch(fail)
}
$('editor').onchange=e=>e.stopPropagation()
function clearCard(){
 const host=$('facts').querySelector('.presetVisual')
 if(host)Vue.render(null,host)
}
$('conditions').onclose=clearCard
$('inspect').onclick=()=>{
 clearCard()
 $('applyHistory').disabled=busy
 $('conditions').showModal()
 reportFacts($,esc,displayed,draft,opts(),currentInventory,appContext).catch(fail)
}
$('applyHistory').onclick=()=>{
 if(busy)return
 const {name,draft:p,options:o}=displayed
 setName(name);draft=structuredClone(p)
 if(!o.algorithm&&displayed.result.generic)draft.algorithm='AStarV2'
 const weighted=o.self&&o.self!=='delta'
 $('scope').value=weighted?'self':'team'
 if(weighted)$('method').value=o.self
 $('mode').value=o.self==='delta'?'delta':o.fixed?'fixed':'full'
 $('m').value=o.m;$('roll').selectedIndex=o.random?0:1
 $('samples').value=o.exact?'0':String(o.samples)
 $('cacheMode').value=o.cold?'cold':'auto'
 $('core').value=o.core==='native'||o.reference?'native':'auto'
 if(o.self==='manual'&&o.weights)weights().forEach((t,i)=>t.value=o.weights[i])
 if(displayed.order){$('order').value=displayed.order;$('lambda').value=displayed.lambda;draw()}
 overrides=displayed.inventory===currentInventory?{...o.overrides}:JSON.parse(localStorage.getItem(rollKey())||'{}')
 renderEditor(false,!pick());$('conditions').close();change().catch(fail)
}
for(let k in slots)$('slot').add(new Option(slots[k],k))
function presets(){
 overrides=JSON.parse(localStorage.getItem(rollKey())||'{}')
 $('preset').replaceChildren()
 const list=Object.entries(data['mona_account_presets_'+acc()]||{}).sort((a,b)=>(a[1]?.sortOrder??0)-(b[1]?.sortOrder??0))
 for(let [k,v] of list)if(v?.item)$('preset').add(new Option(k,k))
 let last=localStorage.getItem(keyFor('reshape.last.'+acc()))
 if(list.some(([k])=>k===last))$('preset').value=last
 else if(list.some(([k])=>k==='丝柯克-苍耀'))$('preset').value='丝柯克-苍耀'
 $('preset').title='全部 '+$('preset').options.length+' 个已保存预设'
}
function fail(e){$('status').textContent=String(e.message||e)}
async function change(){

 let s=++seq
 if(!draft){draft=structuredClone(pick());if(draft?.character&&draft.weapon)renderEditor();else{setName('未命名试算');renderEditor(true);return}}
 let p=draft
 $('settings').disabled=!p;$('go').disabled=!p
 if(!p?.character||!p.weapon||!p.targetFunction){$('settings').disabled=true;$('info').textContent='';$('go').disabled=true;return fail('请在莫娜计算器中保存包含角色、武器和目标的完整预设。')}
 localStorage.setItem(keyFor('reshape.last.'+acc()),preset())
 const o=opts()
 $('draftState').textContent=JSON.stringify(draft)===JSON.stringify(pick())?'':'试算中 · 保存后写入当前副本'
 $('teamBox').hidden=selfMode();$('selfBox').hidden=!selfMode()
 $('weights').hidden=o.self!=='manual'
 coreInfo??=await local('/core')
 if(seq!==s)return
 $('core').closest('label').hidden=selfMode()
 $('coreHelp').textContent=selfMode()?(o.self==='manual'?'按手动权重计算分差。':'原生生成词条权重，再按副词条差值线性求和。'):
   (o.fixed||o.self==='delta'?tips[$('mode').value]+' ':'')+
   (o.reference?'逐向量调用莫娜 '+coreInfo.runtime+'，跳过缓存，适合复核。':'复用数学表达式，验证失败时整次回退原生。')
 $('cacheMode').disabled=o.reference
 $('cacheMode').closest('label').hidden=o.reference
 $('summary').textContent=methodName()
 $('warning').textContent=o.exact?'按完整分布枚举，原生逐次计算可能耗时较长。':'抽样预览可能漏掉提升。'
 const group=p.buffConfigGroups?.[p.activeBuffConfigGroupIndex??0]
 const target=p.useDSL||p.targetFunction.use_dsl?'自定义 DSL':p.targetFunction.name
 const aliases={MaxRecharge:'元素充能效率',MaxATK:'攻击力',MaxHP:'生命值',MaxDEF:'防御力',MaxEM:'元素精通'}
 $('info').textContent='共 '+$('preset').options.length+' 个预设 · '+p.character.level+' 级 · '+p.character.constellation+' 命 · 精炼 '+p.weapon.refine+' 阶 · '+(group?.name||'默认')+' · 启用 '+(group?.buffs??p.buffs??[]).filter(b=>!b.lock).length+' 项增益 · 最低充能 '+Math.round((p.constraint?.minRecharge??1)*100)+'% · 目标 '+(aliases[target]||target)
 $('scope').title=tips[o.self||$('mode').value]
 $('sampleHint').textContent=(selfMode()?'':$('core').selectedOptions[0].text+' · ')+methodName()+' · '+o.m+' 次保底 · '+$('roll').value+' · '+$('samples').selectedOptions[0].text
 $('status').textContent=$('warning').textContent+(aliases[target]?' 当前为属性目标。':'')
 if(result&&!busy)$('status').textContent='左侧为试算参数，右侧保留上次结果。成功完成后自动替换。'
}
function showCandidates(c){
 $('candidateStats').hidden=!c
 $('candidateBreakdown').open=false
 if(!c)return // Older reports have no recorded selection. Never infer it from today's inventory.
 const labels=[['仓库',c.total],['主词条合格',c.main],['套装排除',c.excluded],['参与评价',c.ranked],['保底组合',c.groups]]
 if(c.skipped)labels.splice(3,0,['无法反推',c.skipped])
 $('candidateCounts').innerHTML=labels.map(([name,n])=>'<span>'+name+'<b>'+num(n)+'</b></span>').join('')
 $('candidateReason').textContent=c.reason
 $('candidateStages').textContent='仓库 '+c.total+' 件，排除锁定 '+c.locked+' 件、其余非五星或未满级 '+c.under+' 件，剩余 '+c.eligible+' 件。主词条排除 '+(c.eligible-c.main)+' 件，强化历史无法反推 '+c.skipped+' 件。每件比较六组保底。'
 const headers=['部位','主词条合格',...c.names.map(n=>(names[n]||n)+'套内'),'套装排除','无法反推','参与评价']
 const row=(tag,values)=>'<tr>'+values.map(v=>'<'+tag+'>'+esc(v)+'</'+tag+'>').join('')+'</tr>'
 $('candidateTable').innerHTML='<thead>'+row('th',headers)+'</thead><tbody>'+c.slots.map(s=>row('td',[slots[s.key],s.main,...s.inside,s.excluded,s.main-s.excluded-s.ranked,s.ranked])).join('')+'</tbody>'
}
function show(run,msg){
 const r=run.result
 displayed=run;$('inspect').disabled=false
 $('history').textContent=run.title
 fingerprint(data['mona_account_artifacts_'+acc()]).then(key=>{
   if(displayed===run&&key!==run.inventory)$('shown').textContent+=' · 仓库已变化，仅供回顾'
 })
 $('shown').hidden=false
 $('shown').textContent=run.title+' · '+run.target+' · '+(r.fixed&&r.virtualSet?'假想替换 · 保留原套装效果':r.self==='delta'?'假想副属性增量':r.self?'自身估值':'原仓库基准')+' · '+r.rows.length+' 件'
 $('status').textContent=msg
 $('unit').textContent=r.self==='manual'?'分':'%'
 selection.sets=[];selection.stats=[]; $('slot').value='';$('search').value=''
 $('dialog').close()
 result=r
 if(r.rows.some(a=>!a.setKey)&&run.inventory===currentInventory){
   const byId=new Map(Object.values(data['mona_account_artifacts_'+acc()]).flat().map(a=>[a.id,a]))
   for(const a of r.rows){const t=byId.get(a.id);if(t){a.setKey=t.setName;a.mainKey=t.mainTag.name}}
 }
 $('artifactFilters').hidden=r.rows.some(a=>!a.setKey)
 $('intro').hidden=true
 labels.avg=r.self?'平均变化':'新分均值'
 $('order').querySelector('[value=avg]').textContent='04 '+labels.avg
 $('weightsOut').textContent=r.weights?fields.map((k,i)=>k+' '+gain(r.weights[i])).join('　'):r.self?tips.delta:r.virtualSet?tips.fixed:''
 $('foot').textContent=r.skipped.length?'无法反推，已跳过 '+r.skipped.map(n=>'#'+n).join('、'):'已按两两组合比较六组保底。编号优先沿用 ReshapeLab，新增物品另行编号。'
 showCandidates(r.selection)
 $('output').hidden=false;draw()
}
function gain(v){return v==null?'—':result?.self==='manual'?v.toFixed(4)+' 分':pc(v)}
function score(t,a){return {...t,eff:t.gain/(['flower','feather'].includes(a.slot)?1:2),weight:t.gain+Math.max(0,+$('lambda').value)/(result.self==='manual'?1:100)*t.p}}
function sorted(a){
 let k=$('order').value
 return a.results.map(t=>score(t,a)).sort((u,v)=>(v[k]??-1)-(u[k]??-1)||v.gain-u.gain||v.p-u.p)
}
const pair=(a,t)=>t.pair.map(i=>a.tags[i][0].replace('暴击率%','暴击率').replace('暴击伤害%','暴击伤害')).join(' + ')
const tags=a=>a.tags.map(([k,v])=>k.endsWith('%')?k.slice(0,-1)+' '+(v*100).toFixed(1)+'%':k+' '+v).join('　')
function metric(v){
 if(result.target==='MaxRecharge'||result.target==='MaxCritical'||result.target==='MaxCriticalDamage')return pc(v)
 return Math.abs(v)<100?v.toLocaleString('zh-CN',{maximumFractionDigits:5}):num(v)
}
function cells(t,best){
 return Object.keys(labels).map(k=>'<td class="'+(k===$('order').value?'hot':'')+'">'+(k==='p'?pc(t[k]):k==='avg'&&!result.self?metric(t[k]):gain(t[k]))+(best&&k===$('order').value&&best[k]>0?'<div class="bar" style="width:'+100*t[k]/best[k]+'%"></div>':'')+'</td>').join('')
}
function draw(){
 if(!result)return
 let k=$('order').value,q=$('search').value.trim().replace('#',''),slot=$('slot').value
 let list=result.rows.filter(a=>(!slot||a.slot===slot)&&(!q||String(a.no)===q)&&(!selection.sets.length||selection.sets.includes(a.setKey))&&(!selection.stats.length||selection.stats.includes(a.mainKey))).map(a=>({a,t:sorted(a)[0]})).sort((u,v)=>(v.t[k]??-1)-(u.t[k]??-1)||v.t.gain-u.t.gain||v.t.p-u.t.p)
 let first=list[0],win=!!first&&(first.t.gain>0||k==='avg'),title=win?'#'+first.a.no+' · '+slots[first.a.slot]:'暂无提升'
 $('hero').innerHTML='<div>'+(result.self==='manual'?'<small>比较基准</small><b>自身分差</b>每平均一条计分':'<small>原最优目标值 · '+esc(result.target)+'</small><b>'+metric(result.ref)+'</b>'+result.base.map(n=>'#'+n).join(' / '))+'</div><div><small>当前筛选首选</small><b>'+title+'</b>'+(win?esc(pair(first.a,first.t)):'')+'</div><div><small>期望净增</small><b>'+(win?gain(first.t.gain):'—')+'</b></div><div><small>提升概率</small><b>'+(win?pc(first.t.p):'—')+'</b></div>'
 $('note').textContent=list.length+' 件 · 点击表头同时切换保底组合和跨件排名。点击编号查看全部组合。'
 $('table').innerHTML='<thead><tr><th>编号</th><th>套装 / 部位 / 副词条</th><th>建议保底</th>'+Object.entries(labels).map(([key,label])=>'<th data-k="'+key+'">'+label+(k===key?' ↓':'')+'</th>').join('')+'</tr></thead><tbody>'+list.map(({a,t})=>'<tr><td><button data-no="'+a.no+'">#'+a.no+'</button></td><td><b>'+esc(names[a.set]||a.set)+' · '+slots[a.slot]+' · '+esc(a.main)+'</b>　'+a.rolls.split('/').sort().join('/')+' 跳<small>'+esc(tags(a))+'</small></td><td>'+(t[k]==null?'—':esc(pair(a,t)))+'</td>'+cells(t,first.t)+'</tr>').join('')+'</tbody>'
 $('table').parentElement.scrollTop=0
}
$('table').onclick=e=>{
 let {k,no}=e.target.dataset
 if(k){$('order').value=k;savePreferences();draw()}
 if(no){
 let a=result.rows.find(a=>a.no==no)
 $('detail').innerHTML='<h2>#'+no+'　'+esc(names[a.set]||a.set)+' · '+slots[a.slot]+'</h2><p>'+esc(tags(a))+'</p><p>'+(result.self?'单件变化峰值 '+gain(a.peak):'使用这件的重塑前目标值 '+(a.before?metric(a.before):'不满足限制')+' · '+(result.samples?'抽样最高值':'模型最高值')+' '+(a.peak?metric(a.peak):'—'))+'</p><table><tr><th>保底组合</th>'+Object.values(labels).map(v=>'<th>'+v+'</th>').join('')+'</tr>'+sorted(a).map(t=>'<tr><td>'+esc(pair(a,t))+'</td>'+cells(t)+'</tr>').join('')+'</table>'
 if(!busy&&displayed.inventory===currentInventory&&displayed.name===preset()&&JSON.stringify(displayed.draft)===JSON.stringify(draft)&&(a.rolls.includes('/')||overrides[a.id])){
 let sel=document.createElement('select')
 sel.add(new Option('自动反推',''));sel.add(new Option('4 跳 · 初始三词条','4'));sel.add(new Option('5 跳 · 初始四词条','5'))
 sel.value=overrides[a.id]||''
 sel.onchange=()=>{
 if(sel.value)overrides[a.id]=+sel.value;else delete overrides[a.id]
 localStorage.setItem(rollKey(),JSON.stringify(overrides));$('dialog').close();fail('跳数已更新，点击开始计算后生效。')
 }
 $('detail').append('原强化次数（下次计算生效） ',sel)
 }
 $('dialog').showModal()
 }
}
$('params').onchange=e=>{if(e.target.id==='preset')draft=null;change().catch(fail)}
$('nativeBox').onchange=()=>change().catch(fail)
$('stop').onclick=()=>ctrl?.abort()
for(let k of ['slot','order','search','lambda'])$(k).oninput=()=>{draw();if(k==='order'||k==='lambda')savePreferences()}
$('go').onclick=async()=>{
 if(busy)return
 ctrl=new AbortController();$('stop').hidden=false
 ++seq;busy=true;$('go').disabled=true;$('editor').inert=true;$('history').disabled=true
 for(let t of root.querySelectorAll('#params select,#params button:not(#go),#nativeBox select,#nativeBox input'))if(!$('editor').contains(t))t.disabled=true
 try{
 const latest=await readCurrent()
 if(JSON.stringify(latest)!==JSON.stringify(data)){refreshLater=true;fail('数据已变化，已停止使用旧预设。');return}
 
 $('status').textContent='正在准备计算…'
 const trial=structuredClone(data)
 const table=trial['mona_account_presets_'+acc()]??={}
 Object.defineProperty(table,preset(),{value:{item:draft},enumerable:true,configurable:true})
 savePreferences()
 const options=structuredClone(opts()),account=identity()
 const inventory=currentInventory
 const key=await fingerprint(['v17',(coreInfo??await local('/core')).version,account,inventory,draft,options])
 const cached=await historyDB('get',key).catch(()=>null)
 if(ctrl.signal.aborted)return
 if(cached&&!options.reference&&!options.cold){show(cached,'已复用相同仓库与参数的结果');return}
 const time=Date.now(),name=preset(),method=methodName()
 const response=await fetch('/run',{signal:ctrl.signal,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:trial,opts:options})})
 let s=''
 const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
 while(true){let {value:text,done}=await reader.read();if(done)break
 s+=text
 let parts=s.split('\n');s=parts.pop()
 for(let part of parts){
 let v=JSON.parse(part)
 if(v.error)throw Error(v.error)
 if(v.result){
   const r=v.result
   const engine=r.generic?(r.exact?'枚举':'抽样 '+r.samples):'公式枚举'
   const title=[new Date(time).toLocaleString(),name+(JSON.stringify(draft)===JSON.stringify(pick())?'':'（试调）'),method,r.route||'旧版公式',options.m+'保底',options.random?'随机':'均档',engine,'全部'].join(' · ')
   const run={order:$('order').value,lambda:$('lambda').value,key,account,inventory,time,name,title,method,options,target:r.target,draft:structuredClone(draft),result:r}
   show(run,'计算完成')
   try{
     await historyDB('put',run);await listHistory()
     const stat=r.statsRun
     fail('已自动保存 · '+((Date.now()-time)/1000).toFixed(1)+' 秒 · '+r.route+
      (r.fallback?' · '+r.fallback:'')+(stat?' · 求值向量 '+stat.computed+' · 合并 '+stat.merged:'')+
      (stat?.nrows?' · 公共配装 '+stat.nrows:'')+(stat?.cacheError?' · 缓存不可用':''))
   }
   catch(e){fail('计算完成，自动保存失败：'+e.message)}
 }
 else $('status').textContent=(v.stage||'正在计算')+(v.n?'　'+v.i+' / '+v.n:'')
 }
 }
 if(s)throw Error(JSON.parse(s).error)
 }catch(e){fail(e.name==='AbortError'?'计算已停止。':e)}finally{busy=false;$('editor').inert=false;$('history').disabled=false;$('stop').hidden=true;$('go').disabled=false;for(let t of root.querySelectorAll('#params select,#params button:not(#go),#nativeBox select,#nativeBox input'))if(!$('editor').contains(t))t.disabled=false
 $('cacheMode').disabled=opts().reference
 if(refreshLater||sessionStorage.getItem('reshape.open')){refreshLater=false;refresh().catch(fail)}
 }
}

let refreshId=0
async function refresh(force=false){
 const ticket=++refreshId,d=await readCurrent()
 if(ticket!==refreshId)return
 const requested=sessionStorage.getItem('reshape.open')
 if(busy){
   refreshLater=true
   if(requested||acc()!==d.mona_accounts.currentAccountId)ctrl?.abort()
   return
 }
 if(!force&&!requested&&data&&JSON.stringify(data)===JSON.stringify(d))return
 const prev=preset(),old=identity()
 if(requested)sessionStorage.removeItem('reshape.open')
 draft=null;data=d
 const switched=old!==identity()
 currentInventory=await fingerprint(d['mona_account_artifacts_'+acc()])
 if(ticket!==refreshId)return
 if(displayed&&!switched&&currentInventory!==displayed.inventory)$('shown').textContent=displayed.title+' · 仓库已变化，仅供回顾'
 if(switched){
   panel.reset();settingsBefore=null;config.close()
   result=displayed=null;$('inspect').disabled=true;$('conditions').close();restorePrefs()
   $('output').hidden=$('shown').hidden=true;$('intro').hidden=false
   $('dialog').close()
   for(const k of ['table','hero','weightsOut','foot','detail'])$(k).replaceChildren()
 }
 presets()
 const desired=requested||(!switched&&prev)
 if(desired&&[...$('preset').options].some(t=>t.value===desired))$('preset').value=desired
 restoreWeights();await change()
 if(switched)await listHistory(true)
}
const sync=()=>refresh().catch(fail)

 function saved(){clearTimeout(refreshTimer);refreshTimer=setTimeout(sync,160)}
 window.addEventListener('mona-saved',saved)
 window.addEventListener('focus',saved)
 sync.dispose=()=>{clearCard();panel.reset();++editorVersion;Vue.render(null,$('artifactFilters'));Vue.render(null,$('editor'));ctrl?.abort();clearTimeout(refreshTimer);window.removeEventListener('mona-saved',saved);window.removeEventListener('focus',saved)}
 return sync
}
