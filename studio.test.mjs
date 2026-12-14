import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {randomUUID} from 'node:crypto'
import {router,chain,big,small,free,local} from './router.mjs'
import {choose,archive,clean,improve,gitReader} from './control.mjs'
import {execute} from './app.mjs'
import {allowed,normalize,research} from './web.mjs'
const messages=[{role:'system',content:'ES'},{role:'user',content:'hola'}]
const ctrl=new AbortController()
const signal=ctrl.signal
const nd=(rows)=>new Response(rows.map(x=>JSON.stringify(x)).join('\n'),{headers:{'content-type':'application/x-ndjson'}})
test('modos, capacidades y prioridad según complejidad',()=>{
 assert.equal(choose({prompt:'hola',size:'S'}).ctx,8192)
 assert.equal(choose({prompt:'hola',repo:'a/b'}).ctx,16384)
 assert.deepEqual(chain('auto','key',choose({prompt:'hola'}).complex),[big,small,free])
 assert.deepEqual(chain('auto','key',choose({prompt:'Revisa mi arquitectura'}).complex),[free,big,small])
 for(const field of ['repo','dir','web','custom','restricted'])assert.equal(choose({[field]:true,prompt:'hola',profile:'auto',key:'fake'}).key,null)
})
test('streaming local, recuento y exclusión de pensamiento interno',async()=>{
 const events=[]
 const run=router(async (u,o)=>{
 assert.equal(u,local+'/api/chat');assert.equal(JSON.parse(o.body).options.num_ctx,16384)
 return nd([{message:{thinking:'oculto'}},{message:{content:'Ho'}},{message:{content:'la'},done:true,prompt_eval_count:21,eval_count:2,eval_duration:500000000}])})
 const r=await run({messages,mode:'local',notify:e=>events.push(e),ctx:16384})
 assert.equal(r.message.content,'Hola');assert.equal(events.at(-1).used,21);assert.equal(events.at(-1).rate,4);assert(!JSON.stringify(events).includes('oculto'))
 assert.deepEqual(events.filter(x=>x.delta).map(x=>x.delta),['Ho','la'])
})
test('interrupción después de emitir texto no duplica el turno',async()=>{
 let n=0
 await assert.rejects(router(async()=>{n++;return nd([{message:{content:'parte'}}])})({messages,mode:'local'}),/incompleta/)
 assert.equal(n,1)
})
test('cancelación y privacidad sin consultas',async()=>{
 let sent=false
 await assert.rejects(router(async()=>{sent=true})({messages,mode:'local',signal:AbortSignal.abort()}))
 assert.equal(sent,false)
 for(const opt of [{web:true},{repo:'a/b'}])await assert.rejects(execute({...opt,prompt:'hola',profile:'local'},()=>{},signal),/Solo local/)
})
test('historial tras reapertura, sin claves, archivo y confinamiento',()=>{
 const temp=fs.mkdtempSync('chat-test-')
 try{
 const s=archive(temp),id=randomUUID()
 s.save({id,items:[{content:'hola'}],key:'fake-secret',title:'Chat con á',size:'XL',restricted:true})
 assert.equal(archive(temp).read(id).restricted,true)
 assert(!JSON.stringify(s.read(id)).includes('fake-secret'))
 assert.equal(s.list()[0].title,'Chat con á');assert.throws(()=>s.read('../app'))
 s.remove(id);assert.equal(s.list().length,0)
 assert.equal(s.list(true)[0].title,'Chat con á');assert.throws(()=>s.restore('../app'))
 s.restore(id);assert.equal(s.list(true).length,0);assert.equal(s.read(id).items[0].content,'hola')
 }finally{fs.rmSync(temp,{recursive:true})}
})
test('personalización limitada, sin ejecutar código generado',async()=>{
 const out=await improve('botón',async o=>{assert.equal(o.format,'json');return {message:{content:'{"font":18,"exec":"bad","action":{"name":"Revisar","prompt":"Prueba"}}'}}})
 assert.equal(out.font,18);assert(!out.exec);assert.equal(out.action.name,'Revisar')
 assert.throws(()=>clean({font:50,color:'url(abc)',command:'rm'}))
})
test('Internet excluye direcciones locales, metadatos y protocolos ajenos',()=>{
 for(const ip of ['0.0.0.0','127.0.0.1','169.254.169.254','10.1.1.1','192.168.1.1','172.16.0.1','::1','100.64.0.1'])assert(!allowed(ip))
 assert(allowed('1.1.1.1'))
 for(const u of ['file:///C:/test','http://test.net','https://127.1/','https://user:pass@a.com/','https://localhost','https://a.org:4567/a'])assert.throws(()=>normalize(u))
})
test('web con fuentes, sin scripts y con caídas parciales',async()=>{
 const list=await research('https://example.org/',()=>{},signal,async()=>'<script>bad()</script><p>texto</p>')
 assert.equal(list[0].content,'texto')
 const rows=await research('dart',()=>{},signal,async url=>{if(!url.includes('github'))throw Error();return JSON.stringify({items:[{full_name:'x/y',html_url:'https://github.com/x/y',description:'Dart'}]})})
 assert.equal(rows[0].title,'x/y')
})
test('chat de proyecto local, herramienta, progreso y propuesta protegida',async()=>{
 const temp=fs.mkdtempSync('../aw-qa-')
 try{
 const dir=fs.realpathSync(temp)
 fs.writeFileSync(dir+'/demo.py','a=1')
 let i=0,events=[]
 const result=await execute({dir,profile:'auto',prompt:'Actualiza demo.py',key:'fake'},e=>events.push(e),signal,async o=>{
 assert.equal(o.key,null)
 if(i===1)assert.equal(o.messages.at(-1).content,'a=1')
 return {errors:[],model:big,message:{tool_calls:[{id:'one',function:{name:i++?'write':'read',arguments:{path:'demo.py',text:'a=2'}}}]}}
 })
 assert(events.some(e=>e.text.includes('Leyendo demo.py')))
 assert.equal(fs.readFileSync(dir+'/demo.py','utf8'),'a=1')
 result.proposal.apply()
 assert.equal(fs.readFileSync(dir+'/demo.py','utf8'),'a=2')
 }finally{fs.rmSync(temp,{recursive:true})}
})
test('GitHub público respeta cancelación',async()=>{
 const client=gitReader(false,()=>{},AbortSignal.abort())
 await assert.rejects(client.load('example-org'),/GitHub/)
})
