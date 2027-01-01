const pagesByName=require('../../mona/reshape/release.json').pages
const fs = require('node:fs')
process.chdir(require('node:path').join(__dirname, '../..'))
const vendor = ['vue/dist/vue.global.prod.js','vue-router/dist/vue-router.global.prod.js',
  'echarts/dist/echarts.min.js','vue-echarts/dist/index.umd.min.js']
let count = 0
const html = fs.readFileSync('dist/index.html','utf8')
  .replace(/<script>[\s\S]*?<\/script>/g,'')
  .replace(/https:\/\/npm.elemecdn.com\/[^"]+/g,()=>'/local/'+count++ +'.js')
if (count !== vendor.length) throw Error('Unexpected CDN dependencies')
const {shell,bundle,presetPage,plan} = require('../../mona/reshape/integrate')(html)
const offline = fs.readFileSync(__dirname+'/offline.js','utf8')
const first = fs.readFileSync(__dirname+'/first-run.js','utf8')
const anchor = '\nawait load();'
if(bundle.split(anchor).length !== 2) throw Error('Unexpected bootstrap')
const pages = {
  'index.html': shell.replace('<head>',()=>'<head><script>'+offline+'</script>'),
  [pagesByName.app]: bundle.replace(anchor,()=>first+'\nawait firstRun();'+anchor),
  [pagesByName.presets]: presetPage,
  [pagesByName.plan]: plan
}
vendor.forEach((file,i)=>pages['local/'+i+'.js']=fs.readFileSync('tools/node_modules/'+file,'utf8'))
process.stdout.write(JSON.stringify(pages))
