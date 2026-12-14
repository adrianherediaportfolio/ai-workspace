import fs from 'node:fs'
import path from 'node:path'
import {cmd,exe} from './runtime.mjs'
const deny=/^(\.|node_modules$|build$|dist$|target$|vendor$|out$|bin$|obj$|coverage$|con$|prn$|aux$|nul$|com\d$|lpt\d$)|[. ]$|[:*?"<>|]|\.env$|secret|credential|password|token|keychain|^id_rsa|\.pem$|\.key$|\.pfx$|\.jks$|\.keystore$|^local.properties$|^gradle.properties$/i
export const tools=['list','read','search','status','write'].map(name=>({type:'function',function:{name,description:({list:'List one directory. Empty path for root.',read:'Read a UTF8 file',search:'Find literal text in this project with ripgrep',status:'Git status',write:'Propose complete UTF8 source file for human approval'})[name],parameters:{type:'object',properties:{path:{type:'string'},text:{type:'string'}},required:name==='write'?['path','text']:name==='read'?['path']:name==='search'?['text']:[]}}}))
export function project(dir){
 if(!/^[A-Za-z]:[\\/]/.test(dir)||dir.length<5)throw Error('Selecciona una carpeta local')
 const root=fs.realpathSync.native(dir)
 if(!/^[A-Za-z]:\\/.test(root)||!fs.statSync(root).isDirectory())throw Error('Carpeta no válida')
 function locate(file){
 let p=root
 for(let part of file.split(/[\\/]/)){
 if(!part||deny.test(part))throw Error('Ruta restringida')
 p=path.join(p,part)
 if(fs.existsSync(p)){
 let st=fs.lstatSync(p)
 if(st.isSymbolicLink()||st.isFile()&&st.nlink!==1||fs.realpathSync.native(p).toLowerCase()!==p.toLowerCase())throw Error('Enlace bloqueado')
 }
 }
 return p
 }
 function run(name,{path:file='',text=''}={}){
 if(name==='list')return fs.readdirSync(file?locate(file):root,{withFileTypes:true}).filter(f=>!deny.test(f.name)&&!f.isSymbolicLink()).map(f=>f.name+(f.isDirectory()?'/':'')).slice(0,120).join('\n')
 if(name==='status')return cmd('git',['-c','core.fsmonitor=false','--no-optional-locks','status','--short'],{cwd:root,timeout:6000}).slice(0,1500)
 if(name==='search'){
 if(!exe('rg')||!text)throw Error('Sin ripgrep o texto')
 try{return cmd(exe('rg'),['--no-config','--no-follow','-n','-F','-m','3','--max-columns','220','--max-filesize','256K','-g','!{build,dist,node_modules,target,vendor,bin,obj,coverage}/**','-g','!**/*{secret,credential,token,password}*','-g','!*.{env,pem,key,jks,pfx,keystore}','-g','!local.properties','-g','!gradle.properties','--',text,'.'],{cwd:root,timeout:6000}).slice(0,1600)}catch{return 'Sin resultados o búsqueda incompleta'}
 }
 const p=locate(file)
 if(name==='read'&&fs.statSync(p).size<262144){const data=fs.readFileSync(p,'utf8');return data.length>2600?data.slice(0,2600)+' [TRUNCADO]':data}
 throw Error('Operación no disponible')
 }
 function proposal({path:file,text}){
 if(typeof text!=='string'||text.length>30000||!/\.(py|dart|java|ts|js|mjs|cs|md|css|html|kt|rs|go|txt)$/i.test(file))throw Error('Formato no admitido')
 const p=locate(file),exists=fs.existsSync(p)
 if(exists&&fs.statSync(p).size>50000)throw Error('Archivo grande')
 const before=exists?fs.readFileSync(p,'utf8'):null
 let done=false
 return {file,text,before,apply(){
 if(done||locate(file)!==p||exists&&fs.readFileSync(p,'utf8')!==before)throw Error('Propuesta caducada')
 done=true
 if(exists)fs.copyFileSync(p,p+'.ai-'+Date.now()+'.bak',fs.constants.COPYFILE_EXCL)
 fs.writeFileSync(p,text,{flag:exists?'w':'wx'})
 }}
 }
 return {run,proposal}
}

