importScripts('core.js','model.js')
onmessage=e=>{try{postMessage(analyze(e.data.items,e.data.cfg))}catch(error){postMessage({error:error.message})}}
