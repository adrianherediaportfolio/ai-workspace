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
vm.runInNewContext(fs.readFileSync('ui.js','utf8'),ctx)
setImmediate(async()=>{
 for(const [n,k] of [[0,'S'],[2047,'S'],[2048,'M'],[4096,'L'],[8192,'XL']])assert.equal(ctx.sessionUsage([{content:'a'.repeat(3*n)}]).level,k)
 const out=new View();ctx.markdown(out,'## Título\n**hola**\n- texto\n- dos\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n~~~'.replace('~~~',String.fromCharCode(96).repeat(3)+'\n<img>'))
 assert.equal(out.children.length,5);assert.equal(out.children[2].children.length,2);assert.equal(out.children[4].children[0].textContent,'<img>')
 assert(els.status.textContent.includes('activo'))
 assert.equal(els.usage.textContent,'S · 0 tokens')
 let sent
 els.send.click=()=>{sent=els.send.onclick()}
 els.prompt.value='hola'
 for(const extra of [{shiftKey:true},{isComposing:true}])els.prompt.onkeydown({key:'Enter',...extra})
 assert.equal(sends,0)
 els.prompt.onkeydown({key:'Enter',preventDefault(){}})
 await sent
 assert.equal(rows[0].items.at(-1).content,'texto')
 assert.equal(els.usage.textContent,'S · ≈ 4 tokens')
 els.new.onclick();await els.list.children.map(row=>row.children[0]).find(b=>b.textContent==='hola').onclick()
 assert.equal(els.title.textContent,'hola')
 els.url.value='a/b';await els.load.onclick();assert(els.summary.textContent.includes('abcd'))
 els.improve.onclick();assert.equal(els.source.value,'code');els.source.value='custom';els.prompt.value='cambia el color';await els.send.onclick();assert(els.preview.open)
 await els.apply.onclick();assert.equal(prefs.color,'#fedcba')
 const calls=[];let connected=false
 const original=ctx.fetch
 ctx.confirm=()=>true
 ctx.fetch=async(u,o)=>{
  const data=JSON.parse(o.body)
  if(u.startsWith('/providers')){
   if(u.endsWith('configure'))connected=!data.remove
   return Response.json([{id:'groq',name:'Groq',link:'https://console.groq.com/keys',models:['test'],configured:connected,calls:0,tokens:0,remaining:null,status:'test'}])
  }
  if(u==='/run')calls.push(data)
  return original(u,o)
 }
 els.new.onclick();await ctx.panel()
 const card=els.providerCards.children[0];card.children[4].children[0].checked=true
 card.children[5].children[0].value='dummy-token'
 await card.children[5].children[1].onclick()
 assert(connected);assert(!els.cloudOpt.hidden);assert(!els.cloud.checked)
 els.cloud.checked=true;els.cloud.onchange();els.prompt.value='Analiza un algoritmo';await els.send.onclick()
 assert.equal(calls.at(-1).share,'chat');assert(!JSON.stringify([calls,rows]).includes('dummy-token'))
 els.new.onclick();assert(!els.cloud.checked)
 els.profile.value='local';els.profile.onchange();assert(els.cloudOpt.hidden)
 console.log('UI simulation OK',sends)
})

