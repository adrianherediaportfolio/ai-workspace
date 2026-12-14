import test from 'node:test'
import assert from 'node:assert/strict'
import {router,big} from './router.mjs'
import {inspector} from './public.mjs'
import {execute} from './app.mjs'
import {chatHelp} from './intent.mjs'
test('Hola en Automejora saluda sin consultar al modelo ni leer el código',async()=>{
 for(const prompt of ['Hola','¡Hola! 👋','Buenos días','Hola, ¿qué tal?','Gracias']){
  const events=[]
  const r=await execute({prompt,selfCode:true,profile:'auto'},e=>events.push(e),new AbortController().signal,assert.fail)
  assert(r.conversation);assert(!r.patch)
  if(prompt==='Hola')assert.match(r.answer,/¡Hola!/)
  assert.equal(events.length,1)
  assert.equal(events[0].model,'AI Workspace')
 }
})
test('una consulta y una edición explícita en la misma automejora se tramitan por separado',async()=>{
 const signal=new AbortController().signal
 const d={chatId:'example',selfCode:true,profile:'auto',key:'fake',prompt:'¿Qué mejoras propones para el chat?'}
 const result=await execute(d,()=>{},signal,async o=>{
  assert.equal(o.mode,'local');assert.equal(o.key,null);assert(!o.format)
  assert.deepEqual(o.tools,[])
  return {message:{content:'Podrías ampliar el texto.'}}
 })
 assert(result.canDraft);assert(!result.patch)
 const history=[{role:'user',selfCode:true,conversation:true,content:d.prompt}]
 const ask=async o=>{
  assert(o.format);assert(!o.messages[1].content.includes(d.prompt))
  return {message:{content:JSON.stringify({summary:'Letra mayor',edits:[{file:'style.css',find:'--size:16px',insert:'--size:17px'}]})}}
 }
 for(const [prompt,forceDraft] of [['Hola, aumenta el texto a 17 px',false],['Texto a 17 px',true]]){
  const edit=await execute({...d,prompt,history,forceDraft},()=>{},signal,ask)
  assert.equal(edit.patch.blocks[0].insert,'--size:17px')
 }
})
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

