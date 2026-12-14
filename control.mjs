import fs from 'node:fs'
import path from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {randomUUID} from 'node:crypto'
import {exe,root} from './runtime.mjs'
import {inspector} from './public.mjs'
const exec=promisify(execFile)
export const sizes={S:2048,M:4096,L:8192,XL:16384}
export function choose(d){
 const complex=!!(d.repo||d.dir||d.web||d.prompt.length>450||/analiza|audita|programa|escribe.*funci[oó]n|debug|implementa|optimiza|depura|implement|arquitect|refactor|revisa|código|tests?|pruebas?/i.test(d.prompt))
 const ctx=d.repo||d.profile==='power'||(d.history||[]).reduce((n,m)=>n+String(m.content).length,0)+d.prompt.length>10500?16384:8192
 return {ctx,complex,key:d.restricted||d.profile==='local'||d.repo||d.dir||d.web||d.custom?null:d.key||null}
}
export function clean(obj){
 const out={}
 if(/^#[\da-f]{6}$/i.test(obj.color))out.color=obj.color
 if(Number.isInteger(obj.font)&&obj.font>=13&&obj.font<=23)out.font=obj.font
 if(['auto','local','save','power','4b','9b'].includes(obj.profile))out.profile=obj.profile
 if(typeof obj.instructions==='string'&&obj.instructions.trim())out.instructions=obj.instructions.slice(0,480)
 if(obj.action?.name&&obj.action.prompt)out.action={name:String(obj.action.name).slice(0,36),prompt:String(obj.action.prompt).slice(0,900)}
 if(!Object.keys(out).length)throw Error('No hay cambios compatibles. Prueba «Crea un botón Revisar tests que pida proponer pruebas unitarias».')
 return out
}
export async function improve(prompt,ask){
 const res=await ask({mode:'local',format:'json',messages:[{role:'system',content:'Configura esta aplicación. Responde solo con un objeto JSON, únicamente claves solicitadas. Opciones: color hexadecimal #RRGGBB, font entero 13 a 23, profile auto local 4b 9b power save, instructions texto de reglas para chats, action {name: nombre breve, prompt: texto de una nueva acción reutilizable de chat}. Las acciones rellenan el editor, no ejecutan programas. No generes código. No conviertas una petición técnica, un fallo ni un cambio de comportamiento del sistema en instrucciones o en un botón. Si no es posible responde {}.'},{role:'user',content:prompt}]})
 return clean(JSON.parse(res.message.content))
}
export function gitReader(auth,emit,signal){
 if(!auth)return inspector((url,o)=>fetch(url,{...o,signal:AbortSignal.any([signal,o.signal])}),emit)
 const gh=exe('gh')
 if(!gh)throw Error('Falta GitHub CLI.')
 return inspector(async(url)=>{
 const u=new URL(url)
 let endpoint=u.pathname+u.search,raw=false
 if(u.hostname==='raw.githubusercontent.com'){
 const [,owner,repo,sha,...parts]=u.pathname.split('/')
 endpoint='/repos/'+owner+'/'+repo+'/contents/'+parts.join('/')+'?ref='+sha
 raw=true
 }else if(u.hostname!=='api.github.com')throw Error('Origen denegado')
 if(!endpoint.startsWith('/repos/'))throw Error('Para repositorios privados, pega la URL del repositorio.')
 try{
 const {stdout}=await exec(gh,['api','--hostname','github.com','--method','GET',endpoint,...(raw?['-H','Accept: application/vnd.github.raw+json']:[])],{windowsHide:true,signal,timeout:30000,maxBuffer:12500000,env:{...process.env,GH_PROMPT_DISABLED:'1',GH_DEBUG:''}})
 return new Response(stdout)
 }catch{return new Response('',{status:404})}
 },emit)
}
export function writeJSON(file,obj){
 const temp=file+'.'+randomUUID()+'.tmp'
 fs.writeFileSync(temp,JSON.stringify(obj),{flag:'wx'})
 fs.renameSync(temp,file)
}
export function archive(base){
 const folder=path.join(base,'chats')
 fs.mkdirSync(folder,{recursive:true})
 function dest(id){if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Chat no válido');return path.join(folder,id+'.json')}
 return {
 list(closed=false){return fs.readdirSync(folder).filter(n=>(closed?/^[a-f0-9-]{36}\.json\.archived$/:/^[a-f0-9-]{36}\.json$/).test(n)).flatMap(n=>{try{const {title,id,time,kind}=JSON.parse(fs.readFileSync(path.join(folder,n)));return [{id:n.slice(0,36),time,title,kind}]}catch{return []}}).sort((a,b)=>b.time-a.time)},
 read(id){return JSON.parse(fs.readFileSync(dest(id),'utf8'))},
 save({id,title,items,profile,size,repo,dir,privateRepo,focus,restricted,kind}){
 const row={id,title:String(title).slice(0,90),items,profile,size,repo,dir,privateRepo,focus,restricted,kind,time:Date.now()}
 writeJSON(dest(id),row);return {id}
 },
 restore(id){const file=dest(id);if(fs.existsSync(file))throw Error('Ya existe un chat activo con este identificador.');fs.renameSync(file+'.archived',file);return {}},
 remove(id){if(fs.existsSync(dest(id)+'.archived'))throw Error('El chat ya está archivado.');fs.renameSync(dest(id),dest(id)+'.archived');return {}}
 }
}
export async function update(emit){
 const {install}=await import('./setup.mjs')
 const errors=[]
 for(const spec of [['ollama','ollama/ollama',/^ollama-windows-amd64\.zip$/],['gh','cli/cli',/^gh_[\d.]+_windows_amd64\.zip$/],['rg','BurntSushi/ripgrep',/^ripgrep-[\d.]+-x86_64-pc-windows-msvc\.zip$/]]){
 emit('Comprobando '+spec[0]+' en GitHub')
 try{const before=exe(spec[0]);await install(...spec,emit);emit(spec[0]+(before===exe(spec[0])?' · sin cambios':' · instalado'))}catch{errors.push(spec[0]);emit('No se pudo actualizar '+spec[0])}
 }
 return {answer:errors.length?'Sin actualizar: '+errors.join(', '):'Componentes revisados. Reinicia Windows para cargar una nueva versión de Ollama si se ha actualizado.'}
}
