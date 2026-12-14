const {app,BrowserWindow,dialog,shell,session}=require('electron')
const {spawn}=require('node:child_process')
const path=require('node:path')
let win,child,closing=false,relaunch=false,opened=false
if(!app.requestSingleInstanceLock())app.quit()
else{
 app.on('second-instance',()=>{if(win){win.restore();win.show();win.focus()}})
 app.whenReady().then(start).catch(fatal)
}
function fatal(e){
 dialog.showErrorBox('AI Workspace',e.message)
 closing=true;child?.kill();app.quit()
}
function start(){
 session.defaultSession.setPermissionRequestHandler((wc,p,cb)=>cb(false))
 session.defaultSession.setPermissionCheckHandler(()=>false)
 win=new BrowserWindow({title:'AI Workspace',width:1260,height:850,minWidth:720,minHeight:560,backgroundColor:'#131519',autoHideMenuBar:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}})
 win.removeMenu()
 win.on('page-title-updated',e=>e.preventDefault())
 const wc=win.webContents
 wc.setWindowOpenHandler(({url})=>{
  if(/^https:\/\//i.test(url))shell.openExternal(url).catch(()=>{})
  return {action:'deny'}
 })
 wc.on('will-navigate',e=>e.preventDefault())
 wc.on('will-attach-webview',e=>e.preventDefault())
 win.on('close',e=>{
  if(closing)return
  e.preventDefault()
  if(!opened){closing=true;child.kill();app.quit();return}
  child.send({action:'close'})
 })
 child=spawn(path.join(process.env.ProgramFiles,'nodejs','node.exe'),['app.mjs','--desktop'],{cwd:__dirname,windowsHide:true,stdio:['ignore','ignore','ignore','ipc']})
 child.on('error',fatal)
 child.on('message',async msg=>{
  if(!opened&&msg.url&&/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/#[a-f0-9]{64}$/.test(msg.url)&&Number(msg.url.split(':')[2].split('/')[0])<=65535){
   opened=true
   try{await win.loadURL(msg.url)}catch(e){if(!closing)fatal(e)}
  }
  if(msg.editNvidia){
   const editor=spawn(path.join(process.env.SystemRoot,'System32','notepad.exe'),[path.join(require('node:os').homedir(),'.config','nvidia','agent.env')],{stdio:'ignore',detached:true})
   editor.on('error',()=>dialog.showErrorBox('NVIDIA','No se pudo abrir el Bloc de notas.'));editor.unref()
  }
  if(msg.busy)dialog.showMessageBox(win,{message:'Espera a que terminen las tareas o detenlas antes de salir.'})
  if(msg.restart)relaunch=true
  if(msg.confirm){
   const {response}=await dialog.showMessageBox(win,{type:'question',buttons:['Cancelar',msg.confirm],cancelId:0,defaultId:0,message:msg.title,detail:msg.detail})
   if(child.connected)child.send({decision:msg.id,accepted:response===1})
  }
 })
 child.on('exit',code=>{
  closing=true
  if(!opened||code)dialog.showErrorBox('AI Workspace','No se pudo mantener el servidor local de escritorio. Comprueba la instalación de Node.js.')
  if(relaunch)app.relaunch()
  app.quit()
 })
}
