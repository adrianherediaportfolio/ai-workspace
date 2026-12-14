const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
function prepare(home=os.homedir(),src=__dirname){
 const base=path.join(home,'AI-Workspace'),old=path.join(base,'AI-Workspace-2-Portable')
 const dest=path.join(base,'AI-Workspace-Desktop')
 if(!fs.existsSync(path.join(old,'app.mjs')))throw Error('No se encuentra la instalación portátil anterior.')
 const instance=path.join(old,'data','instance.json')
 if(fs.existsSync(instance)){
  const {pid}=JSON.parse(fs.readFileSync(instance,'utf8'))
  if(!Number.isSafeInteger(pid)||pid<=0)throw Error('Estado del servidor desconocido.')
  let active=true
  try{process.kill(pid,0)}catch(e){if(e.code==='ESRCH')active=false}
  if(active)throw Error('Pulsa Cerrar servidor en la aplicación anterior. Si ya no puedes abrirla, guarda tu trabajo y reinicia Windows antes de repetir.')
 }
 if(fs.existsSync(dest)){
  if(!fs.existsSync(path.join(dest,'data','migration-complete'))||!fs.existsSync(path.join(dest,'desktop.cjs')))throw Error('La carpeta de destino ya existe. No se ha modificado.')
  return dest
 }
 const tmp=dest
 fs.mkdirSync(dest)
 const copy=(from,to)=>{
  const stat=fs.lstatSync(from)
  if(!stat.isFile()||stat.isSymbolicLink())throw Error('Archivo especial no admitido.')
  fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL)
 }
 for(const name of fs.readdirSync(src)){
  if(name==='package.json'||/^[\w.-]+\.(?:mjs|cjs|js|css|html|cmd|vbs)$/.test(name)&&!/^AI-Workspace-/i.test(name))
   copy(path.join(src,name),path.join(tmp,name))
 }
 const data=path.join(tmp,'data'),chats=path.join(old,'data','chats')
 fs.mkdirSync(path.join(data,'chats'),{recursive:true})
 if(fs.existsSync(chats))for(const name of fs.readdirSync(chats)){
  if(/^[a-f0-9-]{36}\.json(?:\.archived)?$/i.test(name))copy(path.join(chats,name),path.join(data,'chats',name))
 }
 const prefs=path.join(old,'data','preferences.json')
 if(fs.existsSync(prefs))copy(prefs,path.join(data,'preferences.json'))
 for(const tool of ['ollama','gh','rg']){
  const name=tool+'.path',ptr=path.join(old,name)
  if(!fs.existsSync(ptr))continue
  const file=fs.readFileSync(ptr,'utf8').trim()
  if(!path.isAbsolute(file)||!fs.existsSync(file))continue
  const target=fs.realpathSync.native(file)
  if(path.basename(target).toLowerCase()===tool+'.exe'&&[old,path.join(base,'AI-Workspace'),base].some(d=>target.toLowerCase().startsWith(path.join(d,'bin').toLowerCase()+path.sep)))fs.writeFileSync(path.join(tmp,name),target)
 }
 fs.writeFileSync(path.join(data,'migration-complete'),'0.0.1')
 return dest
}
if(require.main===module){
 Promise.resolve().then(()=>{
  const root=prepare()
  console.log('Carpeta de escritorio preparada en',root)
  return require('./desktop-install.cjs').desktop(root)
 }).catch(e=>{console.error(e.message.split('\n')[0],e.cause?.code||'');process.exitCode=1})
}
module.exports={prepare}
