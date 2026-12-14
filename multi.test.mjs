import test from 'node:test'
import assert from 'node:assert/strict'
import {jobs,gpuSlot} from './jobs.mjs'
import {router,big,free} from './router.mjs'
import {archive} from './control.mjs'
import {manager} from './changes.mjs'
import fs from 'node:fs'
import {randomUUID} from 'node:crypto'
import {setImmediate as tick} from 'node:timers/promises'
test('dos chats activos, detener uno y preservar el otro',()=>{
 const j=jobs(),a=j.begin('uno'),b=j.begin('dos')
 assert.equal(j.size,2)
 assert.throws(()=>j.begin('uno'));assert.throws(()=>j.begin('update',true))
 j.cancel('uno')
 assert(a.controller.signal.aborted);assert(!b.controller.signal.aborted)
 a.close();b.close();assert.equal(j.size,0)
})
test('cola FIFO de GPU, cancelar una espera sin interrumpir las demás',async()=>{
 const slot=gpuSlot(),queue=[]
 const a=await slot(null,()=>{})
 const ctrl=new AbortController()
 const b=slot(ctrl.signal,e=>queue.push(e)),c=slot(null,e=>queue.push(e))
 assert.equal(queue.length,2)
 ctrl.abort();await assert.rejects(b)
 a();(await c)()
})
test('otra conversación puede responder por Internet mientras la GPU sigue ocupada',async()=>{
 let release
 const hold=new Promise(r=>release=r)
 const mock=router(async (u,o)=>{
 const d=JSON.parse(o.body)
 if(d.model===free)return Response.json({choices:[{message:{content:'remoto'}}]})
 if(d.model===big&&d.messages.at(-1).content==='A')await hold
 return Response.json({message:{content:d.messages.at(-1).content}})
 })
 const args=text=>({mode:'local',messages:[{role:'system',content:'ES'},{role:'user',content:text}]})
 const a=mock(args('A'));await tick()
 const events=[]
 const b=mock({...args('B'),notify:e=>events.push(e)})
 const c=await mock({...args('C'),key:'test',mode:'auto',complex:true})
 assert.equal(c.message.content,'remoto');assert(events.some(e=>e.queued))
 release();assert.equal((await a).message.content,'A');assert.equal((await b).message.content,'B')
})
test('modo, contexto y modelo independientes al volver a abrir el chat',t=>{
 const dir=fs.mkdtempSync('chatmulti-');t.after(()=>fs.rmSync(dir,{recursive:true}))
 const a=archive(dir),id=randomUUID(),other=randomUUID()
 a.save({id,kind:'code',title:'Mejora',profile:'auto',size:'L',items:[{content:'copiar'}]})
 a.save({id:other,kind:'web',title:'Fuentes',profile:'4b',size:'M',items:[]})
 assert.equal(archive(dir).read(id).kind,'code')
 assert.equal(a.read(other).size,'M')
 assert.equal(a.list().find(x=>x.id===id).kind,'code')
})
test('propuestas por chat y rechazo de parches contra la versión anterior',t=>{
 const dir=fs.mkdtempSync('chatedit-');t.after(()=>fs.rmSync(dir,{recursive:true}))
 for(const f of ['ui.js','index.html','style.css'])fs.copyFileSync(f,dir+'/'+f)
 const m=manager(dir),edit={file:'style.css',find:'--size:16px',insert:'--size:17px'}
 const a=m.stage([edit],'',null,'A'),b=m.stage([{...edit,insert:'--size:18px'}],'',null,'B')
 assert.throws(()=>m.apply(a.id,'B'))
 m.apply(a.id,'A');m.confirm(a.id)
 assert.throws(()=>m.apply(b.id,'B'))
 m.rollback()
})
test('Automejora recibe únicamente el contexto de la petición que le corresponde',async()=>{
 const m=manager(process.cwd())
 let seen
 const result=await m.draft('Ahora en azul',async o=>{seen=o;return {message:{content:'{"summary":"sin cambios","edits":[]}'}}},()=>{},new AbortController().signal,'a','Añade botón Copiar')
 assert.match(seen.messages[1].content,/Añade botón Copiar/)
 assert.equal(seen.mode,'local');assert.equal(seen.key,null);assert(!result.patch)
})
