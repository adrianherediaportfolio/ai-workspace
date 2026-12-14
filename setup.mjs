import fs from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {createHash,randomUUID} from 'node:crypto'
import path from 'node:path'
import {root,cmd,exe,start,bench} from './runtime.mjs'
import {small,big} from './router.mjs'
export async function install(name,repo,pattern,emit=()=>{}){
 const current=exe(name)
 if(current&&(!current.includes(path.sep+'bin'+path.sep+name+'-'))){console.log('Existente',current);return}
 const meta=await fetch('https://api.github.com/repos/'+repo+'/releases/latest',{signal:AbortSignal.timeout(20000)})
 if(!meta.ok)throw Error('GitHub '+meta.status)
 const rel=await meta.json(),asset=rel.assets.find(a=>pattern.test(a.name))
 if(!asset?.browser_download_url.startsWith('https://github.com/'+repo+'/releases/download/')||!/^sha256:[a-f0-9]{64}$/.test(asset.digest))throw Error('No hay ZIP verificable para '+name)
 const target=path.resolve('bin',name+'-'+asset.digest.slice(7,23))
 const ptr=name+'.path'
 if(current?.includes(path.sep+path.basename(target)+path.sep))return
 if(fs.existsSync(target))throw Error('Ya hay una descarga en '+target)
 fs.mkdirSync('bin',{recursive:true})
 const zip=path.resolve('bin',randomUUID()+'.zip')
 emit('Descargando '+asset.name+' ('+Math.ceil(asset.size/1048576)+' MB)')
 const r=await fetch(asset.browser_download_url,{signal:AbortSignal.timeout(1800000)})
 if(!r.ok)throw Error('Descarga '+r.status)
 await pipeline(r.body,fs.createWriteStream(zip,{flags:'wx'}))
 const hash=createHash('sha256')
 for await(const block of fs.createReadStream(zip))hash.update(block)
 if('sha256:'+hash.digest('hex')!==asset.digest)throw Error('SHA-256 incorrecto')
 fs.mkdirSync(target)
 cmd('tar.exe',['-xf',zip,'-C',target])
 fs.unlinkSync(zip)
 const item=fs.readdirSync(target,{recursive:true}).find(f=>path.basename(f)===name+'.exe')
 if(!item)throw Error('Ejecutable no encontrado')
 if(fs.existsSync(ptr))fs.copyFileSync(ptr,ptr+'.bak')
 fs.writeFileSync(ptr,path.join(target,item))
}
