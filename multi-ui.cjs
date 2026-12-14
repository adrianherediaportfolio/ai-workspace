const vm=require('vm'),fs=require('fs'),assert=require('node:assert/strict')
const {webcrypto}=require('node:crypto')
class View{
 constructor(){this.value='';this.style={setProperty(){}};this.children=[];this.textContent=''}
 replaceChildren(...a){this.children=a}
 append(...a){this.children.push(...a);for(const n of a)n.parentNode=this}
 focus(){}
 showModal(){this.open=true}
 close(){this.open=false}
 remove(){this.parentNode.children=this.parentNode.children.filter(c=>c!==this)}
}
const els={}
for(const [,id] of fs.readFileSync('index.html','utf8').matchAll(/id="(\w+)"/g))els[id]=new View()
let rows=[],prefs={},sends=0
const ctx={sessionStorage:new Map(),location:{hash:'#test',pathname:'/'},window:{history:{replaceState(){}},addEventListener(){}},document:{getElementById(id){assert(els[id],id);return els[id]},documentElement:new View(),createElement:()=>new View(),createTextNode:()=>new View(),createDocumentFragment:()=>new View(),querySelectorAll:()=>[]},setInterval(){},innerWidth:1000,crypto:webcrypto,TextDecoderStream,Option:View,performance,requestAnimationFrame:cb=>cb(),fetch:async (u,o)=>{
 const d=JSON.parse(o.body)
 if(u==='/list')return Response.json({list:rows,prefs})
 if(u==='/save'){rows=[d];return Response.json({})}
 if(u==='/info')return Response.json({models:['9B'],running:true})
 if(u==='/open')return Response.json(rows[0])
 if(u==='/prefs'){prefs=d.change;return Response.json(prefs)}
 if(u==='/run'){
 sends++
 const result=d.action==='load'?{repo:'a/b',sha:'abcd1234',files:['app.ts']}:d.custom?{answer:'Propuesta',change:{color:'#fedcba'}}:{answer:'texto'}
 return new Response([{text:'Leyendo',model:'9B'},{delta:'te'},{delta:'xto'},{text:'Recibido',used:31,output:2},{result}].map(x=>JSON.stringify(x)+'\n').join(''),{headers:{'content-type':'application/x-ndjson'}})
 }
 throw Error(u)
}}
ctx.sessionStorage.setItem=()=>{};ctx.sessionStorage.getItem=()=>null
const rows2=new Map(),pending2=new Map(),sent=[]
ctx.fetch=async (url,opt)=>{
 const d=JSON.parse(opt.body)
 if(url==='/list')return Response.json({list:[...rows2.values()],prefs:{}})
 if(url==='/info')return Response.json({models:['9B'],running:true})
 if(url==='/save'){rows2.set(d.id,d);return Response.json({})}
 if(url==='/open')return Response.json(rows2.get(d.id))
 if(url==='/cancel'){
 pending2.get(d.chatId)({error:'Tarea cancelada'});return Response.json({})
 }
 if(url==='/run'){
 sent.push(d)
 return new Response(new ReadableStream({start(controller){
 const write=x=>controller.enqueue(new TextEncoder().encode(JSON.stringify(x)+'\n'))
 write({text:'Leyendo '+d.prompt});write({delta:'parcial '+d.prompt})
 pending2.set(d.chatId,x=>{write(x);controller.close()})
 }}),{headers:{'content-type':'application/x-ndjson'}})
 }
 throw Error(url)
}
vm.runInNewContext(fs.readFileSync('ui.js','utf8'),ctx)
const turn=()=>new Promise(r=>setImmediate(r))
const select=title=>els.list.children.map(row=>row.children[0]).find(n=>n.textContent===title).onclick()
setImmediate(async()=>{
 for(const cmd of ['Usa Nemotron Ultra','¿Puedes cambiar a NVIDIA Nemotron 3 Ultra?','/modelo ultra','Nemotron Ultra 3']){
  ctx.command=cmd
  assert.equal(vm.runInNewContext('modelCommand(command)',ctx),'ultra')
 }
 assert.equal(vm.runInNewContext("modelCommand('¿Qué es Nemotron Ultra?')",ctx),'')
 vm.runInNewContext("isDesktop=true;trustedNvidia=true;activeProviders([{id:'nvidia',name:'NVIDIA NIM',configured:true,connected:true,status:'Conectado'}])",ctx)
 els.prompt.value='Usa Nemotron Ultra'
 await els.send.onclick()
 assert.equal(els.profile.value,'ultra')
 assert.equal(els.cloud.checked,true)
 assert.equal(sent.length,0)
 vm.runInNewContext('isDesktop=false;trustedNvidia=false;activeProviders([])',ctx)
 els.profile.value='auto';els.profile.onchange()
 els.prompt.value='Hola A'
 const a=els.send.onclick()
 await turn()
 els.newCode.onclick();assert.equal(els.source.value,'code')
 els.prompt.value='Copiar B';const b=els.send.onclick()
 await turn()
 assert.equal(sent.length,2)
 assert(sent[1].selfCode);assert(!sent[0].selfCode);assert.notEqual(sent[0].chatId,sent[1].chatId)
 assert(els.count.textContent.includes('2 EN CURSO'))
 await select('Hola A');assert.equal(els.source.value,'chat')
 assert.equal(els.stage.textContent,'Leyendo Hola A')
 pending2.get(sent[1].chatId)({result:{answer:'Cambios B',patch:{id:'b',tests:[],blocks:[]}}})
 await b;assert.equal(els.title.textContent,'Hola A');assert(!els.preview.open)
 assert(!els.activity.hidden)
 await select('Copiar B')
 assert(!els.pendingRow.hidden);assert.equal(els.source.value,'code')
 els.reviewPending.onclick();assert(els.preview.open)
 await els.apply.onclick();assert(!els.pendingRow.hidden)
 els.prompt.value='borrador'
 await select('Hola A')
 await els.stop.onclick();await a
 assert(rows2.get(sent[0].chatId).items.at(-1).failed)
 assert.equal(els.prompt.value,'')
 await els.rename.onclick();assert(els.chatOptions.open);els.chatName.value='Pruebas A'
 await els.nameForm.onsubmit({preventDefault(){}});assert.equal(els.title.textContent,'Pruebas A');assert.equal(rows2.get(sent[0].chatId).title,'Pruebas A')
 assert.equal(rows2.get(sent[1].chatId).items.at(-1).content,'Cambios B')
 await select('Copiar B')
 assert.equal(els.prompt.value,'borrador')
 assert.equal(els.source.value,'code')
 assert.equal(els.activity.hidden,true)
 assert.equal(els.send.disabled,false)
 await select('Pruebas A');assert.equal(els.prompt.value,'')
 const retry=els.thread.children.at(-1).children.find(x=>x.textContent==='Volver a editar');assert(retry);retry.onclick();assert.equal(els.prompt.value,'Hola A')
 els.prompt.value='Error de automejora';const failed=els.send.onclick();await turn();await select('Copiar B');pending2.get(sent.at(-1).chatId)({error:'Edición inválida'});await failed;assert.equal(els.prompt.value,'borrador');await select('Pruebas A');assert.equal(els.prompt.value,'')
 console.log('Interfaz OK · dos chats solapados, cambio de chat, borrador, cancelación y revisión de propuesta en segundo plano')
})
