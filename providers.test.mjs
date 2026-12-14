import test from 'node:test'
import assert from 'node:assert/strict'
import {providers,dispatch,scopeFor,installCoder} from './providers.mjs'
import {execute} from './app.mjs'
import {router,local,small,big,coder,probe,releases,inventory,chain} from './router.mjs'
import {parseKey,ultra,nemotron} from './nvidia.mjs'
test('NVIDIA rechaza credenciales en el panel y no abre conexiones sin configurar el archivo',async()=>{
 let requests=0
 const pool=providers(async()=>{requests++},Date.now,()=>parseKey('NVIDIA_API_KEY='))
 assert.throws(()=>pool.configure({id:'nvidia',secret:'invalid',freeOnly:true}),/archivo local/)
 assert.throws(()=>pool.configure({id:'nvidia',freeOnly:true}),/válida/)
 await assert.rejects(pool.test('nvidia'),/Conecta/)
 assert.equal(requests,0)
})
test('archivo de configuración sin evaluar comandos, duplicados ni marcadores',()=>{
 const fixture=String(42).repeat(16)
 const line="NVIDIA_API_KEY='"+fixture+"'"
 assert.equal(parseKey('# comentario\r\n'+line+'\r\n'),fixture)
 for(const invalid of ['',line+'\n'+line,'NVIDIA_API_KEY=<YOUR_API_KEY>','NVIDIA_API_KEY=$(invalid)','NVIDIA_API_KEY='+fixture+';echo'])assert.throws(()=>parseKey(invalid))
})
test('NVIDIA distingue configuración de conexión y cambia de modelo tras HTTP 410',async()=>{
 const calls=[],alternate='nvidia/nemotron-3-super-120b-a12b'
 const pool=poolWith(async(url,o)=>{
  if(o.method==='GET')return Response.json({data:[{id:'unknown'},{id:alternate},{id:nemotron}]})
  calls.push(JSON.parse(o.body).model)
  return calls.length===1?new Response('',{status:410}):ok()
 },['nvidia'])
 assert(!pool.list()[2].connected)
 const rows=await pool.test('nvidia')
 assert.deepEqual(calls,[nemotron,alternate])
 assert(rows[2].connected)
 assert.deepEqual(rows[2].models,[alternate])
 assert(!JSON.stringify(rows).includes(String(42).repeat(16)))
 await pool.remote(opts)
 assert.equal(calls.at(-1),alternate)
})
test('HTTP 410 sin otro modelo no acredita la conexión ni repite la consulta',async()=>{
 const pool=poolWith(async()=>new Response('',{status:410}),['nvidia'])
 const row=(await pool.test('nvidia'))[2]
 assert(!row.connected);assert.match(row.status,/410/)
 await pool.remote(opts)
 assert.equal(pool.list()[2].calls,1)
})
const ids=['openrouter','gemini','nvidia','groq']
const messages=[{role:'system',content:'ES'},{role:'user',content:'Analiza el código'}]
const signal=new AbortController().signal
const opts={mode:'auto',messages,signal}
const gem=(text='ok')=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text}]}}],usageMetadata:{promptTokenCount:7,candidatesTokenCount:3}})
const ok=(content='ok',model='test',extra={})=>Response.json({model,usage:{prompt_tokens:7,completion_tokens:3},choices:[{finish_reason:'stop',message:{content,...extra}}]},{headers:{'x-ratelimit-remaining-requests':'42'}})
function poolWith(send,selected=ids,now){
 const pool=providers(send,now,()=>String(42).repeat(16))
 for(const id of selected)pool.configure({id,secret:id==='nvidia'?undefined:'example-'+id,freeOnly:true})
 return pool
}
test('sin confirmación no hay alta y la lista nunca incluye la clave',async()=>{
 const p=providers(assert.fail)
 assert.throws(()=>p.configure({id:'groq',secret:'example-groq'}))
 assert.throws(()=>p.configure({id:'other',secret:'example-test',freeOnly:true}))
 p.configure({id:'groq',secret:'example-groq',freeOnly:true})
 assert(!JSON.stringify(p.list()).includes('example-groq'))
 p.configure({id:'groq',remove:true})
 assert.equal(await p.remote(opts),null)
})
test('cuatro proveedores en orden, clave separada, coste cero y cuota',async()=>{
 const calls=[],events=[]
 const p=poolWith(async(url,o)=>{
  calls.push([url,o.headers.Authorization||o.headers['x-goog-api-key'],JSON.parse(o.body),o.redirect])
  return calls.length===4?ok():new Response('',{status:429,headers:{'Retry-After':'60'}})
 })
 const r=await p.remote({...opts,notify:e=>events.push(e)})
 assert.deepEqual(calls.map(c=>new URL(c[0]).hostname),['openrouter.ai','generativelanguage.googleapis.com','integrate.api.nvidia.com','api.groq.com'])
 assert.deepEqual(calls.map(c=>c[1]),ids.map(id=>id==='gemini'?'example-gemini':id==='nvidia'?'Bearer '+String(42).repeat(16):'Bearer example-'+id))
 assert.deepEqual(calls.map(c=>c[2].model||new URL(c[0]).pathname.split('/').pop().split(':')[0]),['z-ai/glm-5.3:free','gemini-3.8-flash','nvidia/nemotron-3.5-super-vl-120b-a12b','openai/gpt-oss-120b'])
 assert(calls.every(c=>c[3]==='error'))
 assert.deepEqual(calls[0][2].provider.max_price,{prompt:0,completion:0,request:0})
 assert.match(r.model,/Groq/);assert.equal(p.list()[3].remaining,42);assert.equal(p.list()[3].tokens,10)
 assert(!JSON.stringify(events).includes('example-'))
})
test('si desaparece un modelo se elige únicamente otra ruta permitida',async()=>{
 const hits=[]
 const p=poolWith(async(u,o)=>{hits.push(JSON.parse(o.body).model);return hits.length===1?new Response('',{status:404}):ok('bien','engine:free')},['openrouter'])
 const r=await p.remote(opts)
 assert.deepEqual(hits,['z-ai/glm-5.3:free','openrouter/free'])
 assert.match(r.model,/engine:free/)
})
test('agotamiento, espera y recuperación sin bucle',async()=>{
 let time=100,n=0
 const p=poolWith(async()=>++n===1?new Response('',{status:429,headers:{'retry-after':'90'}}):ok(),['groq'],()=>time)
 const call=dispatch(p,{share:'chat',profile:'auto',prompt:'analiza'},()=>big,()=>{},signal,true)
 assert.equal(await call(opts),big);assert.equal(await call(opts),big);assert.equal(n,1)
 time+=90000;assert.match((await call(opts)).model,/Groq/);assert.equal(n,2)
})
test('sin autorización, fuente distinta, ahorro y perfiles locales nunca se envía al proveedor',async()=>{
 let calls=0
 const p=poolWith(async()=>{calls++;return ok()})
 for(const d of [{},{repo:'a/b',share:'chat'},{repo:'a/b',privateRepo:true,share:'github'},{dir:'test',share:'private'},{selfCode:true,share:'chat'},...['local','save','9b','4b','coder'].map(profile=>({profile,share:'chat'}))]){
  const run=dispatch(p,{profile:'auto',prompt:'tarea',...d},o=>o.key,()=>{},signal,true)
  assert.equal(await run(opts),null)
 }
 assert.equal(calls,0);assert.equal(scopeFor({profile:'power',privateRepo:true,repo:'a/b'}),'private')
})
test('Auto prioriza nube autorizada incluso en saludos y 9B en local',async()=>{
 const models=[]
 const ask=router(async(u,o)=>{models.push(JSON.parse(o.body).model);return Response.json({message:{content:'ok'}})})
 const p=poolWith(async()=>gem(),['gemini'])
 for(const prompt of ['Hola','x'.repeat(180)])await execute({profile:'auto',share:'chat',prompt},()=>{},signal,ask,p)
 assert.deepEqual(models,[]);assert.equal(p.list()[1].calls,2);await execute({profile:'auto',prompt:'Hola'},()=>{},signal,ask,p);assert.deepEqual(models,[big])
 const r=await execute({profile:'power',share:'chat',prompt:'hola'},()=>{},signal,ask,p)
 assert.match(r.trace.at(-1),/Google/)
})
test('el historial de otras fuentes y los mensajes locales no se envían',async()=>{
 let sent
 const p=poolWith(async(u,o)=>{sent=o.body;return gem()},['gemini'])
 const history=[{role:'user',content:'dato privado'},{role:'user',content:'otra fuente',sharedContext:'["private","a/b","",true]'},{role:'user',content:'contexto permitido',sharedContext:'["chat","","",false]'}]
 await execute({prompt:'Analiza este código',history,profile:'auto',share:'chat'},()=>{},signal,assert.fail,p)
 assert(!sent.includes('dato privado'));assert(!sent.includes('otra fuente'));assert(sent.includes('contexto permitido'))
})
test('automejora con nube exige JSON y conserva la revisión del cambio',async()=>{
 const calls=[]
 const p=poolWith(async(u,o)=>{
  calls.push(JSON.parse(o.body))
  if(calls.length<=2)return gem('JSON inválido')
  return ok(JSON.stringify({summary:'Fuente',edits:[{file:'style.css',find:'--size:16px',insert:'--size:17px'}]}))
 },['gemini','groq'])
 const r=await execute({profile:'auto',share:'code',selfCode:true,prompt:'Aumenta la letra a 17 px',chatId:'test-cloud'},()=>{},signal,assert.fail,p)
 assert.equal(calls.length,3);assert.equal(calls[0].generationConfig.responseMimeType,'application/json')
 assert.equal(r.patch.blocks[0].insert,'--size:17px')
})
test('una llamada de herramienta se entrega al agente una sola vez',async()=>{
 const p=poolWith(async()=>ok('','test',{tool_calls:[{id:'one',function:{name:'list',arguments:'{}'}}]}),['groq'])
 const result=await p.remote({...opts,tools:[{type:'function',function:{name:'list'}}]})
 assert.deepEqual(result.message.tool_calls[0].function.arguments,{})
})
test('si falla la autenticación, se evita repetir peticiones y se vuelve al equipo',async()=>{
 const p=poolWith(async()=>new Response('',{status:401}))
 const r=await dispatch(p,{profile:'power',share:'chat'},()=>big,()=>{},signal,true)(opts)
 assert.equal(r,big);assert(p.list().every(x=>x.calls===1&&x.wait>0))
})
test('cancelar no activa otro proveedor ni Ollama',async()=>{
 const c=new AbortController()
 const p=poolWith(async()=>{c.abort();return ok()})
 await assert.rejects(dispatch(p,{profile:'power',share:'chat'},assert.fail,()=>{},c.signal,true)(opts),{name:'AbortError'})
 assert.equal(p.list().reduce((n,x)=>n+x.calls,0),1)
})
test('prueba de conexión aislada y desconexión ante coste informado',async()=>{
 const p=poolWith(async()=>Response.json({usage:{cost:0.01}}))
 const list=await p.test('nvidia')
 assert(!list[2].configured);assert.equal(list[2].calls,1);assert.equal(list[0].calls,0)
})
test('descarga de Coder limitada al modelo previsto y al servidor local',async()=>{
 let seen
 const r=await installCoder(()=>{},signal,async(u,o)=>{seen=[u,JSON.parse(o.body).model];return new Response('{"status":"success"}\n')})
 assert.deepEqual(seen,[local+'/api/pull',coder]);assert(r.answer.includes('7B'))
 await assert.rejects(installCoder(()=>{},signal,async()=>new Response('{"status":"pulling"}')))
})


test('NVIDIA recuerda solo la preferencia y al desconectar la desactiva',()=>{
 const saved=[]
 const create=()=>providers(assert.fail,Date.now,()=>String(42).repeat(16),v=>saved.push(v))
 const a=create()
 a.configure({id:'nvidia',freeOnly:true,autoLoad:true})
 const b=create()
 b.restoreNvidia()
 const n=b.list().find(p=>p.id==='nvidia')
 assert(n.configured&&n.autoLoad&&!n.connected)
 b.configure({id:'nvidia',remove:true})
 assert.deepEqual(saved,[true,true,false])
})
test('Gemini nativo cambia a Lite ante un 503 sin espera',async()=>{
 const requests=[]
 const p=poolWith(async(url,o)=>{
  requests.push({url,headers:new Headers(o.headers),body:JSON.parse(o.body)})
  return requests.length===1?Response.json({},{status:503}):gem()
 },['gemini'])
 const result=await p.test('gemini')
 assert.equal(requests.length,2)
 const {url,headers,body}=requests[1]
 assert(url.endsWith('gemini-3.1-flash-lite:generateContent'))
 assert(!url.includes('example-gemini'))
 assert.equal(headers.get('x-goog-api-key'),'example-gemini')
 assert(!headers.has('Authorization'))
 assert(body.systemInstruction.parts.length&&body.generationConfig.maxOutputTokens>0)
 assert(result.find(x=>x.id==='gemini').connected)
})
test('Gemini conserva el motivo tras la pausa y oculta el texto privado',async()=>{
 let time=10000
 const p=poolWith(async()=>Response.json({error:{message:'privado',details:[{retryDelay:'32s'}]}},{status:429}),['gemini'],()=>time)
 const get=()=>p.list().find(x=>x.id==='gemini')
 await p.test('gemini')
 assert.equal(get().wait,32)
 time+=33000
 assert.equal(get().wait,0)
 assert.match(get().status,/429/)
 assert(!get().status.includes('privado'))
})
test('Google identifica un fallo DNS sin copiar el error',async()=>{
 const p=poolWith(async()=>{throw Error('privado',{cause:{code:'ENOTFOUND'}})},['gemini'])
 const g=(await p.test('gemini')).find(x=>x.id==='gemini')
 assert.match(g.status,/DNS/)
 assert.equal(g.wait,15)
})

test('Auto consulta NVIDIA antes que Google incluso para un saludo',async()=>{
 const p=poolWith(async()=>ok(),['nvidia','gemini'])
 const r=await dispatch(p,{profile:'auto',share:'chat',prompt:'Hola'},assert.fail,()=>{},signal,false)(opts)
 assert.match(r.model,/NVIDIA/)
 assert.equal(p.list()[1].calls,0)
})
test('Google rechazado pasa a NVIDIA y después a local sin enviar a terceros',async()=>{
 const calls=[]
 const p=poolWith(async url=>{calls.push(url);return new Response('',{status:401})})
 const result=await dispatch(p,{profile:'gemini',share:'chat'},o=>o.mode,()=>{},signal,false)(opts)
 assert.equal(result,'local')
 assert.equal(calls.length,2)
 assert.match(calls[0],/googleapis/)
 assert.match(calls[1],/nvidia/)
 assert.match(p.list()[2].status,/401/)
})
test('Permiso persistente de NVIDIA no concede acceso a Google',async()=>{
 const p=poolWith(async()=>new Response('',{status:503}))
 const r=await dispatch(p,{profile:'auto',nvidiaOnly:true,share:'code',selfCode:true},()=>big,()=>{},signal,true)(opts)
 assert.equal(r,big)
 assert.deepEqual(p.list().map(x=>x.calls),[0,0,1,0])
})
test('Catálogo y prueba de Qwen sin borrar modelos anteriores',async()=>{
 const models=await releases(async url=>new Response(url.includes('search')?'<a href="/library/qwen4">':url.includes('qwen4')?'<a href="/library/qwen4:9b">':'<a href="/library/qwen3.6:27b"><a href="/library/qwen3.6:99b">'))
 assert.deepEqual(models,['qwen4:9b','qwen3.6:27b'])
 inventory(models)
 try{
  assert.deepEqual(chain('local'),['qwen3.6:27b','qwen4:9b',big,small])
  assert.deepEqual(chain('qwen4:9b'),['qwen4:9b'])
  const r=await probe(models[0],async(url,o)=>url===local+'/api/chat'&&JSON.parse(o.body).model===models[0]?Response.json({message:{content:'OK'}}):new Response('',{status:500}))
  assert(r.ok)
  await assert.rejects(probe('other:1b',assert.fail))
 }finally{inventory([])}
})

test('Ultra explícito usa NVIDIA directamente sin enviar a Google ni Super',async()=>{
 const calls=[]
 const p=poolWith(async(url,o)=>{
  calls.push([url,JSON.parse(o.body)])
  return ok('listo',ultra)
 },['gemini','nvidia'])
 const r=await dispatch(p,{profile:'ultra',share:'chat'},assert.fail,()=>{},signal,false)(opts)
 assert.equal(r.model,'NVIDIA NIM · '+ultra)
 assert.equal(calls.length,1)
 assert.equal(calls[0][0],'https://integrate.api.nvidia.com/v1/chat/completions')
 assert.equal(calls[0][1].model,'nvidia/nemotron-3-ultra-550b-a55b')
 assert.equal(calls[0][1].chat_template_kwargs.enable_thinking,true)
})
test('Auto prioriza Ultra tras descubrirlo y permite relevo a Super',async()=>{
 const calls=[]
 const p=poolWith(async(url,o)=>{
  if(o.method==='GET')return Response.json({data:[{id:nemotron},{id:ultra}]})
  const m=JSON.parse(o.body).model
  calls.push(m)
  return calls.length===2?new Response('',{status:410}):ok('bien',m)
 },['nvidia'])
 assert((await p.test('nvidia'))[2].status.includes(ultra))
 const r=await dispatch(p,{profile:'auto',share:'chat'},assert.fail,()=>{},signal,false)(opts)
 assert.deepEqual(calls,[ultra,ultra,nemotron])
 assert(r.model.includes(nemotron))
})
test('Probar Ultra no da por válida una respuesta de Super ni cambia de modelo',async()=>{
 const p=poolWith(async()=>ok('OK',nemotron),['nvidia'])
 const row=(await p.test('nvidia',true))[2]
 assert.equal(row.calls,1)
 assert.equal(row.connected,false)
 assert.match(row.status,/otro modelo/)
})
test('Ultra respeta permisos de Automejora y vuelve al equipo si falla',async()=>{
 const p=poolWith(async()=>new Response('',{status:403}),['nvidia','gemini'])
 for(const share of ['chat','code']){
  const r=await dispatch(p,{profile:'ultra',share,selfCode:true},o=>o.mode,()=>{},signal,true)(opts)
  assert.equal(r,'local')
  assert.equal(p.list()[2].calls,share==='code'?1:0)
 }
 assert.equal(p.list()[1].calls,0)
})
