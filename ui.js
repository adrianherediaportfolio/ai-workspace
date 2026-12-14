'use strict'
const $=id=>document.getElementById(id)
const token=location.hash.slice(1)||sessionStorage.getItem('aw')
if(token){sessionStorage.setItem('aw',token);window.history.replaceState(null,'','/')}
let chats=[],prefs={},chat,pending,stats={}
function node(tag,text,cls){const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n}
function notice(e){$('notice').textContent=e?.message||String(e||'')}
window.addEventListener('unhandledrejection',e=>notice(e.reason))
async function api(url,data={},stream=false){
 const r=await fetch('/'+url,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(data)})
 if(!r.ok)throw Error('Sesión no válida. Vuelve a abrir la aplicación.')
 if(!stream||!r.headers.get('content-type')?.includes('ndjson')){
 const d=await r.json();if(d.error)throw Error(d.error);return d
 }
 let buf='',out
 for await(const part of r.body.pipeThrough(new TextDecoderStream())){
 const lines=(buf+part).split('\n');buf=lines.pop()
 for(const s of lines.filter(Boolean)){
 const row=JSON.parse(s)
 if(row.error)throw Error(row.error)
 if(row.result)out=row.result
 else eventRow(row,stream)
 }
 }
 if(!out)throw Error('Se interrumpió la respuesta.')
 return out
}
function end(){ $('scroll').scrollTop=$('scroll').scrollHeight }
function sessionUsage(items){
 const total=items.reduce((sum,m)=>sum+(m.failed?0:Math.ceil((m.content||'').length/3)),0)
 return {total,level:total<2048?'S':total<4096?'M':total<8192?'L':'XL'}
}
function meter(){
 const {total,level}=sessionUsage(chat?.items||[])
 $('bar').max=8192;$('bar').value=Math.min(total,8192)
 $('usage').textContent=level+' · '+(total?'≈ ':'')+total.toLocaleString('es-ES')+' tokens'+(level==='XL'?' · Conviene abrir otro chat':'')
 $('usage').title='Estimación del texto de la sesión. S < 2048 · M < 4096 · L < 8192 · XL desde 8192.'+(stats.used!=null?' Última consulta al modelo: '+stats.used+' de entrada y '+stats.output+' de salida.':'')
 $('model').textContent=(chat?.kind==='code'?'Automejora · ':'')+(stats.model||'Sin consultas')+(stats.rate?' · '+stats.rate+' tok/s':'')
}
function inline(el,text){
 const re=/(\x60[^\x60]+\x60|\*\*[^*]+\*\*|\[[^\]]+\]\(https:\/\/[^\s)]+\))/g
 for(const part of text.split(re)){
  if(!part)continue
  if(part.startsWith('**')&&part.endsWith('**'))el.append(node('strong',part.slice(2,-2)))
  else if(part.startsWith('\x60')&&part.endsWith('\x60'))el.append(node('code',part.slice(1,-1)))
  else if(/^\[[^\]]+\]\(https:\/\/[^\s)]+\)$/.test(part)){
   const i=part.indexOf(']('),a=node('a',part.slice(1,i))
   a.href=part.slice(i+2,-1);a.rel='noopener noreferrer';a.target='_blank';el.append(a)
  }else el.append(document.createTextNode(part))
 }
}
function markdown(el,raw){
 el.replaceChildren()
 const lines=raw.replace(/\r/g,'').split('\n')
 let list,kind,para
 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim()
  const bullet=line.match(/^([-*+]|\d+[.)])\s+(.+)/)
  if(bullet){
   const type=/^\d/.test(bullet[1])?'ol':'ul'
   if(!list||type!==kind){kind=type;list=node(type);el.append(list)}
   const li=node('li');inline(li,bullet[2]);list.append(li);para=null;continue
  }
  list=null
  if(!line){para=null;continue}
  if(line.startsWith('\x60\x60\x60')){
   const pre=node('pre'),code=[]
   while(++i<lines.length&&!lines[i].trim().startsWith('\x60\x60\x60'))code.push(lines[i])
   pre.append(node('code',code.join('\n')));el.append(pre);para=null;continue
  }
  if(line.includes('|')&&/^\s*\|?\s*:?-{3,}:?\s*\|[\s:|-]+$/.test(lines[i+1]||'')){
   const box=node('div','','tableWrap'),table=node('table')
   function row(s,tag){
    const tr=node('tr')
    for(const cell of s.trim().replace(/^\||\|$/g,'').split('|')){
     const td=node(tag);inline(td,cell.trim());tr.append(td)
    }
    table.append(tr)
   }
   row(line,'th');i++
   while(lines[i+1]?.includes('|'))row(lines[++i],'td')
   box.append(table);el.append(box);para=null;continue
  }
  const heading=line.match(/^#{1,6}\s+(.+)/)
  if(heading){const h=node('h3');inline(h,heading[1]);el.append(h);para=null;continue}
  if(!para){para=node('p');el.append(para)}else para.append(node('br'))
  inline(para,line)
 }
}


const sessions=new Map(),jobs=new Map(),notes=new Map(),unread=new Set(),proposals=new Map(),drafts=new Map()
let switching=0
function remember(){
 if(!chat)return
 const c=chat
 c.profile=$('profile').value;c.kind=$('source').value
 if(c.kind==='folder')c.dir=$('folder').value
 if(c.kind==='github'){c.privateRepo=$('private').checked;c.focus=$('focus').value}
 drafts.set(c.id,{...drafts.get(c.id),prompt:$('prompt').value,url:$('url').value,web:$('web').value,folder:$('folder').value,summary:$('summary').textContent})
 sessions.set(c.id,c)
}
function updateBar(){
 const j=jobs.get(chat.id)
 $('activity').hidden=!j
 $('pendingRow').hidden=!proposals.has(chat.id)
 for(const id of ['source','profile','cloud','folder','private','web','url','load','repos','focus','send','improve','archive','rename','prompt'])$(id).disabled=!!j
 $('getCoder').disabled=$('exit').disabled=$('update').disabled=$('upgrade').disabled=$('backVersion').disabled=$('restart').disabled=jobs.size>0
 if(!j)return
 $('stage').textContent=j.stage
 $('elapsed').textContent=Math.floor((performance.now()-j.start)/1000)+' s'
 $('events').textContent=j.events.slice(-7).join('\n')
 $('events').scrollTop=$('events').scrollHeight
 $('stop').hidden=j.type==='update'
}
function eventRow(row,j){
 if(!j)return
 if(row.text){
 const seconds=((performance.now()-j.start)/1000).toFixed(1)
 if(row.model)j.stats={model:row.model,estimate:j.stats.estimate,ctx:j.stats.ctx}
 Object.assign(j.stats,row)
 j.events.push(seconds+' s   '+row.text)
 j.stage=row.text
 if(j.id===chat.id){stats=j.stats;updateBar();meter()}
 renderList()
 }
 if(row.delta){
 j.text+=row.delta
 if(j.id===chat.id&&j.live){j.live.append(document.createTextNode(row.delta));if(!j.scheduled){j.scheduled=true;requestAnimationFrame(()=>{j.scheduled=false;if(j.id===chat.id)end()})}}
 }
}
function begin(c,type){
 const j={id:c.id,type,stage:'Enviando petición',text:'',events:[],stats:{},start:performance.now()}
 jobs.set(c.id,j);notes.delete(c.id);unread.delete(c.id)
 if(type==='turn'&&!proposals.get(c.id)?.patch)proposals.delete(c.id)
 if(c===chat){notice('');stats=j.stats;updateBar();meter()}
 renderList()
 return j
}
function finish(c,j,msg){
 if(jobs.get(c.id)!==j)return
 jobs.delete(c.id)
 if(msg)notes.set(c.id,msg)
 if(chat===c){meter();updateBar();notice(msg||'')}
 else{unread.add(c.id);updateBar()}
 renderList()
}
setInterval(()=>{if(chat&&jobs.has(chat.id))$('elapsed').textContent=Math.floor((performance.now()-jobs.get(chat.id).start)/1000)+' s'},500)
$('stop').onclick=()=>api('cancel',{chatId:chat.id})
window.addEventListener('beforeunload',e=>{if(jobs.size){e.preventDefault();e.returnValue=''}})
function renderList(){
 $('list').replaceChildren()
 $('count').textContent='CONVERSACIONES'+(jobs.size?' · '+jobs.size+' EN CURSO':'')
 const rows=new Map(chats.map(x=>[x.id,x]))
 for(const c of sessions.values())if(c.items.length||jobs.has(c.id)||c.id===chat.id||drafts.get(c.id)?.prompt||c.kind==='code')rows.set(c.id,c)
 const sorted=[...rows.values()].filter(x=>x.title.toLowerCase().includes($('filter').value.toLowerCase())).sort((a,b)=>(b.time||0)-(a.time||0))
 for(const row of sorted){
 const j=jobs.get(row.id)
 const state=j?(j.stats.queued?'En cola':'Trabajando'):proposals.has(row.id)?'Revisar cambio':unread.has(row.id)?'Respuesta lista':''
 const b=node('button',row.title,(row.id===chat.id?'active ':'')+(j?'working':state?'unread':''))
 b.title=row.title+(j?' · '+j.stage:'')
 const subtitle=[row.kind==='code'?'✧ Automejora':'',state].filter(Boolean).join(' · ')
 if(subtitle)b.append(node('small',subtitle))
 b.onclick=async()=>{
 if(row.id===chat.id)return
 const seq=++switching
 const c=sessions.get(row.id)||await api('open',{id:row.id})
 if(seq===switching){remember();render(c)}
 }
 const line=node('div','','chatRow'),options=node('button','⋯','chatActions')
 options.title='Renombrar o cerrar · '+row.title;options.disabled=!!j
 options.onclick=()=>editChat(row.id)
 line.append(b,options);$('list').append(line)
 }
}
function render(c){
 chat=c||{id:crypto.randomUUID(),title:'Nuevo chat',items:[],profile:prefs.profile||'auto',kind:'chat',time:Date.now()}
 sessions.set(chat.id,chat);unread.delete(chat.id)
 const draft=drafts.get(chat.id)||{},j=jobs.get(chat.id)
 $('profile').value=chat.profile;$('title').textContent=chat.title
 $('thread').replaceChildren();$('prompt').value=draft.prompt||'';$('folder').value=draft.folder??chat.dir??'';$('private').checked=!!chat.privateRepo
 $('url').value=draft.url||(chat.repo?'https://github.com/'+chat.repo:'')
 $('focus').hidden=$('repos').hidden=true;$('summary').textContent=draft.summary||chat.repo||'';$('web').value=draft.web||''
 $('focus').replaceChildren(new Option('Selección automática',''))
 if(draft.repos){$('repos').replaceChildren(new Option('Elige un repositorio',''),...draft.repos.map(r=>new Option(r,r)));$('repos').hidden=false}
 const files=draft.files||(chat.focus?[chat.focus]:[])
 if(files.length){const frag=document.createDocumentFragment();for(const p of files)frag.append(new Option(p,p));$('focus').append(frag);$('focus').value=chat.focus||'';$('focus').hidden=false}
 stats=j?.stats||chat.items.at(-1)?.stats||{}
 if(!chat.items.length)hero()
 else for(const item of chat.items)showItem(item)
 if(j?.type==='turn'&&!j.saving){j.live=showItem({role:'assistant'});j.live.textContent=j.text}
 source(chat.kind||(chat.repo?'github':chat.dir?'folder':'chat'));notice(notes.get(chat.id)||'');meter();renderList();end();updateBar()
 if(innerWidth<650)$('rail').hidden=true
}
function fresh(code=false){
 ++switching;remember();render()
 if(code){chat.title='Nueva automejora';$('title').textContent=chat.title;source('code');$('thread').replaceChildren();hero();renderList()}
 $('prompt').focus()
}
async function save(c=chat){
 if(c===chat)remember()
 c.time=Date.now()
 await api('save',c)
 chats=(await api('list')).list;renderList()
}


function showItem(item){
 const a=node('article','',item.role)
 if(item.role==='assistant')a.append(node('strong',item.stats?.model?.replace(/^qwen3\.5:(\d+)b-.+$/,'Qwen 3.5 · $1B')||'AI Workspace'))
 const content=node('div',item.content,'content');a.append(content)
 if(item.role==='assistant'&&item.content)markdown(content,item.content)
 for(const x of item.links||[]){
 if(!/^https:\/\//i.test(x.url))continue
 const link=node('a','↗ '+x.title);link.href=x.url;link.target='_blank';link.rel='noopener noreferrer';a.append(link)
 }
 if(item.canDraft){
  const draft=node('button','Preparar cambio a partir de mi mensaje')
  draft.onclick=()=>{const prev=chat.items[chat.items.indexOf(item)-1];if(!prev||prev.role!=='user'||jobs.has(chat.id))return;if($('prompt').value.trim())return notice('Guarda primero el borrador actual.');source('code');$('prompt').value='/automejora '+prev.content;$('prompt').focus()}
  a.append(draft)
 }
 if(item.chatActions){const action=node('button','Renombrar o cerrar este chat');action.onclick=()=>editChat(chat.id);a.append(action)}
 if(item.failed&&item.role==='assistant'){
  const retry=node('button','Volver a editar')
  retry.onclick=()=>{const prev=chat.items[chat.items.indexOf(item)-1];if(!prev||prev.role!=='user')return;if($('prompt').value.trim())return notice('Guarda primero el borrador actual.');$('prompt').value=prev.content;remember();$('prompt').focus()}
  a.append(retry)
 }
 if(item.events?.length){
 const box=node('details');box.append(node('summary','Actividad · '+item.events.length+' eventos'),node('pre',item.events.join('\n')));a.append(box)
 }
 $('thread').append(a);return content
}
function source(value){
 $('source').value=value;chat.kind=value
 $('composer').className=value==='code'?'code':''
 $('prompt').placeholder=value==='code'?'Describe el cambio que quieres en AI Workspace…':'¿En qué trabajamos hoy?'
 $('improve').textContent=value==='code'?'✧ Automejora activa':'✧ Automejora'
 for(const id of ['github','folder','web'])$(id).hidden=value!==id
 $('hint').textContent=({chat:'',folder:'Los cambios requieren aprobación. Comparte solo carpetas de confianza.',web:'Busca en Wikipedia, GitHub y Stack Overflow o lee enlaces públicos. Escribe arriba solo la consulta que quieras enviar.',github:'Se consultan rutas y fragmentos del repositorio.',code:'Agente de interfaz · HTML, estilos y JavaScript. Usa /automejora para proponer cambios. Los permisos se gestionan en Ajustes.',custom:'Pide un botón con un prompt reutilizable, color, tamaño de letra, modelo predeterminado o instrucciones.'})[value]
 privacy()
}
function hero(){
 const el=node('div','','hero');el.append(node('span','◈','brand'),node('h1',chat.kind==='code'?'¿Qué quieres cambiar en AI Workspace?':'¿En qué trabajamos hoy?'))
 const g=node('div','','grid')
 const cards=chat.kind==='code'?[['Copiar respuesta','Añadir un botón','code','Añade a cada respuesta un botón Copiar que copie solo su texto.'],['Texto más cómodo','Ajustar el espaciado','code','Aumenta el interlineado de las respuestas a 1.7.']]:[['Revisar GitHub','Perfil o repositorio','github','Propón tres mejoras concretas con archivo, línea y prueba.'],['Investigar','Buscar o leer una URL','web','Resume las fuentes y señala qué queda por verificar.'],['Abrir proyecto','Trabajar con una carpeta','folder','Lee AGENTS.md y explica cómo ejecutar las pruebas.'],...(prefs.actions||[]).map(x=>[x.name,'Acción personal','chat',x.prompt])]
 for(const [name,desc,mode,prompt] of cards){
 const btn=node('button',name);btn.append(node('small',desc));btn.onclick=()=>{source(mode);$('prompt').value=prompt;$(mode==='github'?'url':['chat','code'].includes(mode)?'prompt':mode).focus()};g.append(btn)
 }
 el.append(g);$('thread').append(el)
}

function style(){
 document.documentElement.style.setProperty('--a',prefs.color||'#9be5c8')
 document.documentElement.style.setProperty('--size',(prefs.font||16)+'px')
}
$('new').onclick=()=>fresh()
$('newCode').onclick=()=>fresh(true)
$('toggle').onclick=()=>$('rail').hidden=!$('rail').hidden
$('filter').oninput=renderList
$('source').onchange=()=>{source($('source').value);if(!chat.items.length){$('thread').replaceChildren();hero()}renderList()}
$('profile').onchange=()=>source($('source').value)
let editingChat
async function editChat(id){
 if(jobs.has(id))return
 const target=sessions.get(id)||await api('open',{id})
 if(jobs.has(id)||$('chatOptions').open)return
 editingChat=target
 $('chatName').value=target.title
 $('chatError').textContent=''
 $('chatOptions').showModal()
 $('chatName').focus();$('chatName').select?.()
}
async function archiveChat(c){
 if(jobs.has(c.id))return
 const draft=chat===c?$('prompt').value:drafts.get(c.id)?.prompt
 if((draft||proposals.has(c.id))&&!confirm('Al cerrar perderás el borrador o la propuesta pendiente. ¿Continuar?'))return
 if(chats.some(x=>x.id===c.id))await api('archive',{id:c.id})
 chats=chats.filter(x=>x.id!==c.id)
 for(const map of [sessions,drafts,proposals,unread,notes])map.delete(c.id)
 if($('chatOptions').open)$('chatOptions').close()
 ++switching
 if(chat===c)render();else renderList()
 notice(c.items.length?'Chat cerrado. Puedes recuperarlo en Archivados.':'Chat cerrado.')
}
$('rename').onclick=()=>editChat(chat.id)
$('archive').onclick=()=>archiveChat(chat)
$('closeChat').onclick=()=>archiveChat(editingChat)
$('cancelName').onclick=()=>$('chatOptions').close()
$('nameForm').onsubmit=async e=>{
 e.preventDefault()
 const c=editingChat,title=$('chatName').value.trim().slice(0,90)
 if(!title)return $('chatError').textContent='Escribe un nombre.'
 if(jobs.has(c.id))return
 const old=c.title
 try{
  c.title=title
  await save(c)
  if(chat===c)$('title').textContent=title
  $('chatOptions').close()
 }catch(err){c.title=old;$('chatError').textContent=err.message}
}
$('archived').onclick=async()=>{
 const rows=await api('archived')
 $('closedList').replaceChildren()
 if(!rows.length)$('closedList').append(node('p','No hay chats archivados.'))
 for(const row of rows){
  const line=node('div','','row'),restore=node('button','Restaurar')
  line.append(node('span',row.title,'space'),restore)
  restore.onclick=async()=>{
   restore.disabled=true
   try{
    await api('restore',{id:row.id})
    chats=(await api('list')).list
    const c=await api('open',{id:row.id})
    ++switching;remember();$('filter').value='';render(c);$('closedChats').close()
   }catch(e){line.append(node('small',e.message));restore.disabled=false}
  }
  $('closedList').append(line)
 }
 $('closedChats').showModal()
}

$('exit').onclick=async()=>{await api('exit');sessionStorage.removeItem('aw');document.body.textContent='Servidor cerrado. Abre AI Workspace desde el escritorio.'}
$('improve').onclick=()=>{source('code');if(!chat.items.length){$('thread').replaceChildren();hero()}renderList();$('prompt').focus()}
let connectedProviders=[],isDesktop=false
const consent=new Set()
let providerRows=[],trustedNvidia=false,localRows=[],installed=[],available=[],catalogText='',testing=false
const declined=new Set()
function providerId(id){return id==='ultra'?'nvidia':id}
function route(kind){
 const id=providerId($('profile').value)
 if(['nvidia','gemini','openrouter','groq'].includes(id)&&!providerRows.some(p=>p.configured&&p.id===id))return []
 const list=['auto','power'].includes(id)?(trustedNvidia&&['chat','code'].includes(kind)?['nvidia']:['nvidia','gemini','openrouter','groq']):['gemini','groq','openrouter','nvidia'].includes(id)?[...new Set([id,'nvidia'])]:[]
 return list.map(x=>providerRows.find(p=>p.id===x&&p.configured)).filter(Boolean)
}
function automatic(kind){
 return trustedNvidia&&['chat','code'].includes(kind)&&['auto','power','nvidia','ultra'].includes($('profile').value)
}
function allowed(kind){
 const key=scopeKey(kind)
 return !declined.has(key)&&(automatic(kind)||consent.has(key))
}
function modelCommand(value){
 const t=value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f¿?¡!,]/g,'').trim().replace(/[. ]+$/,'').replace(/^hola\s+/,'').replace(/\s+por favor$/,'')
 if(/^(?:que (?:modelo|agente|ia) (?:eres|usas|utilizas|estas usando|se esta usando)|eres (?:de )?(?:nvidia|gemini|qwen)|\/modelo)$/.test(t))return 'info'
 const m=t.replace(/^quiero que cambies /,'cambia ').replace(/^cambia de modelo a /,'cambia a ').match(/^(?:\/modelo\s+|(?:(?:me )?(?:puedes|podrias|quiero que|quiero)\s+)?(?:cambia(?:r|s|te|me|rte)?|pasar?|usa(?:r|s)?|utiliza(?:r|s)?|pon(?:er|me)?|activa(?:r)?|vuelve)(?: el modelo)?\s+(?:(?:a|al|el|la|modo|modelo|de|del)\s+)*)(.+)$/)
 if(/^(?:nvidia )?(?:nemotron )?(?:3 )?ultra(?: 3)?$/.test(t))return 'ultra'
 if(!m)return ''
 const name=m[1].replace(/\s+/g,'')
 if(/^(?:nvidia)?(?:nemotron)?(?:3)?ultra(?:3|550b|550ba55b)?$/.test(name))return 'ultra'
 return new Map([['nvidia','nvidia'],['nvidianim','nvidia'],['nvidianemotron','nvidia'],['nemotron','nvidia'],['google','gemini'],['gemini','gemini'],['googlegemini','gemini'],['openrouter','openrouter'],['groq','groq'],['auto','auto'],['automatico','auto'],['local','local'],['sololocal','local'],['potencia','power'],['ahorro','save'],['qwen','local'],['qwen9b','9b'],['qwen3.59b','9b'],['qwen4b','4b'],['qwen3.54b','4b'],['qwencoder','coder']]).get(name)||installed.find(x=>/^qwen\d+(?:\.\d+)?:\d+b$/.test(x)&&x.replace(':','')===name)||''
}
function selectModel(id,kind){
 if(id==='info'){
  $('prompt').value='';remember()
  const last=chat.items.slice().reverse().find(x=>x.role==='assistant'&&!x.failed&&x.stats?.model)
  return notice('Agente de AI Workspace · '+(kind==='code'?'Automejora':'Asistente')+' · '+(last?'Última respuesta de '+last.stats.model:'Todavía no hay respuesta de un modelo.')+' · Selección actual: '+$('profile').value)
 }
 if(['nvidia','gemini','groq','openrouter'].includes(providerId(id))&&!providerRows.some(p=>p.id===providerId(id)&&p.configured))return notice('Conecta '+providerId(id)+' en Ajustes y actualizaciones.')
 if(id==='coder'&&$('coderOption').hidden)return notice('Descarga Qwen Coder en Ajustes.')
 $('profile').value=id
 $('profile').onchange()
 if(cloudReady(kind)&&!allowed(kind)){
  $('cloud').checked=true
  $('cloud').onchange()
 }
 $('prompt').value='';remember()
 notice('Selección de este chat · '+($('profile').selectedOptions?.[0]?.textContent||id)+' · '+$('privacy').textContent)
}
function health(){
 const all=providerRows.filter(p=>p.configured||p.status?.startsWith('No se pudo cargar'))
 const failed=all.filter(p=>!p.connected&&!p.status.includes('falta probar'))
 const errors=localRows.filter(x=>x.error)
 const warnings=[...failed.map(p=>p.name+' · '+p.status),...errors.map(p=>p.name+' · '+p.error)]
 $('modelAlert').hidden=!warnings.length
 $('modelAlert').textContent=warnings.join('\n')
 const count=localRows.filter(x=>x.ok).length+all.filter(p=>p.connected).length
 const status=$('status')
 const active=all.filter(p=>p.connected).map(p=>p.name.split(' ')[0]).join(' · ')
 status.textContent=(testing?'Probando… · ':'')+(active?active+' · ':'')+count+' activos'+(failed.length+errors.length?' · ⚠ '+(failed.length+errors.length)+(failed.length+errors.length===1?' fallo':' fallos'):'')+(available.length?' · ↑ Qwen':'')
 status.title=$('health').textContent=[...all.map(p=>p.name+' · '+p.status),...localRows.map(x=>x.name+' · '+(x.ok?'Conectado':x.error||'Probando…')),catalogText].filter(Boolean).join('\n')
 $('trustNvidia').textContent=trustedNvidia?'Desactivar permiso permanente de NVIDIA':'Recordar permiso de NVIDIA'
 $('trustNvidia').hidden=!isDesktop||(!trustedNvidia&&!all.some(x=>x.id==='nvidia'&&x.configured))
}
$('trustNvidia').onclick=async()=>{
 const r=await api('providers/trust',{enable:!trustedNvidia})
 trustedNvidia=r.trusted;consent.clear();declined.clear();privacy();health()
}
$('modelAlert').onclick=$('status').onclick=()=>$('manage').click()
async function catalogue(){
 $('offers').replaceChildren();available=[];catalogText='Consultando Ollama…';health()
 try{
  available=(await api('models/catalog')).filter(name=>!installed.includes(name))
  catalogText=available.length?'Nuevas versiones disponibles. Se conserva Qwen 3.5.':'No se encontraron nuevas versiones compatibles.'
  for(const name of available){
   const b=node('button','Instalar '+name)
   b.onclick=async()=>{
    if(jobs.size)return notice('Espera al final de las tareas.')
    if(!confirm('¿Descargar '+name+'? '+(name.endsWith(':27b')?'Ocupa unos 19 GB. Supera los 8 GB de tu RTX 2070 y puede ir muy lento al usar RAM. ':'Necesita varios GB. ')+'Tendrá prioridad según su tamaño en Auto local.'))return
    $('settings').close()
    const c=chat,j=begin(c,'coder')
    let msg
    try{msg=(await api('run',{chatId:c.id,action:'qwen',model:name},j)).answer;await diagnose();await catalogue()}catch(e){msg=e.message}finally{finish(c,j,msg)}
   }
   $('offers').append(b)
  }
 }catch{catalogText='Catálogo de Qwen no disponible. Reintenta más tarde.'}
 health()
}
$('catalog').onclick=catalogue
async function checks(){
 if(testing)return
 testing=true;$('checkModels').disabled=true
 const rows=localRows
 health()
 try{
  const cloud=providerRows.filter(p=>p.configured).map(async p=>{
   try{const entry=(await api('providers/test',{id:p.id})).find(x=>x.id===p.id);if(entry)providerRows=providerRows.map(x=>x.id===p.id?entry:x)}
   catch{p.status='Prueba fallida';p.connected=false}
   health()
  })
  for(const row of rows){
   if(row.name==='Ollama')continue
   try{Object.assign(row,{ok:false,error:''},await api('models/probe',{model:row.name}))}catch{row.error='No se pudo comprobar el modelo'}
   health()
  }
  await Promise.all(cloud)
 }finally{testing=false;$('checkModels').disabled=false;health()}
}
$('checkModels').onclick=checks

function sharingScope(kind){
 return kind==='github'&&$('private').checked?'private':kind
}
function scopeKey(kind){
 return JSON.stringify([chat.id,$('profile').value,sharingScope(kind),kind==='github'?chat.repo:'',kind==='folder'?$('folder').value.trim():''])
}
function cloudReady(kind){
 return route(kind).length>0&&kind!=='custom'&&(isDesktop||kind==='chat')
}
function privacy(){
 if(!chat)return
 const kind=$('source').value
 const can=cloudReady(kind)
 $('cloudOpt').hidden=!can
 $('cloud').checked=can&&allowed(kind)
 $('privacy').textContent=$('cloud').checked?route(kind).map(p=>$('profile').value==='ultra'?'Nemotron Ultra':p.name.replace('Google AI Studio','Gemini')).join(' → ')+' → local':kind==='web'||kind==='github'?'Internet · IA local':'IA local'
}
$('cloud').onchange=()=>{
 const id=scopeKey($('source').value)
 if($('cloud').checked&&cloudReady($('source').value)){
  if(confirm('¿Permitir el envío a '+route($('source').value).map(p=>p.name).join(', ')+' en este chat y fuente? Puede incluir tus mensajes, instrucciones y fragmentos de código. Usa solo cuentas gratuitas sin facturación.')){consent.add(id);declined.delete(id)}else declined.add(id)
 }else {consent.delete(id);declined.add(id)}
 privacy()
}
$('folder').oninput=privacy
function activeProviders(rows){
 providerRows=rows;health()
 const names=rows.filter(p=>p.configured).map(p=>p.name)
 if(names.join()!==connectedProviders.join())consent.clear()
 connectedProviders=names
 privacy()
}
async function panel(action='providers',body={}){
 const label=$('providerStatus')
 label.textContent=action.endsWith('test')?'Probando conexión…':'Consultando estado…'
 try{
  const rows=await api(action,body)
  activeProviders(rows)
  if(body.id==='nvidia'&&body.remove){trustedNvidia=false;health();privacy()}
  if(action==='providers/configure'&&!body.remove){label.textContent='Probando conexión…';return await panel('providers/test',{id:body.id})}
  $('providerCards').replaceChildren()
  for(const p of rows){
   const card=node('section','','providerCard'),top=node('div','','row')
   const link=node('a','Obtener clave ↗')
   link.href=p.link;link.target='_blank';link.rel='noopener noreferrer'
   top.append(node('strong',p.name),node('span','','space'),link)
   const status=node('div',p.status)
   if(p.wait){
    const end=Date.now()+p.wait*1000
    const tick=()=>{const left=Math.max(0,Math.ceil((end-Date.now())/1000));status.textContent=p.status+(left?' · Puedes probar en '+left+' s':' · Puedes volver a probar');if(left&&status.isConnected)setTimeout(tick,1000)}
    requestAnimationFrame(tick)
   }
   const used=node('small',p.calls+' consultas · '+p.tokens.toLocaleString('es-ES')+' tokens registrados'+(p.remaining==null?' · cuota no comunicada':' · '+p.remaining+' consultas restantes en la ventana indicada'))
   card.append(top,node('small',p.models.join(' → ')),status,used)
   const buttons=node('div','','row')
   if(p.id==='nvidia'&&!p.configured){
    const open=node('button','Abrir archivo privado'),connect=node('button','Cargar clave local','primary'),check=node('input'),terms=node('label')
    check.type='checkbox';terms.append(check,document.createTextNode(' Uso una cuenta gratuita sin facturación y he guardado la nueva clave en el archivo privado.'))
    card.append(node('p','Guarda tu nueva clave entre las comillas de NVIDIA_API_KEY en %USERPROFILE%\\.config\\nvidia\\agent.env. Guarda y cierra el archivo antes de cargarla.'),terms)
    const remember=node('input'),choice=node('label');remember.type='checkbox';remember.checked=true;choice.append(remember,document.createTextNode(' Cargar automáticamente al abrir la aplicación de escritorio'));card.append(choice)
    open.onclick=async()=>{try{await api('providers/editor')}catch(e){label.textContent=e.message}}
    connect.onclick=async()=>{if(!check.checked){label.textContent='Confirma primero que has guardado la nueva clave y usas el plan gratuito.';return}consent.clear();await panel('providers/configure',{id:p.id,freeOnly:true,autoLoad:remember.checked})}
    buttons.append(open,connect)
   }else if(p.configured){
    if(p.id==='nvidia'&&p.autoLoad)card.append(node('small','Carga automática activa. Desconectar la desactiva sin borrar el archivo.'))
    if(p.id==='gemini')card.append(node('small','Clave temporal. Se elimina al cerrar el servidor.'))
    const test=node('button','Probar'),remove=node('button','Desconectar')
    test.onclick=async()=>{test.disabled=true;try{await panel('providers/test',{id:p.id})}finally{test.disabled=false}}
    remove.onclick=()=>panel('providers/configure',{id:p.id,remove:true})
    if(p.id==='nvidia'){
     const ultraTest=node('button','Probar Ultra')
     ultraTest.onclick=async()=>{ultraTest.disabled=true;try{await panel('providers/test',{id:'nvidia',ultraOnly:true})}finally{ultraTest.disabled=false}}
     buttons.append(ultraTest)
     card.append(node('small','Ultra 550B · Probar Ultra usa solo ese modelo y consume cuota. En chat, Qwen local actúa como respaldo.'))
    }
    buttons.append(test,remove)
   }else{
    const input=node('input'),check=node('input'),terms=node('label'),add=node('button','Conectar','primary')
    input.type='password';input.autocomplete='off';input.placeholder='Clave de '+p.name
    check.type='checkbox';terms.append(check,document.createTextNode(' Uso una cuenta gratuita sin facturación'))
    add.onclick=async()=>{
     if(!check.checked||!input.value.trim()){label.textContent='Introduce una clave y confirma el plan gratuito.';input.focus();return}
     const secret=input.value.trim();input.value='';consent.clear()
     await panel('providers/configure',{id:p.id,secret,freeOnly:true})
    }
    card.append(terms);buttons.append(input,add)
   }
   card.append(buttons);$('providerCards').append(card)
  }
  label.textContent=' · '+connectedProviders.length+' configurados · '+rows.filter(p=>p.connected).length+' conectados'
 }catch(e){label.textContent=e.message}
}
$('refreshProviders').onclick=()=>panel()
$('settings').onclose=()=>$('providerCards').replaceChildren()


$('manage').onclick=()=>{$('settings').showModal();diagnose(true);panel()}
async function desktop(action){
 const msg=$('settingsMsg')
 if(jobs.size||proposals.size||[...drafts.values()].some(d=>d.prompt)||$('prompt').value.trim())return msg.textContent='Termina las tareas, guarda los borradores y revisa las propuestas antes de continuar.'
 $('upgrade').disabled=$('publish').disabled=true
 msg.textContent=action==='update'?'Comparando tu instalación con main…':'Preparando la revisión…'
 try{
  let result=await api('desktop/'+action)
  if(action==='preview'){
   $('publicDiff').textContent=result.text
   $('prDialog').showModal()
   const yes=await new Promise(resolve=>{$('prDialog').onclose=()=>resolve($('prDialog').returnValue==='yes')})
   if(!yes){msg.textContent='Cancelado.';return}
   msg.textContent='Verificando la rama main…'
   result=await api('desktop/publish',{fingerprint:result.fingerprint})
  }
  msg.textContent=result.message
  if(/^https:\/\/github\.com\/adrianherediaportfolio\/ai-workspace\/pull\/\d+$/.test(result.url)){
   const a=node('a',' Ver PR en GitHub');a.href=result.url;a.target='_blank';a.rel='noopener noreferrer';msg.append(a)
  }
 }catch(e){msg.textContent=e.message}
 finally{$('upgrade').disabled=$('publish').disabled=false}
}
$('upgrade').onclick=()=>desktop('update')
$('publish').onclick=()=>desktop('preview')



$('undo').onclick=async()=>{try{prefs=await api('prefs',{undo:true});style();$('settings').close();render()}catch(e){$('settingsMsg').textContent=e.message}}
$('restart').onclick=async()=>{ $('restart').disabled=true;try{const d=await api('start');$('settingsMsg').textContent=d.running?'Ollama activo.':'No se pudo iniciar Ollama.';await diagnose(true)}finally{$('restart').disabled=false} }
async function diagnose(detail=false){
 const d=await api('info',{detail})
 trustedNvidia=!!d.trusted
 installed=d.models
 const current=$('profile').value||chat?.profile||'auto'
 $('newQwen').replaceChildren()
 for(const name of d.testable||[])if(/^qwen\d+(?:\.\d+)?:\d+b$/.test(name))$('newQwen').append(new Option(name,name))
 $('profile').value=current
 if(!$('profile').value)$('profile').value='local'
 localRows=d.testable?.length?d.testable.map(name=>localRows.find(x=>x.name===name)||{name}):[{name:'Ollama',error:d.running?'No se encontraron modelos compatibles o falló la consulta':'Servidor detenido'}]
 isDesktop=!!d.desktop;activeProviders(d.providers||[]);$('coderOption').hidden=!d.models.includes('qwen2.5-coder:7b');$('getCoder').hidden=!$('coderOption').hidden
 $('upgrade').disabled=$('publish').disabled=!d.desktop||jobs.size>0
 health()
 $('diagnostic').textContent=['AI Workspace '+d.version+(d.revision?' · '+d.revision.version.slice(0,8):''),d.revision?.reason||'',d.gpu,...d.models,'GitHub CLI '+(d.gh?'disponible':'pendiente'),'ripgrep '+(d.rg?'disponible':'pendiente')].join('\n')
}
function resetRepo(){
 chat.repo='';chat.focus='';$('focus').hidden=true;$('summary').textContent=''
}
$('url').oninput=$('private').onchange=()=>{resetRepo();privacy();$('repos').hidden=true}
async function load(url,fromList=false){
 const c=chat
 if(jobs.has(c.id))return
 if($('profile').value==='local')return notice('Solo local no abre GitHub. Selecciona Auto.')
 resetRepo();remember()
 const j=begin(c,'load')
 let msg=''
 try{
 const d=await api('run',{chatId:c.id,action:'load',url,privateRepo:$('private').checked},j)
 const draft=drafts.get(c.id)||{}
 if(!fromList)delete draft.repos
 delete draft.files
 if(d.repos){
 draft.repos=d.repos;draft.summary=d.repos.length+' repositorios públicos'
 }else{
 c.repo=d.repo;draft.url='https://github.com/'+d.repo
 draft.files=d.files;draft.summary=d.files.length+' archivos · '+d.sha.slice(0,8)+(d.truncated?' · parcial':'')
 if(!draft.prompt)draft.prompt='Analiza este código y propón mejoras con pruebas.'
 }
 drafts.set(c.id,draft)
 }catch(e){msg=e.message}
 finish(c,j,msg)
 if(chat===c)render(c)
}
$('load').onclick=()=>load($('url').value)
$('repos').onchange=()=>{if($('repos').value)load($('repos').value,true)}

$('getCoder').onclick=async()=>{
 if(jobs.size||!confirm('¿Descargar Qwen 2.5 Coder 7B con Ollama? Necesitarás unos 5 GB de espacio y conexión a Internet.'))return
 $('settings').close();const c=chat,j=begin(c,'coder');let msg
 try{msg=(await api('run',{chatId:c.id,action:'coder'},j)).answer;await diagnose()}catch(e){msg=e.message}finally{finish(c,j,msg)}
}
$('update').onclick=async()=>{
 if(!confirm('¿Comprobar e instalar actualizaciones de Ollama, GitHub CLI y ripgrep? La descarga puede superar 1 GB.'))return
 $('settings').close()
 const c=chat,j=begin(c,'update')
 let msg
 try{msg=(await api('run',{action:'update',chatId:c.id},j)).answer}catch(e){msg=e.message}finally{finish(c,j,msg)}
}


function preview(d){
 pending=d
 $('reviewNote').hidden=!d.patch
 $('apply').textContent=d.patch?'Probar 60 segundos':'Aplicar cambio'
 if(d.patch){
 $('caption').textContent='Revisar cambios en AI Workspace'
 $('reviewNote').textContent='El código aprobado se ejecutará en la interfaz y podrá acceder a tu sesión. Revisa todas las líneas. Si no confirmas en un minuto se restaurará la versión anterior.'
 $('diff').textContent=d.patch.tests.map(t=>'✓ '+t).join('\n')+'\n\n'+d.patch.blocks.map(b=>b.file+' · línea '+b.line+'\n'+b.find.split('\n').map(l=>'- '+l).join('\n')+'\n'+b.insert.split('\n').map(l=>'+ '+l).join('\n')).join('\n\n')
 $('preview').showModal();return
 }
 $('caption').textContent=d.change?'Personalizar AI Workspace':d.proposal.file
 $('diff').textContent=d.change?JSON.stringify(d.change,null,2):'Original\n\n'+(d.proposal.before??'(nuevo)')+'\n\nPropuesta\n\n'+d.proposal.text
 $('preview').showModal()
}
$('reviewPending').onclick=()=>{if(proposals.has(chat.id))preview(proposals.get(chat.id))}
$('discard').onclick=()=>{proposals.delete(chat.id);$('preview').close();updateBar();renderList()}
$('apply').onclick=async()=>{
 $('preview').close()
 if(pending.patch){
 if(jobs.size)return notice('Espera a que terminen las tareas de los demás chats antes de recargar. La propuesta sigue en Revisar cambio.')
 remember()
 if((proposals.size>1||[...drafts.values()].some(d=>d.prompt))&&!confirm('Al recargar se perderán los borradores sin enviar y las demás propuestas pendientes. ¿Probar esta versión?'))return
 const owner=chat.id
 await api('self/apply',{id:pending.patch.id,chatId:owner});sessionStorage.setItem('resumeChat',owner);location.reload();return
 }
 proposals.delete(chat.id);updateBar();renderList()
 if(pending.change){
 prefs=await api('prefs',{change:pending.change});style()
 if(prefs.profile)$('profile').value=prefs.profile
 meter();source('chat');notice('Cambio aplicado. Las acciones aparecen en Nuevo chat.')
 }else{await api('apply',{id:pending.proposal.id,chatId:chat.id});notice('Cambio aplicado en '+pending.proposal.file)}
}
$('send').onclick=async()=>{
 if(jobs.has(chat.id))return
 if(jobs.size>=4)return notice('Ya hay cuatro tareas activas. Puedes escribir un borrador mientras termina una.')
 const c=chat
 let forceDraft=false,prompt=$('prompt').value.trim(),kind=$('source').value
 const selection=modelCommand(prompt)
 if(selection)return selectModel(selection,kind)
 if((kind==='code'||/^\/automejora\s/i.test(prompt))&&/nvidia/i.test(prompt)&&/autoriza|popup|permiso/i.test(prompt)&&/siempre|no (?:quiero|pedir)|recordar|cada vez/i.test(prompt)){
  if(!trustedNvidia&&providerRows.some(p=>p.id==='nvidia'&&p.configured)&&isDesktop){
   await $('trustNvidia').onclick()
   if(trustedNvidia){$('prompt').value='';remember();return notice('NVIDIA autorizado para Chat y Automejora. Puedes desactivarlo en Ajustes.')}
  }
  $('settings').showModal();$('trustNvidia').scrollIntoView?.({block:'center'})
  $('settingsMsg').textContent=trustedNvidia?'El permiso ya está activo.':'Conecta NVIDIA para recordar el permiso.'
  return
 }
 if(/^\/(codigo|código|desarrolla|automejora)\s/i.test(prompt)){prompt=prompt.replace(/^\/\S+\s+/,'');kind='code';forceDraft=true;source(kind)}
 if(/^\/mejora\s/i.test(prompt)){prompt=prompt.slice(8).trim();kind='custom';source(kind)}
 if(kind!=='code'&&/^https:\/\/github\.com\/[\w-]+(?:\/[\w.-]+)?\/?(?:\s|$)/i.test(prompt)){
 const [url,...rest]=prompt.split(/\s+/);source('github');$('url').value=url;$('prompt').value=rest.join(' ');await load(url);return
 }
 if(!prompt)return notice('Escribe una petición.')
 if(kind==='github'&&!c.repo)return notice('Carga primero un repositorio.')
 if(kind==='web'&&!$('web').value.trim())return notice('Escribe arriba las palabras clave o la URL que quieres consultar.')
 if(kind==='folder'&&!$('folder').value.trim())return notice('Introduce la ruta local del proyecto.')
 if(cloudReady(kind)&&!allowed(kind)&&!declined.has(scopeKey(kind))){
  $('cloud').checked=true;$('cloud').onchange()
 }
 const share=cloudReady(kind)&&allowed(kind)?sharingScope(kind):''
 if(!share&&['ultra','nvidia','gemini','groq','openrouter'].includes($('profile').value))return notice('Activa Nube y conecta el proveedor o selecciona un modelo local.')
 c.restricted=!share
 c.dir=kind==='folder'?$('folder').value.trim():''
 if(kind!=='github')resetRepo()
 c.privateRepo=kind==='github'&&$('private').checked;c.focus=c.repo?$('focus').value:''
 const sharedContext=share?JSON.stringify([share,c.repo||'',c.dir||'',!!c.privateRepo]):''
 const history=c.items.filter(x=>!x.failed).slice(-30).map(({role,content,selfCode,conversation,sharedContext})=>({role,content,selfCode,conversation,sharedContext}))
 const args={chatId:c.id,forceDraft,restricted:c.restricted,prompt,history,profile:$('profile').value,repo:c.repo,dir:c.dir,privateRepo:c.privateRepo,focus:c.focus,web:kind==='web',query:$('web').value.trim(),selfCode:kind==='code',custom:kind==='custom',rules:prefs.instructions,share}
 if(!c.items.length){
 $('thread').replaceChildren()
 if(['Nuevo chat','Nueva automejora'].includes(c.title))$('title').textContent=c.title=(c.repo?c.repo.split('/')[1]+' · ':'')+prompt.slice(0,58)
 }
 const user={role:'user',sharedContext,content:prompt,selfCode:kind==='code'}
 c.items.push(user);showItem(user);$('prompt').value='';remember();c.time=Date.now()
 const j=begin(c,'turn')
 j.live=showItem({role:'assistant'});end()
 let d,failed=false,error=''
 try{d=await api('run',args,j)}catch(e){failed=true;user.failed=true;d={answer:j.text?j.text+'\n\n**Respuesta parcial** · '+e.message:e.message}}
 user.conversation=!!d.conversation
 const item={role:'assistant',sharedContext,canDraft:!!d.canDraft,content:d.answer,chatActions:!!d.chatActions,events:j.events,links:d.links,stats:j.stats,failed}
 c.items.push(item)
 if(share)api('providers').then(activeProviders).catch(()=>{})
 if(d.change||d.patch){c.restricted=true;if(d.patch)c.kind='code'}
 if(d.change||d.proposal||d.patch)proposals.set(c.id,d)
 if(chat===c){j.live.parentNode.remove();j.live=null;showItem(item);source(c.kind);end()}
 j.saving=true;try{await save(c)}catch(e){error='No se pudo guardar el chat: '+e.message}
 finish(c,j,error)
 if(c===chat)$('prompt').focus()
 if(c===chat&&proposals.get(c.id)===d&&!$('settings').open)preview(d)
}


$('prompt').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!e.repeat)$('send').click()}}
$('backVersion').onclick=async()=>{
 const s=await api('self/status');if(!s.canUndo){$('settingsMsg').textContent='Ya estás en la versión inicial.';return}
 if(confirm('¿Restaurar la interfaz anterior? Se conservarán tus chats.')){await api('self/rollback',{id:s.version});location.reload()}
}
async function init(){
 const r=await api('list');chats=r.list;prefs=r.prefs;style();const resume=sessionStorage.getItem('resumeChat');if(resume)sessionStorage.setItem('resumeChat','');render(resume&&chats.some(x=>x.id===resume)?await api('open',{id:resume}):null);await diagnose()
 if(isDesktop){checks().catch(notice);catalogue().catch(notice)}
}
init().catch(notice)
