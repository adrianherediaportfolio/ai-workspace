import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {router,chain,big,small,free,compact,local} from './router.mjs'
import {agent,server} from './app.mjs'
import {project} from './project.mjs'
import {cmd} from './runtime.mjs'
const messages=[{role:'system',content:'ES'},{role:'user',content:'hola'}]
const data={mode:'auto',key:'test',complex:true,messages}
const ok=()=>Response.json({message:{content:'bien'}})
test('perfiles cerrados',()=>{
 assert.deepEqual(chain('local',true),[big,small])
 assert.deepEqual(chain('power',true),[free,big,small])
 assert.deepEqual(chain('save',true,false),[small,big])
 assert.deepEqual(chain('auto',false),[big,small])
 assert.throws(()=>chain('paid',true))
})
test('solo local incluso con clave',async()=>{
 let urls=[]
 await router(async(u,o)=>{urls.push(u);assert(!o.headers.Authorization);return ok()})({...data,mode:'local'})
 assert.deepEqual(urls,[local+'/api/chat'])
 await assert.rejects(agent({profile:'auto',locked:true}),/Solo local/)
})
test('429 y recuperación con Retry-After',async()=>{
 let time=0,count=0
 const run=router(async(u,o)=>{
 if(u.startsWith(local))return ok()
 let b=JSON.parse(o.body);assert.equal(b.model,free);assert.equal(b.provider.max_price.prompt,0)
 if(++count===1)return new Response('',{status:429,headers:{'retry-after':'90'}})
 return Response.json({choices:[{message:{content:'ok'}}],model:'mock'})
 },()=>time)
 assert.equal((await run(data)).model,big)
 time=70000;await run(data);assert.equal(count,1)
 time=91000;assert.match((await run(data)).model,/mock/)
})
test('503 reintentos acotados',async()=>{
 let waits=[]
 let r=await router(async u=>u.startsWith(local)?ok():new Response('',{status:503}),Date.now,async n=>waits.push(n))(data)
 assert.equal(r.model,big);assert.deepEqual(waits,[400,800])
})
test('sin Internet, 9B ausente y relevo 4B',async()=>{
 let r=await router(async(u,o)=>{if(!u.startsWith(local))throw Error();return JSON.parse(o.body).model===big?new Response('',{status:404}):ok()})(data)
 assert.equal(r.model,small)
})
test('timeout y corte total sin bucle',async()=>{
 let n=0
 await assert.rejects(router(async()=>{n++;throw Error('timeout')})(data));assert.equal(n,3)
})
test('compactación conserva sistema y último turno',()=>{
 let m=compact([...messages,{role:'assistant',content:'x'.repeat(12000)},{role:'user',content:'otra'}])
 assert.equal(m.at(-1).content,'otra');assert.equal(m[0].content,'ES')
})
test('autenticación de API local',()=>{
 let code
 server.emit('request',{method:'POST',url:'/chat',headers:{host:'127.0.0.1:11452'}},{setHeader(){},writeHead(c){code=c;return this},end(){}})
 assert.equal(code,403)
})
const tmp=fs.mkdtempSync(path.join(process.cwd(),'ai-check-'))
const p=project(tmp)
test('protección de archivos',()=>{
 for(let file of ['../test.py','.git/config','.env','key.pem','C:\\temp\\a.py','file:alt.py'])assert.throws(()=>p.proposal({path:file,text:'x'}))
})
test('Git local, creación, fallo real, corrección, unittest y copia',()=>{
 let git=(...args)=>cmd('git',['-c','core.hooksPath=NUL',...args],{cwd:tmp})
 git('init','-q')
 let py=process.env.PYTHON_EXE||''
 const code='import unittest\n\ndef suma(a,b): return a-b\nclass Test(unittest.TestCase):\n def test_suma(self): self.assertEqual(suma(2,3),5)\n'
 const file='test_math.py'
 p.proposal({path:file,text:code}).apply()
 git('add',file);git('-c','user.name=Test','-c','user.email=test@example.invalid','-c','commit.gpgsign=false','commit','-qm','initial')
 git('switch','-qc','fix')
 function check(){return cmd(py,['-B','-m','unittest',file],{cwd:tmp,stdio:'pipe'})}
 if(fs.existsSync(py))assert.throws(check,e=>e.stderr.includes('AssertionError'))
 const patch=p.proposal({path:file,text:code.replace('a-b','a+b')})
 patch.apply();assert.throws(()=>patch.apply())
 assert(fs.readdirSync(tmp).some(f=>f.endsWith('.bak')))
 assert(p.run('status').includes(file))
 if(fs.existsSync(py))check()
 else console.log('PYTHON_EXE ausente. unittest omitido')
})
test('turnos y llamada a herramienta simulada con lectura real',async()=>{
 let n=0
 const ask=async({messages})=>{
 if(n++===0)return {message:{tool_calls:[{id:'a',function:{name:'read',arguments:{path:'test_math.py'}}}]},model:'mock',errors:[]}
 assert.match(messages.at(-1).content,/a\+b/);assert.equal(messages[1].content,'antes')
 return {message:{content:'OK'},model:'mock',errors:[]}
 }
 assert.equal((await agent({dir:tmp,profile:'local',prompt:'ahora',history:[{role:'user',content:'antes'}]},ask)).answer,'OK')
})
test('conflicto ante modificación concurrente',()=>{
 let q=p.proposal({path:'test_math.py',text:'cambio'})
 fs.appendFileSync(path.join(tmp,'test_math.py'),'\n')
 assert.throws(()=>q.apply())
})
test('HTML, script y sesión sin credencial',()=>{
 for(let url of ['/','/ui.js']){
 let page
 server.emit('request',{method:'GET',url,headers:{host:'127.0.0.1:11452'}},{setHeader(){},writeHead(c){assert.equal(c,200);return this},end(b){page=String(b)}})
 assert(page.includes('profile'))
 }
})
test('envío de resultados de herramienta a OpenRouter y Ollama',async()=>{
 const log=[]
 const run=router(async (u,o)=>{
 let payload=JSON.parse(o.body);log.push(payload)
 return u.startsWith(local)?ok():new Response('',{status:429})
 })
 await run({...data,messages:[...messages,{role:'assistant',content:'',tool_calls:[{id:'one',type:'function',function:{name:'list',arguments:{path:''}}}]},{role:'tool',tool_name:'list',tool_call_id:'one',content:'app.py'}]})
 assert.equal(typeof log[0].messages[2].tool_calls[0].function.arguments,'string')
 assert.equal(typeof log[1].messages[2].tool_calls[0].function.arguments,'object')
 assert.equal(log[0].messages[3].tool_call_id,'one')
 assert.equal(log[1].messages[3].tool_name,'list')
})
test('rechaza repetir una herramienta en el mismo turno',async()=>{
 let ask=async()=>({message:{tool_calls:[{id:'1',function:{name:'list',arguments:{}}}]},model:'mock',errors:[]})
 await assert.rejects(agent({dir:tmp,profile:'local',prompt:'lista'},ask),/repetida/)
})
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))

