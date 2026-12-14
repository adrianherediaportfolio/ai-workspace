const fs=require('node:fs'),path=require('node:path')
process.chdir(__dirname)
function active(){
 if(!fs.existsSync('data/instance.json'))return false
 try{const id=JSON.parse(fs.readFileSync('data/instance.json')).pid;process.kill(id,0);return true}
 catch(e){return e.code!=='ESRCH'}
}
if(active()){console.error('Cierra primero el servidor de AI Workspace.');process.exitCode=1}
else{
 const file=path.join('data','versions','state.json')
 if(fs.existsSync(file))fs.renameSync(file,file+'.backup-'+Date.now())
 console.log('Interfaz original restaurada. Conversaciones y preferencias conservadas.')
}
