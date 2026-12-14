import assert from 'node:assert/strict'
import {execute,server} from './app.mjs'
import {intent} from './intent.mjs'
import {router,local} from './router.mjs'
import {exe} from './runtime.mjs'
import {Readable} from 'node:stream'
import {EventEmitter} from 'node:events'
assert.equal(process.permission.has('child'),false)
const phrase='Me aparecen ventanas como de cmd cada vez que te pido algo, puedes mejorar esta app y quitar eso?'
assert.equal(intent({prompt:phrase}),'quiet')
assert.equal(intent({prompt:'¿Cómo uso cmd para listar archivos?'}),'')
assert.equal(intent({prompt:'Cambia el color de esta app a azul'}),'code')
assert.equal(intent({prompt:phrase,dir:'D:\\Proyecto'}),'')
assert.equal(intent({prompt:'Quiero quitar la ventana de CMD de esta aplicación'}),'quiet')
assert(exe('node'))
const res=await execute({prompt:phrase,profile:'auto',key:'not-a-key'},()=>{},new AbortController().signal,()=>assert.fail('El comando local no debe contactar con ningún modelo'))
assert.match(res.answer,/silencioso/)
let requests=0
const ask=router(async (u,opts)=>{
 assert.equal(u,local+'/api/chat')
 assert.equal(JSON.parse(opts.body).keep_alive,'10m')
 requests++
 return new Response('{"message":{"content":"Hola"},"done":true}\n',{headers:{'content-type':'application/x-ndjson'}})
})
for(let i=0;i<20;i++){
 const reply=await execute({profile:'auto',prompt:'hola',history:[]},()=>{},new AbortController().signal,ask)
 assert.equal(reply.answer,'Hola')
}
assert.equal(requests,20)
console.log('OK · petición original, detección de ajustes y 20 turnos simulados sin permiso para ejecutar procesos.')

