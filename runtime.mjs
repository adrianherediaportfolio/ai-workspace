import fs from 'node:fs'
import path from 'node:path'
import {spawn,execFileSync as exec} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {local,small,big} from './router.mjs'
export const root=import.meta.dirname
process.chdir(root)
export const env={...process.env,OLLAMA_HOST:local.replace('http://',''),OLLAMA_NO_CLOUD:'1',OLLAMA_FLASH_ATTENTION:'1',OLLAMA_KV_CACHE_TYPE:'q8_0',OLLAMA_MAX_LOADED_MODELS:'1',OLLAMA_NUM_PARALLEL:'1',OLLAMA_CONTEXT_LENGTH:'8192',OLLAMA_KEEP_ALIVE:'10m'}
delete env.OPENROUTER_API_KEY
export function exe(name){
 const pinned=fallback(name)
 if(pinned&&fs.existsSync(pinned))return pinned
 if(!/^[a-z0-9-]+$/i.test(name))return null
 for(const raw of (process.env.PATH||'').split(path.delimiter)){
 const dir=raw.replaceAll('"','');if(!path.isAbsolute(dir)||dir.startsWith('\\\\')||path.resolve(dir)===root)continue
 const file=path.join(dir,name+'.exe');if(fs.existsSync(file))return file
 }
 return null
}
function fallback(name){return fs.existsSync(name+'.path')?fs.readFileSync(name+'.path','utf8').trim():null}
export function cmd(file,args,opts={}){return exec(file,args,{windowsHide:true,encoding:'utf8',env,...opts})}
export async function ready(){
 try{return !!(await(await fetch(local+'/api/version',{signal:AbortSignal.timeout(1500),redirect:'error'})).json()).version}catch{return false}
}
let starting
export function start(){return starting??=launch().finally(()=>{starting=null})}
async function launch(){
 if(await ready())return true
 if(!exe('ollama'))return false
 if(await ready())return true
 let p=spawn(exe('ollama'),['serve'],{env,detached:false,windowsHide:true,stdio:'ignore'})
 p.on('error',()=>{});p.unref()
 for(let n=0;n<40;n++){await wait(400);if(await ready())return true}
 return false
}
export async function bench(){
 if(!await start())throw Error('Ollama no disponible')
 for(const model of [small,big]){
 const t=performance.now()
 const r=await fetch(local+'/api/generate',{method:'POST',redirect:'error',body:JSON.stringify({model,prompt:'Implement binary search in Python. Code only.',think:false,stream:true,options:{num_ctx:8192,num_predict:256,temperature:0}}),signal:AbortSignal.timeout(240000)})
 if(!r.ok){console.log(model,r.status);continue}
 let buf='',first,last
 for await(const part of r.body.pipeThrough(new TextDecoderStream())){
 buf+=part
 let lines=buf.split('\n');buf=lines.pop()
 for(let line of lines.filter(Boolean)){last=JSON.parse(line);if(last.response&&!first)first=performance.now()-t}
 }
 if(!last?.eval_duration||!first){console.log(model,'sin métricas');continue}
 let result={model,fecha:new Date(),primerTokenMs:Math.round(first),tokensSegundo:+(last.eval_count*1e9/last.eval_duration).toFixed(2),ps:cmd(exe('ollama'),['ps']),gpu:cmd('nvidia-smi',['--query-gpu=name,memory.used,utilization.gpu','--format=csv'])}
 console.log(result);fs.appendFileSync('rendimiento.jsonl',JSON.stringify(result)+'\n')
 }
}

