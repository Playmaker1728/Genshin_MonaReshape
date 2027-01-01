const {parentPort,workerData:{data,opts}}=require('node:worker_threads')
require('./mona/reshape/rank').rank(data,{...opts,resume:!opts.audit&&!opts.reference&&!opts.cold},(i,n,stage)=>{if(stage||i%10===0)parentPort.postMessage({i,n,stage})}).then(result=>parentPort.postMessage({result})).catch(e=>parentPort.postMessage({error:e.message}))
