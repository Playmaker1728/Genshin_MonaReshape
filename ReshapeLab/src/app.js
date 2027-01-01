const $=id=>document.getElementById(id),esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const opt=(k,v)=>'<option value="'+esc(k)+'">'+esc(v)+'</option>',options=o=>Object.entries(o).map(([k,v])=>opt(k,v)).join('')
const measures={gain:'01 期望净增',p:'02 提升概率',cond:'03 成功时净增',avg:'04 新分均值',weighted:'05 加权得分'}
const named=k=>Object.hasOwn(sets,k)?sets[k]:k,title=k=>Object.hasOwn(titles,k)?titles[k]:k
const fmt=(v,k)=>v==null?'—':k==='p'?(v*100).toFixed(2)+'%':v.toFixed(4)
const tag=t=>esc(title(t.name).replace('%',''))+' '+tagVal(t)+(units(t)===100?'%':'')
const pair=(a,r)=>r?esc([r.i,r.j].map(i=>title(a.normalTags[i].name)).join(' + ')):'—'
let db,rev,slot='flower',map=new Map(),worker,dirty=false,saving=false,failed=false,active=()=>db.accounts[db.active],cfg=()=>active().cfg
const headers={session:document.querySelector('meta[name=session]').content}
async function save(){
 dirty=true
 if(saving||failed)return
 saving=true
 try{
 while(dirty){
 dirty=false;$('state').textContent='保存中'
 const r=await fetch('/db',{method:'POST',headers:{...headers,rev},body:JSON.stringify(db)})
 if(!r.ok)throw Error(r.status===409?'其他页面已更改数据，请刷新后再操作':'写入失败，请检查启动窗口和目录权限')
 rev=await r.text()
 }
 $('state').textContent='已保存 · 本机'
 }catch(e){failed=true;$('state').textContent='未保存';alert(e.message);document.querySelector('main').inert=true}
 finally{saving=false}
}
window.onbeforeunload=e=>{if(saving||dirty){e.preventDefault();e.returnValue=true}}
function modal(html){
 $('modal').innerHTML='<div class="flex"><button class="push" id="close">关闭 ×</button></div>'+html
 $('close').onclick=()=>$('modal').close()
 if(!$('modal').open)$('modal').showModal()
}
function accountUI(){
 $('account').innerHTML=db.accounts.map((a,i)=>opt(i,a.name)).join('')
 $('account').value=db.active
 for(let k of ['mode','strategy','m','random','H','L','same'])$(k).value=k==='same'?+cfg()[k]:cfg()[k]
 $('weights').innerHTML=stats.map((r,i)=>'<label>'+r[0]+'<input type="number" min="0" max="100" step="any" value="'+cfg().w[i]+'"></label>').join('')
 $('pending').textContent='按账号独立保存。例示权重不代表所有角色。'
 resetFilters();compute()
}
function resetFilters(){
 for(let k of ['set','main','lock','search'])$(k).value=''
}
function filters(){
 let list=active().list
 $('counts').textContent=list.length+' 件库存　/　'+list.filter(ready).length+' 件满级五星'
 $('tabs').innerHTML=Object.entries(slots).map(([k,v])=>'<button data-slot="'+k+'" class="'+(k===slot?'on':'')+'">'+v+' · '+list.filter(a=>a.position===k&&($('view').value==='all'||ready(a))).length+'</button>').join('')
 for(let id of ['set','main']){
 let old=$(id).value,keys=[...new Set(list.filter(a=>a.position===slot).map(a=>id==='set'?a.setName:a.mainTag.name))]
 $(id).innerHTML=opt('',id==='set'?'全部套装':'全部主属性')+keys.map(k=>opt(k,id==='set'?named(k):title(k))).join('')
 if(keys.includes(old))$(id).value=old
 }
}
function compute(){
 worker?.terminate()
 const c=cfg(),items=active().list.filter(a=>a.position===slot)
 $('groupBox').hidden=c.mode!=='best';$('HBox').hidden=c.mode!=='target';$('LBox').hidden=c.strategy!=='weighted'
 $('hint').textContent=({own:'以每件自身总分为基准，衡量重塑后相对原件的提升。',best:'比较同部位、同主属性的全库最高预计总分。若本件的某个候选原分更高，该历史以本件为准。',target:'按超过指定总分的部分计分。目标低于原分时也会计入已拥有的价值。'})[c.mode]+(c.strategy==='avg'?' 04 忽略基准，仅按候选新总分排名。':'')+(c.random?' 四档重抽为进阶假设。':'')
 filters();map.clear()
 $('info').textContent='枚举六种组合中…';$('results').innerHTML=''
 worker=new Worker('worker.js')
 worker.onmessage=e=>{
 if(e.data.error){$('info').textContent=e.data.error;return}
 map=new Map(e.data.map(x=>[x.id,x]));render()
 }
 worker.onerror=()=>{$('info').textContent='计算失败，请重启程序'}
 worker.postMessage({items,cfg:c})
}
const metrics=(r,k)=>Object.keys(measures).map(id=>'<td class="'+(k===id?'accent':'')+'">'+fmt(r?.[id],id)+'</td>').join('')
function render(){
 let c=cfg(),k=c.strategy,list=active().list.filter(a=>a.position===slot&&($('view').value==='all'||ready(a))&&(!$('set').value||a.setName===$('set').value)&&(!$('main').value||a.mainTag.name===$('main').value)&&(!$('lock').value||a.lock===($('lock').value==='yes'))&&[a.id,a.equip,named(a.setName),a.setName,...a.normalTags.map(t=>title(t.name))].join(' ').toLowerCase().includes($('search').value.trim().toLowerCase()))
 const top=a=>map.get(a.id)?.rows[0]
 list.sort((a,b)=>compare(k)(top(a)||{},top(b)||{})||a.id-b.id)
 let estimated=0,missing=0
 let html=list.map((a,i)=>{
 let v=map.get(a.id),t=top(a),r=t?.[k]!=null?t:null
 if(v?.uncertain)estimated++
 if(v&&!t)missing++
 let status=!ready(a)?'不参与':!t?'待校正':v.uncertain?'估算':a.manual?'手动':'反推'
 let ref=c.mode==='own'?v?.score:c.mode==='best'?v?.ref:c.H
 return '<tr><td>'+(r?i+1:'—')+'<small>#'+a.id+'</small></td><td class="name"><b>'+esc(named(a.setName))+'</b><small>'+tag(a.mainTag)+' · '+a.star+'★ +'+a.level+'</small><small>'+esc(a.equip||'')+' '+(v?.ns.slice().sort().join('/')||'')+(v?.ns.length?' 跳 ':'')+'<span class="tag">'+status+'</span></small></td><td class="subs">'+a.normalTags.map(t=>'<span>'+tag(t)+'</span>').join('')+'</td><td>'+(t?fmt(v.score):'—')+'<small>'+(t?fmt(ref):'—')+'</small></td><td>'+pair(a,t&&!t.p&&k!=='avg'?null:r)+'<small>'+(t&&!t.p&&k!=='avg'?'无超额':'')+'</small></td>'+metrics(t,k)+'<td><button data-lock="'+a.id+'">'+(a.lock?'已锁定':'锁定')+'</button> <button data-id="'+a.id+'">详情</button></td></tr>'
 }).join('')
 $('info').textContent=list.length+' 件 · '+estimated+' 估算 · '+missing+' 待校正'
 $('results').innerHTML=html?'<table><thead><tr><th>排名</th><th>套装 / 主属性</th><th style="text-align:left">副词条</th><th>当前分<br>基准</th><th>建议保底</th>'+Object.entries(measures).map(([id,l])=>'<th><button data-key="'+id+'" class="'+(k===id?'on':'')+'">'+l.slice(3)+(id===k?' ↓':'')+'</button></th>').join('')+'<th>管理</th></tr></thead><tbody>'+html+'</tbody></table>':'<p class="note">暂无符合条件的圣遗物。可清除筛选或导入 Mona 文件。</p>'
}
function detail(a){
 let v=map.get(a.id)
 modal('<h2>#'+a.id+'　'+esc(named(a.setName))+' · '+slots[a.position]+'</h2><p>'+tag(a.mainTag)+'　'+a.normalTags.map(tag).join('　')+'</p>'+
 (v?'<p>强化次数（按上方副词条顺序）　'+(v.counts.join(' 或 ')||'无法反推，请核对数值或手动指定')+'</p><p class="note">'+(a.manual&&!v.uncertain?'使用手动记录':v.uncertain?'存在多种可行历史，表中为加权估算。':'依据档位表反推。')+' '+$('hint').textContent+'</p><div class="table"><table><tr><th>保底组合</th>'+Object.values(measures).map(n=>'<th>'+n.slice(3)+'</th>').join('')+'</tr>'+v.rows.map(r=>'<tr><td>'+pair(a,r)+'</td>'+metrics(r,cfg().strategy)+'</tr>').join('')+'</table></div>':'<p>仅满级五星参与重塑。</p>')+
 '<p class="flex"><button id="edit" '+(a.lock?'disabled':'')+'>编辑 / 校正</button><button id="del" class="danger" '+(a.lock?'disabled':'')+'>删除</button>'+(a.lock?'请先在列表解锁':'')+'</p>')
 $('edit').onclick=()=>edit(a)
 $('del').onclick=()=>{if(!a.lock&&confirm('删除本地记录 #'+a.id+'？不会改动源文件。')){active().list=active().list.filter(x=>x!==a);commit()}}
}
function commit(){$('modal').close();save();compute()}
function edit(a){
 const sub=options(Object.fromEntries(ids.map(i=>[i,titles[i]])))
 modal('<h2>'+(a?'编辑 #'+a.id:'新增圣遗物')+'</h2><form id="form"><div class="grid"><label>套装名 / 代码<input required list="names" id="setName"><datalist id="names">'+[...new Set([...Object.keys(sets),...active().list.map(x=>x.setName)])].map(k=>opt(k,named(k))).join('')+'</datalist></label><label>部位<select id="slot">'+options(slots)+'</select></label><label>星级<input id="stars" required type="number" min="1" max="5"></label><label>等级<input id="level" required type="number" min="0" max="20"></label></div><div class="grid"><label>主属性<select id="primary">'+options(titles)+'</select></label><label>主属性数值<input id="amount" required type="number" min="0" step="any"></label><label>装备角色<input id="equip"></label></div><p>百分比按面板输入，例如 12.8% 填 12.8。固定数值不换算。</p><label><span><input type="checkbox" id="manual"> 手动指定各条强化次数和初始档位（仅五星 +20）</span></label><div class="editrow"><small>副属性</small><small>数值</small><small>强化次数</small><small>初始档位</small></div>'+
 [0,1,2,3].map(i=>'<div class="editrow"><select id="sub'+i+'"><option value="">无</option>'+sub+'</select><input type="number" step="any" min="0" id="val'+i+'"><input id="num'+i+'" type="number" min="0" max="5" required><select id="tier'+i+'"></select></div>').join('')+
 '<p class="warn" id="error"></p><button class="primary">保存记录</button></form>')
 $('slot').value=a?.position||slot;$('setName').value=a?.setName||'';$('stars').value=a?.star||5;$('level').value=a?.level??20
 if(a&&!Object.hasOwn(titles,a.mainTag.name))$('primary').insertAdjacentHTML('beforeend',opt(a.mainTag.name,a.mainTag.name))
 $('primary').value=a?.mainTag.name||({flower:'lifeStatic',feather:'attackStatic'}[slot]||'attackPercentage')
 $('amount').value=a?tagVal(a.mainTag):'';$('equip').value=a?.equip||'';$('manual').checked=!!a?.manual
 for(let i=0;i<4;i++){
 let t=a?.normalTags[i]
 $('sub'+i).value=t?.name||'';$('val'+i).value=t?tagVal(t):''
 $('num'+i).value=a?.manual?.c[i]??0
 const refresh=()=>{$('tier'+i).innerHTML=opt(-1,'未知')+(stats[ids.indexOf($('sub'+i).value)]?.slice(1).map((v,k)=>opt(k,v/100)).join('')||'')}
 $('sub'+i).onchange=refresh;refresh();$('tier'+i).value=a?.manual?.f[i]??-1
 }
 $('manual').onchange=()=>{for(let i=0;i<4;i++)$('num'+i).disabled=$('tier'+i).disabled=!$('manual').checked}
 $('manual').onchange()
 $('form').onsubmit=e=>{
 e.preventDefault()
 try{
 function tagIn(name,x){if(!x||+x<=0)throw Error('请填写有效的属性数值');return {name,value:+x/units({name})}}
 let raw=$('setName').value.trim()
 let obj={omit:false,lock:false,...a,id:a?.id??Math.max(0,...active().list.map(x=>x.id))+1,setName:Object.keys(sets).find(k=>sets[k]===raw)||raw,position:$('slot').value,star:+$('stars').value,level:+$('level').value,mainTag:tagIn($('primary').value,$('amount').value),equip:$('equip').value||null,normalTags:[],manual:null}
 for(let i=0;i<4;i++)if($('sub'+i).value)obj.normalTags.push(tagIn($('sub'+i).value,$('val'+i).value))
 validate(obj)
 if(obj.normalTags.some(t=>t.name===obj.mainTag.name))throw Error('主副属性不能相同')
 if($('manual').checked){
 let c=[0,1,2,3].map(i=>+$('num'+i).value),f=c.map((_,i)=>+$('tier'+i).value),n=c.reduce((x,y)=>x+y)
 if(!ready(obj)||![4,5].includes(n))throw Error('需为满级五星，强化次数合计 4 或 5')
 if(obj.normalTags.some((t,i)=>!possible(t).some(r=>r.n===c[i]+1&&(f[i]<0||r.first===f[i]))))throw Error('所选档位和次数无法得到输入数值，请检查')
 obj.manual={c,f,n,q:1}
 }
 if(a)Object.assign(a,obj);else active().list.push(obj)
 slot=obj.position;resetFilters();$('view').value=ready(obj)?'rank':'all';commit()
 }catch(err){$('error').textContent=err.message}
 }
}
$('strategy').innerHTML=options(measures)
$('add').onclick=()=>edit()
$('results').onclick=e=>{
 let d=e.target.closest('button')?.dataset;if(!d)return
 if(d.key){$('strategy').value=d.key;$('strategy').onchange();return}
 let a=active().list.find(a=>a.id===+(d.id||d.lock));if(!a)return
 if(d.lock){a.lock=!a.lock;save();render()}else detail(a)
}
$('tabs').onclick=e=>{if(e.target.dataset.slot){slot=e.target.dataset.slot;resetFilters();compute()}}
for(let k of ['main','set','search','lock'])$(k).oninput=render
$('view').onchange=()=>{filters();render()}
$('clear').onclick=()=>{resetFilters();render()}
for(let k of ['mode','strategy','H','L','same','m','random'])$(k).onchange=()=>{
 let x=$(k).value
 if(['H','L'].includes(k)&&(!x||+x<0||+x>1e6)){alert('请输入 0 至 1000000');$(k).value=cfg()[k];return}
 cfg()[k]=k==='same'?!!+x:['mode','strategy'].includes(k)?x:+x
 save();compute()
}
$('weights').oninput=()=>$('pending').textContent='权重改动尚未应用'
$('apply').onclick=()=>{
 let w=Array.from($('weights').querySelectorAll('input'),i=>i.value)
 if(w.some(v=>!v||+v<0||+v>100||Math.abs(+v-Math.round(+v*1e5)/1e5)>1e-9))return alert('权重须为 0 至 100，最多五位小数')
 cfg().w=w.map(Number);$('pending').textContent='权重已应用';save();compute()
}
$('default').onclick=()=>{Array.from($('weights').querySelectorAll('input')).forEach((e,i)=>e.value=baseConfig().w[i]);$('apply').onclick()}
function switchTo(i){db.active=i;$('view').value='rank';save();accountUI()}
$('account').onchange=()=>switchTo(+$('account').value)
for(let k of ['create','rename'])$(k).onclick=()=>{
 let name=prompt('账号名称',k==='rename'?active().name:'')?.trim()
 if(!name)return
 if(db.accounts.some(a=>a.name===name))return alert('账号名已存在')
 if(k==='rename'){active().name=name;save();$('account').selectedOptions[0].textContent=name}
 else switchTo(db.accounts.push({name,list:[],cfg:baseConfig()})-1)
}
$('import').onclick=()=>$('file').click()
$('file').onchange=async()=>{
 let f=$('file').files[0];if(!f)return
 $('file').value=''
 try{
 let list=parseMona(JSON.parse((await f.text()).replace(/^\uFEFF/,'')))
 modal('<h2>导入至 '+esc(active().name)+'</h2><p>'+esc(f.name)+' · '+list.length+' 件，其中满级五星 '+list.filter(ready).length+' 件</p><p>'+Object.entries(slots).map(([k,v])=>v+' '+list.filter(a=>a.position===k).length).join('　')+'</p><p>追加会保留所有记录，包括相同圣遗物。替换会移除本账号未锁定的旧记录，保留锁定记录；再次导入同一件可能产生重复。建议独立快照使用新账号。</p><div class="flex"><button class="primary" id="append">追加到当前账号</button><button id="replace">替换未锁定记录</button></div>')
 for(let k of ['append','replace'])$(k).onclick=()=>{
 if(k==='replace'&&!confirm('确认替换当前账号所有未锁定记录？'))return
 let id=Math.max(0,...active().list.map(a=>a.id))
 list.forEach(a=>a.id=++id)
 active().list=active().list.filter(a=>k==='append'||a.lock).concat(list)
 slot=list[0].position;resetFilters();$('view').value='rank';commit()
 }
 }catch(e){alert('未导入：'+e.message)}
}
async function boot(){
 const r=await fetch('/db',{headers});rev=r.headers.get('rev');db=await r.json()
 $('state').textContent='本机存储';accountUI()
}
boot().catch(e=>alert('请使用启动.cmd 打开程序。'+e.message))

