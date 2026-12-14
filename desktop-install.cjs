const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),cp=require('node:child_process')
const ps=(source,env)=>cp.execFileSync(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';"+source],{windowsHide:true,env:{...process.env,...env},stdio:'pipe'})
async function runtime(){
 const home=path.join(process.env.LOCALAPPDATA,'AIWorkspaceDesktop')
 fs.mkdirSync(home,{recursive:true})
 const current=path.join(home,'runtime','electron.exe')
 if(fs.existsSync(current))return current
 console.log('Descargando el motor de escritorio oficial de Electron...')
 const request=async url=>{
  const r=await fetch(url,{headers:{'User-Agent':'AI-Workspace-Desktop'},signal:AbortSignal.timeout(600000)})
  if(!r.ok||!r.url.startsWith('https://'))throw Error('Descarga de Electron fallida. HTTP '+r.status)
  return r
 }
 const release=await (await request('https://api.github.com/repos/electron/electron/releases/latest')).json()
 const tag=release.tag_name
 if(!/^v\d+\.\d+\.\d+$/.test(tag))throw Error('Version de Electron desconocida.')
 const name='electron-'+tag+'-win32-x64.zip'
 const url='https://github.com/electron/electron/releases/download/'+tag+'/'
 const hashes=await (await request(url+'SHASUMS256.txt')).text()
 const hash=hashes.split(/\r?\n/).find(l=>l.trim().split(/\s+\*?/)[1]===name)?.slice(0,64)
 const digest=release.assets.find(a=>a.name===name)?.digest
 if(!hash||digest&&digest!=='sha256:'+hash)throw Error('Falta la suma de control de Electron.')
 const bytes=Buffer.from(await (await request(url+name)).arrayBuffer())
 if(crypto.createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Descarga de Electron danada.')
 console.log('Verificando e instalando Electron '+tag+'...')
 const tmp=fs.mkdtempSync(path.join(home,'setup-')),zip=path.join(tmp,'runtime.zip'),out=path.join(tmp,'unpacked')
 fs.writeFileSync(zip,bytes)
 ps("Expand-Archive -LiteralPath $env:AWZIP -DestinationPath $env:AWOUT; if((Get-AuthenticodeSignature -LiteralPath (Join-Path $env:AWOUT 'electron.exe')).Status -notin @('Valid','NotSigned')){throw 'Firma de Electron no valida'}",{AWZIP:zip,AWOUT:out})
 for(let i=0;;i++){
  try{fs.renameSync(out,path.dirname(current));break}catch(e){
   if(!['EBUSY','EACCES','EPERM'].includes(e.code)||i>=8)throw e
   Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,250)
  }
 }
 fs.unlinkSync(zip)
 return current
}
async function desktop(root,run=true,allow=null){
 const binary=await runtime()
 const names=fs.readdirSync(root).filter(n=>n==="package.json"||/^[a-zA-Z0-9_-][\w.-]*\.(?:mjs|cjs|js|css|html|cmd|vbs)$/.test(n)&&!/^AI-Workspace-|^validar\.mjs$/i.test(n))
 const data=path.join(root,'data')
 fs.mkdirSync(data,{recursive:true})
 const marker=path.join(data,'installed.json')
 if(!fs.existsSync(marker)){
  const files={}
  for(const name of allow||names){
   const b=fs.readFileSync(path.join(root,name))
   files[name]=crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex')
  }
  fs.writeFileSync(marker,JSON.stringify(files))
 }
 const entry=root
 const node=path.join(process.env.ProgramFiles,'nodejs','node.exe')
 if(!fs.existsSync(node))throw Error('Instala Node.js 24 en Program Files.')
 ps("$s=New-Object -ComObject WScript.Shell;$ln=$s.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'AI Workspace.lnk'));$ln.TargetPath=$env:AWBIN;$ln.Arguments=([string][char]34)+$env:AWENTRY+[char]34;$ln.WorkingDirectory=$env:AWROOT;$ln.IconLocation=$env:AWBIN+',0';$ln.Save()",{AWBIN:binary,AWENTRY:entry,AWROOT:root})
 if(run)await new Promise((resolve,reject)=>{
  const child=cp.spawn(binary,[entry],{cwd:root,detached:true,stdio:'ignore'})
  child.once('error',e=>reject(Error('Windows no pudo iniciar Electron ('+e.code+'). Comprueba el aviso del sistema.')))
  child.once('spawn',()=>{child.unref();resolve()})
 })
}
if(require.main===module)desktop(__dirname).catch(e=>{console.error(e.message.split('\n')[0]);process.exitCode=1})
module.exports={desktop,runtime}

