import test from 'node:test'
import assert from 'node:assert/strict'
import {parse,inspector} from './public.mjs'
const repo='example-org/demo-project',sha='a'.repeat(40)
test('perfil, repo y .git',()=>{
 assert.equal(parse('https://github.com/example-org/'),'example-org')
 assert.equal(parse('https://github.com/'+repo+'.git'),repo)
 assert.equal(parse(repo),repo)
})
test('entradas fuera de GitHub y rutas ambiguas',()=>{
 for(const bad of ['https://evil.com/user','https://github.com.evil.com/user','https://github.com/user/../x','https://github.com/user/%2e','user/..','http://localhost','https://github.com/u/r?token=abc'])assert.throws(()=>parse(bad))
})
test('perfil filtra repos privados',async()=>{
 const x=inspector(async u=>Response.json([{full_name:repo,private:false},{full_name:'x/y',private:true}]))
 assert.deepEqual((await x.load('example-org')).repos,[repo])
})
test('revisión por commit, solo lectura, sin claves, archivos seguros y caché',async()=>{
 const calls=[]
 const x=inspector(async(u,opt)=>{
 calls.push(u)
 assert.equal(opt.method,'GET');assert.equal(opt.redirect,'error');assert(!opt.headers.Authorization)
 if(u.endsWith('/commits/HEAD'))return Response.json({sha,commit:{tree:{sha}}})
 if(u.includes('/git/trees/'))return Response.json({tree:['src/index.ts','src/main.ts','node_modules/a.js','secret.py','.git/key.js','big.py','link.py'].map(path=>({path,type:'blob',mode:path==='link.py'?'120000':'100644',size:path==='big.py'?500000:100}))})
 assert(u.startsWith('https://raw.githubusercontent.com/'+repo+'/'+sha+'/src/'))
 return new Response('function sum(a,b){return a+b}')
 })
 const data=await x.load(repo)
 assert.deepEqual(data.files,['src/index.ts','src/main.ts'])
 const ask=async o=>{assert.equal(o.mode,'power');assert(!o.key);assert.deepEqual(o.tools,[]);assert.match(o.messages[1].content,/1 function sum/);return {model:'mock',message:{content:'ok'},errors:[]}}
 const args={...data,profile:'power',key:'fake',focus:'src/index.ts'}
 assert.deepEqual((await x.review(args,ask)).sources,['src/index.ts'])
 await x.review(args,ask);assert.equal(calls.length,3)
 await assert.rejects(x.review({...args,focus:'../foo'},ask))
 await assert.rejects(x.review({...args,sha:'b'},ask))
})
test('error de cuota o repositorio privado',async()=>{
 for(const status of [403,429,404])await assert.rejects(inspector(async()=>new Response('',{status})).load(repo),/GitHub|público/)
})
