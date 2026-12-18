import {chromium} from '../../../tools/node_modules/playwright-core/index.mjs'
import {login,APP,API} from '../../../tools/lib/session.mjs'
import {writeFileSync} from 'node:fs'
if(API!=='http://localhost:3101'||APP!=='http://localhost:5191')throw Error('Test only')
const b=await chromium.launch({channel:'msedge'})
try{
const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:2})
await p.addInitScript(t=>{sessionStorage.setItem('mini-erp-token',t);localStorage.setItem('mini-erp.language','en')},await login())
await p.route('**/*',r=>['GET','OPTIONS'].includes(r.request().method())&&['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort())
await p.goto(APP+'/inventory?view=lots&warehouseId=1&productId=2',{waitUntil:'networkidle'})
await p.waitForTimeout(900)
async function save(name){await p.waitForTimeout(700);const path='source/footage/07-inventory/'+name
writeFileSync(path+'.aria.txt',await p.locator('body').ariaSnapshot())
await p.screenshot({path:path+'.png'})
}
await save('lots')
await p.getByRole('button',{name:'Source filters'}).click()
await save('filters')
await p.goto(APP+'/inventory',{waitUntil:'networkidle'})
await p.getByRole('textbox',{name:'Search'}).fill('C9300')
await p.keyboard.press('Enter')
await p.getByText('Current stock',{exact:true}).last().click()
await p.waitForTimeout(850)
await save('cisco')
}finally{await b.close()}
