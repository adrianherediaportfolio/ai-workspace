import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {blob,publish,updateApp,localChanges} from './sync.mjs'
const versions={status:()=>({version:'base'})}
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'workspace-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 fs.mkdirSync(path.join(dir,'data'))
 fs.writeFileSync(path.join(dir,'app.mjs'),'old')
 fs.writeFileSync(path.join(dir,'data','installed.json'),JSON.stringify({'app.mjs':blob('old')}))
 const remote=async()=>({sha:'a'.repeat(40),files:new Map([['app.mjs',blob('new')],['data/chats.json','bad'],['../escape.js','bad']])})
 return {dir,remote,get:()=>fs.readFileSync(path.join(dir,'app.mjs'),'utf8')}
}
test('actualizar verifica huella, copia y excluye datos',async t=>{
 const {dir,remote,get}=fixture(t)
 await assert.rejects(updateApp(versions,()=>true,remote,dir,async()=>Buffer.from('bad')),/huella/)
 assert.equal(get(),'old')
 const result=await updateApp(versions,()=>true,remote,dir,async()=>Buffer.from('new'))
 assert(result.restart);assert.equal(get(),'new')
 assert.equal(fs.readdirSync(path.join(dir,'data')).length,1)
 assert.equal(fs.readFileSync(path.join(dir,fs.readdirSync(dir).find(n=>n.startsWith('backup-')),'app.mjs'),'utf8'),'old')
})
test('actualizar respeta cancelación y cambios locales',async t=>{
 const {dir,remote,get}=fixture(t)
 await updateApp(versions,()=>false,remote,dir,assert.fail)
 assert.equal(get(),'old')
 fs.writeFileSync(path.join(dir,'app.mjs'),'local')
 await assert.rejects(updateApp(versions,assert.fail,remote,dir),/local/)
})
test('PR en borrador con rama propia, sin merge ni escritura en main',async t=>{
 const {dir}=fixture(t)
 for(const name of ['ui.js','style.css','index.html'])fs.copyFileSync(name,path.join(dir,name))
 fs.appendFileSync(path.join(dir,'style.css'),'\nbody{color:white}')
 const changes=localChanges({status:()=>({version:'confirmed'}),file:f=>path.join(dir,f)})
 assert.deepEqual(changes.map(f=>f.name),['style.css'])
 const remote=async()=>({sha:'abc',base:'base',files:new Map([['style.css',changes[0].original]])})
 const calls=[]
 const send=async(url,data)=>{calls.push({url,data});return {sha:'hash',html_url:'url'}}
 await publish(changes,()=>false,remote,assert.fail)
 await publish(changes,()=>true,remote,send)
 assert.equal(calls.length,4)
 assert.match(calls[2].data.ref,/^refs\/heads\/automejora\//)
 assert.equal(calls[3].data.draft,true)
 assert.equal(calls[3].data.base,'main')
 assert.equal(calls[2].data.ref,'refs/heads/'+calls[3].data.head)
 assert.equal(calls[0].data.tree[0].path,'style.css')
 await assert.rejects(publish(changes,assert.fail,async()=>({files:new Map()}),assert.fail),/main/)
 fs.appendFileSync(path.join(dir,'style.css'),'/* github_'+'pat_example */')
 assert.throws(()=>localChanges({status:()=>({version:'confirmed'}),file:f=>path.join(dir,f)}),/privada/)
})

