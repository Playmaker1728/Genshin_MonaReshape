async function firstRun(){
 const db=await new Promise((resolve,reject)=>{
   const q=indexedDB.open('localforage')
   q.onupgradeneeded=()=>q.result.createObjectStore('keyvaluepairs')
   q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)
 })
 try{
 const accounts=await new Promise((resolve,reject)=>{
  const r=db.transaction('keyvaluepairs').objectStore('keyvaluepairs').get('mona_accounts')
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
 })
 if(accounts?.allAccounts?.length)return
 const app=document.getElementById('app')
 app.innerHTML='<section id="first"><form><div class="logo">✦</div><small>莫娜占卜铺　/　重塑计算</small><h1>创建本地账号</h1><p>输入一个名字来区分不同仓库。无需登录，所有计算都在本机完成。</p><label>账号名称<input maxlength="36" required autofocus autocomplete="off" placeholder="例如：我的主号"></label><button>创建并进入仓库</button><aside>账号、预设和历史保存在程序旁的 Data 文件夹。<br>退出程序后，带上 EXE 和 Data 即可迁移。</aside></form></section>'
 const style=document.createElement('style')
 style.textContent='#first{position:fixed;inset:0;display:grid;place-items:center;overflow:auto;background:radial-gradient(ellipse at 75% 25%,#e3efff,transparent 62%),#f5f8fc;font:15px/1.65 "Microsoft YaHei UI",sans-serif;color:#334155}#first form{box-sizing:border-box;background:white;width:min(450px,94vw);padding:38px 40px;border-radius:16px;box-shadow:0 18px 50px #244e8314;border:1px solid #e2ebf7;text-align:left}#first .logo{border-radius:13px;display:inline-grid;place-items:center;background:#409eff;font-size:26px;color:white;width:44px;height:44px;margin-right:14px;vertical-align:middle}#first small{color:#4189d3;font-size:14px}#first h1{font-size:26px;margin:24px 0 8px}#first p{color:#68768b;margin:0 0 22px}#first input,#first button{box-sizing:border-box;display:block;width:100%;font:inherit;border-radius:6px;padding:10px 12px;border:1px solid #d9e1ed;margin:6px 0 18px;color:inherit}#first input:focus{outline:2px solid #9bceff}#first button{background:#2786ee;color:white;cursor:pointer;border:none}#first button:hover{background:#1777de}#first aside{font-size:12px;color:#78889d}'
 document.head.append(style)
 const input=app.querySelector('input');input.focus()
 const name=await new Promise(done=>app.querySelector('form').onsubmit=e=>{e.preventDefault();if(input.value.trim())done(input.value.trim())})
 const entries={mona_meta:{version:1},backend_meta:{version:1,lastModified:Date.now()},mona_accounts:{currentAccountId:1,allAccounts:[{id:1,name}]},mona_account_artifacts_1:{flower:[],feather:[],sand:[],cup:[],head:[]},mona_account_presets_1:{},mona_account_kumi_1:[]}
 await new Promise((resolve,reject)=>{
  const tx=db.transaction('keyvaluepairs','readwrite'),store=tx.objectStore('keyvaluepairs')
  for(const [k,v] of Object.entries(entries))store.add(v,k)
  tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('账号保存失败'))
 })
 style.remove();app.replaceChildren()
 location.hash='/artifacts'
 }finally{db.close()}
}
