import test from 'node:test'
import assert from 'node:assert/strict'
import {router,big} from './router.mjs'
import {inspector} from './public.mjs'
import {execute} from './app.mjs'
import {chatHelp} from './intent.mjs'
test('la pregunta sobre cerrar y renombrar muestra acciones sin generar un parche',async()=>{
 for(const selfCode of [true,false]){
  const result=await execute({prompt:'No se pueden cerrar ni renombrar los chats?',profile:'auto',selfCode},()=>{},new AbortController().signal,assert.fail)
  assert.equal(result.chatActions,true)
  assert.match(result.answer,/Archivados/)
  assert(!result.patch)
 }
 assert.equal(chatHelp('Añade un botón para cerrar los chats con un doble clic'),undefined)
 assert.equal(chatHelp('¿Cómo puedo implementar un botón para renombrar chats?'),undefined)
})
const messages=[{role:'system',content:'ES'},{role:'user',content:'Analiza a fondo'}]
function reply(content,done_reason='length'){
 return new Response(JSON.stringify({done:true,message:{content},eval_count:1600,done_reason})+'\n',{headers:{'content-type':'application/x-ndjson'}})
}
test('conserva los primeros 1600 tokens y continúa en el mismo modelo sin bloquear la GPU',async()=>{
 const requests=[]
 const run=router(async(u,o)=>{requests.push(JSON.parse(o.body));return requests.length===1?reply('Inicio'):reply(' y final','stop')})
 const result=await run({messages,mode:'auto'})
 assert.equal(result.message.content,'Inicio y final')
 assert.equal(requests.length,2)
 assert.equal(requests[1].model,big)
 assert.match(requests[1].messages.at(-1).content,/Inicio/)
})
test('el límite de continuaciones conserva el texto',async()=>{
 let n=0
 const result=await router(async()=>reply(String(++n)))({messages,mode:'local'})
 assert.equal(n,3);assert.match(result.message.content,/123.*\n\n.*parcial/)
})
test('una continuación fallida no borra el primer fragmento',async()=>{
 let n=0
 const result=await router(async()=>++n===1?reply('Texto útil'):Response.error())({messages,mode:'local'})
 assert.match(result.message.content,/Texto útil/);assert.equal(n,2)
})
test('una herramienta incompleta no llega al agente',async()=>{
 const run=router(async()=>Response.json({done_reason:'length',message:{tool_calls:[{function:{name:'write',arguments:{}}}]}}))
 await assert.rejects(run({messages,mode:'9b',tools:[{}]}))
})
test('distingue leer el índice de ejecutar un servicio y estudia 18 fragmentos en cinco grupos',async()=>{
 const sha='b'.repeat(40)
 const reader=inspector(async u=>u.endsWith('HEAD')?Response.json({sha,commit:{tree:{sha}}}):u.includes('/git/trees/')?Response.json({tree:Array.from({length:18},(_,i)=>({type:'blob',mode:'100644',size:10,path:'src/a'+i+'.ts'}))}):new Response('const x=1'))
 const data=await reader.load('example-org/agent-memory-hub')
 const access=await reader.review({...data,prompt:'¿puedes acceder a memory hub?'},assert.fail)
 assert.match(access.answer,/índice/);assert.match(access.answer,/No he comprobado/)
 let count=0
 const result=await reader.review({...data,ctx:16384,prompt:'Analiza a fondo'},async opts=>{
  assert.equal(opts.mode,'local');count++
  return {model:big,errors:[],message:{content:'grupo '+count}}
 })
 assert.equal(count,5);assert.equal(new Set(result.sources).size,18);assert.match(result.answer,/grupo 5/)
})

