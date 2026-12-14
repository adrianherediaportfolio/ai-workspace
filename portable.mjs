import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
const folder=import.meta.dirname
process.chdir(folder)
const old=path.join(os.homedir(),'AI-Workspace')
for(const name of ['ollama','gh','rg']){
 if(fs.existsSync(name+'.path'))continue
 for(const dir of [path.join(old,'AI-Workspace'),old]){
 const ptr=path.join(dir,name+'.path')
 if(!fs.existsSync(ptr))continue
 const target=fs.readFileSync(ptr,'utf8').trim()
 if(path.resolve(target).startsWith(path.join(dir,'bin')+path.sep)&&path.basename(target)===name+'.exe'&&fs.existsSync(target)){
 fs.copyFileSync(ptr,name+'.path',fs.constants.COPYFILE_EXCL);break
 }
 }
}
if(!fs.existsSync('ollama.path'))console.warn('Se buscará Ollama en PATH.')
if(!process.argv.includes('--check')){
 const {spawn}=await import('node:child_process')
 const child=spawn(process.execPath,['app.mjs'],{stdio:'inherit',windowsHide:true})
 child.on('exit',code=>{process.exitCode=code||0})
}
