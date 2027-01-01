const fs=require('fs'),crypto=require('crypto'),path=require('path')
module.exports=function(list,axes,dict,models,mins){
 const file=path.join(__dirname,'skyline.exe')
 if(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')!=='2aa3571c546635de99baf0368b429664b7cabaa8db4d3bdf2556d15f893cba2b')throw Error('索引工具版本不匹配')
 const items=list.filter(a=>a.legal)
 // Identify optional fourth axes by graph dependencies, never by preset name.
 let required=0
 if(axes.length===4&&!mins.some(([k])=>k===axes[3])){
  const needs=Object.keys(dict).filter(k=>models[dict[k]].g.axes.some(ax=>ax.a===axes[3]))
  const a=Number(needs[0]?.split(',')[0])
  if(a&&needs.every(k=>k.startsWith(a+','+a+',')))required=a
 }
 const input=[required,items.length,...items.map(a=>[a.i,a.j,a.s,a.c,...a.v,...Array(4-axes.length).fill(0)].join(' ')),...Object.entries(dict).map(([k,v])=>k.split(',').join(' ')+' '+v)].join('\n')
 // Real descriptors avoid named-pipe restrictions in sandboxed Windows hosts.
 fs.mkdirSync('cache',{recursive:true})
 const dir=fs.mkdtempSync(path.resolve('cache/skyline-'))
 const src=path.join(dir,'input'),dst=path.join(dir,'output')
 let fd,output,str
 try{
  fs.writeFileSync(src,input,{flag:'wx'})
  fd=fs.openSync(src,'r');output=fs.openSync(dst,'wx')
  const proc=require('child_process').spawnSync(file,[],{stdio:[fd,output,'ignore'],windowsHide:true,timeout:240000})
  if(proc.error||proc.status!==0||fs.fstatSync(output).size>128*1024*1024)throw Error('公共配装索引不可用')
  str=fs.readFileSync(dst,'utf8')
 }finally{
  for(let f of [fd,output])if(f!==undefined)fs.closeSync(f)
  for(let f of [src,dst])fs.rmSync(f,{force:true})
  fs.rmdirSync(dir)
 }
 let re=/^(\d+) (\d+) (\d+) (\d+) (\d+)\r?$/gm,arr=[...str.matchAll(re)],bins={inactive:{n:1,bs:{}}},nrows=0
 let combos=[0,1,2,3,4].reduce((s,j)=>s*list.filter(a=>a.legal&&a.i==j).length,1)
 for(let j=0;j<arr.length;j++){
  let m=arr[j],key=m.slice(1,4).join(),b=bins[key]??={n:combos/list.filter(a=>a.legal&&a.i==m[1]).length,bs:{}},rows=b.bs[m[4]]=[]
  let nums=str.slice(m.index+m[0].length,arr[j+1]?.index).trim().split(/\s+/).map(Number)
  if(nums.length!=m[5]*4)throw Error('length')
  for(let k=0;k<nums.length;k+=4){
   let ids=nums.slice(k,k+4),v=axes.map((_,j)=>list[ids[0]].v[j]+list[ids[1]].v[j]+list[ids[2]].v[j]+list[ids[3]].v[j])
   rows.push({ids,v});nrows++
  }
 }
 if(list.some(a=>!bins[a.group]))throw Error('keys')
 return {bins,nrows,combos}
}
