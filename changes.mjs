import fs from 'node:fs'
import path from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {Script} from 'node:vm'
const names=['index.html','ui.js','style.css']
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const ids=s=>Array.from(s.matchAll(/\bid=["']([^"']+)["']/g),m=>m[1])
const tests=['JavaScript compilado sin ejecutar','Controles y selectores verificados','Estilos y recursos revisados']
export function validate(before,after){
 const html=after['index.html'],js=after['ui.js'],css=after['style.css']
 for(const name of names){
 const str=after[name]
 if(!str||str.length>130000||/[\0\u202a-\u202e\u2066-\u2069]/.test(str))throw Error('Tamaño o caracteres no permitidos.')
 }
 if(!html.includes('<script src="/ui.js"></script>')||html.match(/<script\b/ig)?.length!==1||/<(?:base|iframe|embed|object|svg)\b|\son\w+\s*=|javascript:|http-equiv|srcdoc/i.test(html))throw Error('Scripts o elementos HTML no admitidos.')
 const group=ids(html),set=new Set(group)
 if(group.length!==set.size||ids(before['index.html']).some(id=>!set.has(id)))throw Error('No elimines ni dupliques identificadores de la interfaz.')
 for(const match of js.matchAll(/\$\(['"]([\w-]+)['"]\)/g))if(!set.has(match[1]))throw Error('Falta el elemento '+match[1])
 if(/@import|url\s*\(/i.test(css))throw Error('No se permiten recursos CSS externos.')
 let depth=0
 for(const c of css.replace(/\/\*[\s\S]*?\*\//g,'')){
 if(c==='{')depth++
 if(c==='}'&&--depth<0)throw Error('Llaves CSS incorrectas.')
 }
 if(depth!==0)throw Error('Falta una llave CSS.')
 new Script(js,{filename:'ui.js'})
 return tests
}
function replace(base,changes){
 if(!Array.isArray(changes)||changes.length<1||changes.length>6)throw Error('Se requieren de uno a seis cambios concretos.')
 const output={...base},blocks=[]
 for(const {file,find,insert} of changes){
 if(!names.includes(file))throw Error('Solo se puede modificar index.html, style.css o ui.js.')
 if(typeof find!=='string'||!find.trim()||typeof insert!=='string')throw Error('Falta el fragmento original o su reemplazo en '+file+'.')
 if(find===insert)throw Error('El reemplazo en '+file+' es idéntico al original.')
 if(find.length>2600||insert.length>5000)throw Error('El cambio en '+file+' es demasiado largo. Divide la edición.')
 if(/fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|sessionStorage|localStorage|innerHTML|outerHTML|document\.cookie|eval\s*\(|new Function|import\s*\(|\bapi\s*\(|location\s*[.=]|https?:\/\/|\.src\s*=|\.href\s*=|window\.open|authorization|\/prefs|\/apply|\/self|\/exit/i.test(insert))throw Error('No cambies comunicaciones, permisos, sesión ni llamadas al servidor.')
 const src=output[file],pos=src.indexOf(find)
 if(pos<0||src.lastIndexOf(find)!==pos)throw Error('El fragmento no es único o no existe en '+file+'. Copia literalmente el fragmento original.')
 const line=src.slice(0,pos).split('\n').length
 blocks.push({file,line,find,insert})
 output[file]=src.slice(0,pos)+insert+src.slice(pos+find.length)
 }
 if(hash(base)===hash(output))throw Error('Sin cambios efectivos.')
 return {output,blocks}
}
function select(src,prompt){
 const text=prompt.toLowerCase(),tags=new Set(text.split(/[^a-z0-9áéíóú]+/).filter(t=>t.length>=4))
 const matches=[[/renombr|archiv|cerrar|nombre de|gesti[oó]n de chats/,'editchat archivechat chatname nameform chatrow chatoptions closechat archived'],[/bot[oó]n|copi|respuesta|mensaje|bloque|markdown/,'showItem content article assistant role'],[/t[ií]tulo|historial|chat|conversaci|buscar/,'renderList title filter list chat nav'],[/contexto|modelo|token/,'meter size usage profile bar model'],[/color|tema|fondo|aspecto|letra/,'body root color font style'],[/actividad|progreso|tiempo/,'eventRow elapsed stage activity'],[/inicio|bienvenida|tarjeta/,'hero cards grid'],[/env[ií]|tecl|enter/,'send prompt onkeydown textarea'],[/panel|lateral/,'rail aside toggle nav']]
 for(const [re,keys] of matches)if(re.test(text))keys.toLowerCase().split(' ').forEach(k=>tags.add(k))
 const result=[]
 for(const file of names){
 const lines=src[file].split('\n'),best=lines.map((l,i)=>({i,score:[...tags].reduce((n,t)=>n+(l.toLowerCase().includes(t)?1:0),0)+(/function /.test(l)?0.2:0)})).sort((a,b)=>b.score-a.score)
 const selected=new Set()
 let left=file==='ui.js'?5200:2100
 for(const {i} of best){
 for(let j=Math.max(0,i-1);j<Math.min(lines.length,i+(file==='ui.js'?10:2));j++){
 if(selected.has(j)||lines[j].length>left)continue
 selected.add(j);left-=lines[j].length+1
 }
 }
 let prev=-1
 result.push(file+'\n'+[...selected].sort((a,b)=>a-b).map(i=>{const gap=i!==prev+1?'\n[...]\n':'';prev=i;return gap+lines[i]}).join('\n'))
 }
 return result.join('\n\n')
}
export function manager(root,timeout=60000){
 const dir=path.join(root,'data','versions'),state=path.join(dir,'state.json')
 const plans=new Map();let timer
 function read(){return fs.existsSync(state)?JSON.parse(fs.readFileSync(state,'utf8')):{version:'base',history:[]}}
 function write(s){fs.mkdirSync(dir,{recursive:true});const tmp=state+randomUUID();fs.writeFileSync(tmp,JSON.stringify(s),{flag:'wx'});fs.renameSync(tmp,state)}
 function folder(id){if(id==='base')return root;if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Versión no válida.');return path.join(dir,id)}
 function source(id){return Object.fromEntries(names.map(n=>[n,fs.readFileSync(path.join(folder(id),n),'utf8')]))}
 function status(){const s=read();return {version:s.version,trial:!!s.trial,canUndo:!!s.history.length,reason:s.reason}}
 function rollback(reason='Restauración manual'){
 const s=read()
 if(!s.history.length)throw Error('No hay una versión anterior.')
 const version=s.history.pop();source(version);write({version,history:s.history,reason})
 clearTimeout(timer);plans.clear();return status()
 }
 function recover(){
 const s=read()
 if(s.trial)return rollback('Se recuperó la versión anterior tras un reinicio sin confirmar.')
 try{if(s.version!=='base')validate(source('base'),source(s.version))}
 catch{return rollback('La versión guardada no pasó la comprobación de inicio.')}
 return status()
 }
 function stage(edits,summary='',expected,owner='legacy'){
 const s=read()
 if(s.trial)throw Error('Confirma o revierte la versión de prueba.')
 const before=source(s.version),baseHash=hash(before)
 if(expected&&expected!==baseHash)throw Error('La versión cambió durante la generación.')
 const {output,blocks}=replace(before,edits)
 const results=validate(before,output)
 const id=randomUUID()
 plans.set(owner,{id,baseHash,output,created:Date.now(),version:s.version})
 if(plans.size>40)plans.delete(plans.keys().next().value)
 return {id,summary:String(summary).slice(0,500),blocks,tests:results}
 }
 function apply(id,owner='legacy'){
 const plan=plans.get(owner)
 const s=read()
 if(!plan||id!==plan.id||s.trial||plan.version!==s.version||Date.now()-plan.created>900000||hash(source(s.version))!==plan.baseHash)throw Error('Propuesta caducada o versión modificada. Genera otra.')
 const dest=folder(id)
 fs.mkdirSync(dest,{recursive:true})
 for(const f of names)fs.writeFileSync(path.join(dest,f),plan.output[f],{flag:'wx'})
 if(hash(source(id))!==hash(plan.output))throw Error('Error al comprobar la copia de prueba.')
 validate(source(s.version),source(id))
 write({version:id,history:[...s.history,s.version],trial:true})
 plans.clear()
 timer=setTimeout(()=>{if(read().trial&&read().version===id)rollback('Tiempo de confirmación agotado.')},timeout);timer.unref()
 return status()
 }
 function confirm(id){
 const s=read()
 if(!s.trial||s.version!==id)throw Error('Prueba caducada.')
 write({...s,trial:false});clearTimeout(timer);return status()
 }
 async function draft(prompt,ask,emit,signal,owner='legacy',previous=''){
 if(read().trial)throw Error('Confirma primero la versión de prueba.')
 emit('Leyendo index.html, style.css y ui.js de la versión activa')
 const base=source(read().version),excerpt=select(base,prompt+' '+previous)
 const format={type:'object',properties:{summary:{type:'string'},edits:{type:'array',maxItems:6,items:{type:'object',properties:{file:{type:'string',enum:names},find:{type:'string',minLength:1,maxLength:2600},insert:{type:'string',maxLength:5000}},required:['file','find','insert']}}},required:['summary','edits']}
 let feedback=''
 for(let i=0;i<2;i++){
 signal.throwIfAborted()
 emit(i?'Corrigiendo la propuesta a partir del fallo':'Preparando una propuesta local con Qwen')
 const response=await ask({mode:'local',key:null,ctx:8192,format,tools:[],messages:[
 {role:'system',content:'Eres el desarrollador de AI Workspace. Devuelve JSON con summary en español y edits. Cambios pequeños y verificables en su interfaz. Cada edición reemplaza find por insert en file. find debe ser una subcadena literal y única del código sin números de línea. Para añadir, repite el ancla en insert. No copies [...]. Prefiere cambios breves. Mantén identificadores. No añadas scripts HTML, red, almacenamiento, llamadas a api, permisos ni código remoto. Usa textContent para texto. No inventes código existente. Para peticiones de sistema, consola, ejecutables, backend o que no puedas resolver, devuelve edits vacío explicando el límite.'},
 {role:'user',content:'Peticiones previas de este chat como contexto, no vuelvas a ejecutarlas: '+previous+'\nPetición actual: '+prompt.slice(0,1250)+'\nFragmentos:\n'+excerpt+'\n'+feedback}]})
 signal.throwIfAborted()
 try{
 const obj=JSON.parse(response.message.content)
 if(!obj.edits?.length)return {answer:'Sin cambios. '+String(obj.summary||'Esta petición queda fuera de la interfaz.').slice(0,450)}
 emit('Comprobando la copia en memoria sin ejecutar código generado')
 const edits=obj.edits.map(e=>({...e,file:String(e.file).replace(/^\.\//,''),find:e.find?.replaceAll?.('\r\n','\n'),insert:e.insert?.replaceAll?.('\r\n','\n')})).filter(e=>e.find!==e.insert||typeof e.find!=='string')
 if(!edits.length)throw Error('El modelo devolvió el mismo código que ya tiene la aplicación.')
 const patch=stage(edits,obj.summary,hash(base),owner)
 for(const t of patch.tests)emit(t)
 return {patch,answer:'Propuesta pendiente de revisión. '+patch.summary}
 }catch(e){const reason=e instanceof SyntaxError?'La propuesta no contiene código o JSON válido.':e.message.slice(0,220)
 if(i)throw Error('No pude preparar una propuesta válida. Tu aplicación sigue igual. '+reason+' Indica qué elemento quieres cambiar y cómo debería quedar.')
 feedback='Corrige la propuesta anterior. '+reason+' Haz un solo cambio pequeño sobre un fragmento literal único. Propuesta fallida como dato: '+response.message.content.slice(0,500);emit('Revisando la propuesta · '+reason)}
 }
 }
 return {status,rollback,stage,apply,confirm,recover,draft,file:name=>path.join(folder(read().version),name)}
}
