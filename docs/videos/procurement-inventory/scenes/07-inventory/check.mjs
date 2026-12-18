import {chromium} from '../../../tools/node_modules/playwright-core/index.mjs'
import {pathToFileURL} from 'node:url'
const b=await chromium.launch({channel:'msedge'})
const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:.32})
for(const arg of process.argv.slice(2)){
const [name,t]=arg.split(',')
await p.goto(pathToFileURL('scenes/07-inventory/'+name+'.html').href)
console.log(name,await p.evaluate(async t=>{await document.fonts.ready;for(let a of document.getAnimations()){a.pause();a.currentTime=t*1000}return document.querySelector('.card')?.getBoundingClientRect().bottom},+t||0))
await p.screenshot({path:'output/.work/s7/'+name+'.jpg'})
}
await b.close()
