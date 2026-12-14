import fs from 'node:fs'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {exe,root} from './runtime.mjs'
import {validate} from './changes.mjs'
const repo='adrianherediaportfolio/ai-workspace',api='https://api.github.com/repos/'+repo
const ui=['index.html','ui.js','style.css']
export const blob=b=>createHash('sha1').update('blob '+Buffer.byteLength(b)+'\0').update(b).digest('hex')
const headers={'User-Agent':'AI-Workspace/0.0.7'}
async function read(url){
 const r=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(30000)})
 if(!r.ok)throw Error('GitHub · HTTP '+r.status+'. Comprueba la conexión o la cuota.')
 return r
}
async function upstream(){
 const head=await (await read(api+'/commits/main')).json()
 if(!/^[a-f0-9]{40}$/.test(head.sha))throw Error('Revisión no válida.')
 const {tree,truncated}=await (await read(api+'/git/trees/'+head.sha)).json()
 if(truncated)throw Error('Índice incompleto.')
 return {sha:head.sha,base:head.commit.tree.sha,files:new Map(tree.filter(f=>f.type==='blob'&&f.mode==='100644'&&f.size<500000).map(f=>[f.path,f.sha]))}
}
async function gh(endpoint,body){
 const file=exe('gh')
 if(!file)throw Error('Instala GitHub CLI en Actualizar componentes.')
 return new Promise((resolve,reject)=>{
  const args=['api','--hostname','github.com',endpoint,...(body?['--method','POST','--input','-']:[])]
  const proc=spawn(file,args,{windowsHide:true,timeout:45000,env:{...process.env,GH_PROMPT_DISABLED:'1',GH_DEBUG:''}})
  let out=''
  proc.stdout.on('data',b=>out+=b);proc.stderr.resume()
  proc.on('error',reject);proc.stdin.on('error',()=>{})
  proc.on('close',n=>{
   try{if(!n)return resolve(JSON.parse(out))}catch{}
   reject(Error('GitHub CLI no pudo completar '+endpoint+'. Comprueba tu sesión y permisos en Conectar-GitHub.cmd.'))
  })
  proc.stdin.end(body?JSON.stringify(body):'')
 })
}
export function localChanges(versions,dir=root){
 const status=versions.status()
 if(status.trial||status.version==='base')throw Error('Confirma primero una automejora con Conservar versión.')
 const before={},after={},diff=[]
 for(const name of ui){
  before[name]=fs.readFileSync(path.join(dir,name),'utf8')
  after[name]=fs.readFileSync(versions.file(name),'utf8')
  if(before[name]===after[name])continue
  if(/github_pat_|gh[pousr]_[\w]{20,}|sk-[\w-]{16,}|BEGIN .*PRIVATE KEY|C:\\Users\\|#[a-f0-9]{64}\b/i.test(after[name]))throw Error('Posible información privada en '+name+'. Revisa la automejora.')
  const a=before[name].split('\n'),b=after[name].split('\n')
  let i=0,j=0
  while(i<a.length&&a[i]===b[i])i++
  while(j<a.length-i&&j<b.length-i&&a[a.length-1-j]===b[b.length-1-j])j++
  diff.push({name,content:after[name],original:blob(before[name]),preview:[name+' · línea '+(i+1),...a.slice(i,a.length-j).map(l=>'- '+l),...b.slice(i,b.length-j).map(l=>'+ '+l)].join('\n')})
 }
 validate(before,after)
 if(!diff.length)throw Error('No hay cambios que publicar.')
 return diff
}
export async function publish(changes,confirm,remote=upstream,send=gh){
 const state=await remote(),prefix='repos/'+repo+'/'
 if(changes.some(f=>!ui.includes(f.name)||state.files.get(f.name)!==f.original))throw Error('La interfaz en main ha cambiado. Revisa las diferencias antes de publicar.')
 const branch='automejora/'+randomUUID()
 if(!await confirm('Crear PR pública','Publicar en '+repo+' desde '+branch+' hacia main',changes.map(c=>c.name).join(', ')+'\nSe enviarán los archivos completos revisados. La PR quedará en borrador, sin fusionar.'))return {message:'Cancelado.'}
 const {sha:tree}=await send(prefix+'git/trees',{base_tree:state.base,tree:changes.map(f=>({path:f.name,type:'blob',mode:'100644',content:f.content}))})
 const title='Automejora de interfaz · '+changes.map(f=>f.name).join(', ')
 const {sha}=await send(prefix+'git/commits',{tree,message:title,parents:[state.sha]})
 await send(prefix+'git/refs',{ref:'refs/heads/'+branch,sha})
 try{
  const result=await send(prefix+'pulls',{base:'main',head:branch,draft:true,title,body:'Cambio local de interfaz. Revisar el diff y probar antes de fusionar. No se ha habilitado la fusión automática.'})
  return {message:'PR en borrador creada.',url:result.html_url}
 }catch{throw Error('Rama creada. Completa la PR en https://github.com/'+repo+'/compare/main...'+branch)}
}
export async function updateApp(versions,confirm,remote=upstream,dir=root,fetchFile=async url=>Buffer.from(await (await read(url)).arrayBuffer())){
 const state=await remote()
 const manifest=path.join(dir,'data','installed.json')
 if(!fs.existsSync(manifest))throw Error('Instala la edición de escritorio para actualizar.')
 const installed=JSON.parse(fs.readFileSync(manifest,'utf8'))
 const current=versions.status()
 if(current.trial)throw Error('Termina primero la prueba de interfaz.')
 const reset=current.version!=='base'
 const edits=[]
 const valid=name=>name==='package.json'||/^[a-zA-Z0-9_-][\w.-]*\.(?:mjs|cjs|js|css|html|cmd|vbs)$/.test(name)
 const names=[...new Set([...Object.keys(installed),...[...state.files.keys()].filter(valid)])]
 for(const name of names){
  if(!valid(name)||!state.files.has(name))throw Error('Esta versión necesita un instalador nuevo.')
  const target=path.join(dir,name)
  if(fs.existsSync(target)){
   const st=fs.lstatSync(target)
   if(!st.isFile()||st.nlink!==1||blob(fs.readFileSync(target))!==installed[name])throw Error('Cambio local detectado en '+name)
  }else if(installed[name])throw Error('Falta '+name)
  if(state.files.get(name)!==installed[name])edits.push(name)
 }
 if(!edits.length)return {message:'Ya tienes el código de main · '+state.sha.slice(0,8)}
 if(reset&&ui.some(f=>blob(fs.readFileSync(versions.file(f)))!==state.files.get(f)&&state.files.get(f)!==installed[f]))throw Error('Hay cambios de interfaz incompatibles. Conserva tu propuesta en GitHub y restaura la interfaz antes de actualizar.')
 if(reset&&ui.some(f=>blob(fs.readFileSync(versions.file(f)))!==state.files.get(f))&&edits.some(f=>ui.includes(f)))throw Error('Hay una automejora sin integrar. Envía la PR antes de actualizar la interfaz.')
 if(!await confirm('Actualizar y reiniciar',repo+' · main · '+state.sha.slice(0,12),'Se instalará código de GitHub. Guarda tus borradores antes de continuar.\n'+edits.join(', ')))return {message:'Cancelado.'}
 const payload={}
 for(const name of edits){
  const b=await fetchFile('https://raw.githubusercontent.com/'+repo+'/'+state.sha+'/'+name)
  if(blob(b)!==state.files.get(name))throw Error('La huella no coincide en '+name)
  payload[name]=b
 }
 const backup=fs.mkdtempSync(path.join(dir,'backup-github-'))
 fs.copyFileSync(manifest,path.join(backup,'installed.json'))
 const saved=[]
 try{
  for(const name of edits){
   const target=path.join(dir,name)
   if(installed[name]){
    if(blob(fs.readFileSync(target))!==installed[name])throw Error('El archivo cambió durante la descarga.')
    fs.copyFileSync(target,path.join(backup,name))
   }else if(fs.existsSync(target))throw Error('Ya existe '+name)
   saved.push(name)
   fs.writeFileSync(target,payload[name])
   installed[name]=state.files.get(name)
  }
  fs.writeFileSync(manifest,JSON.stringify(installed))
  if(reset&&edits.some(f=>ui.includes(f)))fs.renameSync(path.join(dir,'data','versions','state.json'),path.join(backup,'state.json'))
 }catch(e){
  for(const n of saved){
   const old=path.join(backup,n),dest=path.join(dir,n)
   if(fs.existsSync(old))fs.copyFileSync(old,dest)
   else if(fs.existsSync(dest))fs.unlinkSync(dest)
  }
  fs.copyFileSync(path.join(backup,'installed.json'),manifest)
  throw e
 }
 return {restart:true,message:'Actualizado a '+state.sha.slice(0,8)}
}
