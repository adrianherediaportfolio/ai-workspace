import {nemotron,discover,localKey} from './nvidia.mjs'
import {compact,local,coder} from './router.mjs'

// Provider addresses, prices and model IDs are never supplied by a chat or by a model.
const catalog=[
 ['openrouter','OpenRouter','https://openrouter.ai/api/v1/chat/completions','https://openrouter.ai/keys',['z-ai/glm-5.3:free','openrouter/free']],
 ['gemini','Google AI Studio','https://generativelanguage.googleapis.com/v1beta/openai/chat/completions','https://aistudio.google.com/apikey',['gemini-3.8-flash']],
 ['nvidia','NVIDIA NIM','https://integrate.api.nvidia.com/v1/chat/completions','https://build.nvidia.com/settings/api-keys',[nemotron]],
 ['groq','Groq','https://api.groq.com/openai/v1/chat/completions','https://console.groq.com/keys',['openai/gpt-oss-120b','openai/gpt-oss-20b']]
]
export function scopeFor(d){
 if(!['auto','power'].includes(d.profile)||d.action||d.custom)return ''
 if(d.selfCode)return 'code'
 if(d.dir)return 'folder'
 if(d.repo)return d.privateRepo?'private':'github'
 return d.web?'web':'chat'
}
function retryTime(value,now){
 if(!value)return 0
 if(/^\d+(\.\d+)?$/.test(value))return Math.ceil(Number(value)*1000)
 if(/^\d+(\.\d+)?(ms|s|m|h)$/.test(value))return parseFloat(value)*({ms:1,s:1000,m:60000,h:3600000})[value.match(/[a-z]+/)[0]]
 return Math.max(0,Date.parse(value)-now)||0
}
function messagesFor(messages,format){
 const result=messages.map(m=>{
  if(m.role==='tool')return {role:'tool',content:m.content,tool_call_id:m.tool_call_id}
  const out={role:m.role,content:m.content}
  if(m.tool_calls)out.tool_calls=m.tool_calls.map(t=>({id:t.id,type:'function',function:{name:t.function.name,arguments:JSON.stringify(t.function.arguments)}}))
  return out
 })
 if(format)result[0].content+='\nFormato JSON obligatorio, sin Markdown. Esquema: '+JSON.stringify(format)
 return result
}
function normalize(data,tools,format){
 const choice=data.choices?.[0],m=choice?.message
 if(!m||data.error||!['stop','tool_calls'].includes(choice.finish_reason))throw Error()
 const text=typeof m.content==='string'?m.content.trim():''
 if(format){
  const obj=JSON.parse(text)
  if(!Array.isArray(obj.edits)||obj.edits.length&&obj.edits.every(e=>!e.find||e.find===e.insert)||typeof obj.summary!=='string')throw Error()
 }
 const calls=(m.tool_calls||[]).map((t,i)=>{
  const name=t.function.name
  if(!tools.some(x=>x.function.name===name))throw Error()
  const args=typeof t.function.arguments==='string'?JSON.parse(t.function.arguments):t.function.arguments
  if(!args||typeof args!=='object'||Array.isArray(args))throw Error()
  return {id:t.id||'call_'+i,type:'function',function:{name,arguments:args}}
 })
 if(!text&&!calls.length)throw Error()
 return {role:'assistant',content:text,...(calls.length?{tool_calls:calls}:{})}
}
const number=v=>Number.isSafeInteger(v)&&v>=0?v:0
export function providers(send=fetch,now=Date.now,loadKey=localKey){
 const entries=catalog.map(([id,name,url,link,models])=>({id,name,url,link,models,key:'',calls:0,tokens:0,status:'Sin configurar',until:0,remaining:null,controller:new AbortController()}))
 function list(){
  return entries.map(({id,name,link,models,key,calls,tokens,status,until,remaining})=>({id,name,link,models:[...models],connected:!!key&&status.startsWith('Conectado')&&until<=now(),configured:!!key,calls,tokens,status:until&&until<=now()?'Lista para reintentar':status,wait:Math.max(0,Math.ceil((until-now())/1000)),remaining}))
 }
 function configure({id,secret,freeOnly,remove}){
  const p=entries.find(x=>x.id===id)
  if(!p)throw Error('Proveedor desconocido.')
  if(!remove&&id==='nvidia'){
   if(secret!==undefined||freeOnly!==true)throw Error('Configura NVIDIA desde el archivo local y confirma el plan gratuito.')
   secret=loadKey()
   p.models=[nemotron]
  }
  if(!remove&&(freeOnly!==true||typeof secret!=='string'||!/^[!-~]{8,512}$/.test(secret)))throw Error('Introduce una clave válida y confirma que la cuenta no tiene facturación.')
  p.controller.abort()
  Object.assign(p,{controller:new AbortController(),key:remove?'':secret,calls:0,tokens:0,remaining:null,status:remove?'Sin configurar':'Configurado · falta probar',until:0})
  return list()
 }
 async function request(p,model,opts){
  const {notify=()=>{},signal,tools=[],format,ctx=8192}=opts
  const controller=p.controller
  const body={model,messages:messagesFor(compact(opts.messages,Math.floor(ctx*1.65)),format),stream:false,max_tokens:opts.test?512:opts.mode==='power'||format?4096:3000}
  if(tools.length)body.tools=tools
  if(format&&p.id!=='nvidia')body.response_format={type:'json_object'}
  if(p.id==='openrouter')body.provider={data_collection:'deny',require_parameters:true,max_price:{prompt:0,completion:0,request:0}}
  if(p.id==='groq')body.reasoning_effort='low'
  const label=p.name+' · '+model
  notify({text:'Consultando '+label,model:label,queued:false,ctx})
  p.calls++
  let r
  try{
   r=await send(p.url,{method:'POST',headers:{Authorization:'Bearer '+p.key,'Content-Type':'application/json'},redirect:'error',body:JSON.stringify(body),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(opts.test?20000:60000),...(signal?[signal]:[])])})
   signal?.throwIfAborted();controller.signal.throwIfAborted()
   const left=r.headers.get('x-ratelimit-remaining-requests')
   p.remaining=left!=null&&/^\d+$/.test(left)?Number(left):null
   if(!r.ok)throw Error()
   const data=await r.json()
   signal?.throwIfAborted();controller.signal.throwIfAborted()
   const used=number(data.usage?.prompt_tokens),output=number(data.usage?.completion_tokens)
   p.tokens+=used+output
   if(data.usage?.cost>0){p.key='';p.status='Coste comunicado. Desconectado.';controller.abort();notify({text:p.name+' desconectado por coste informado'});return null}
   const message=normalize(data,tools,format)
   const actual=p.id==='openrouter'&&/^[\w.\/:-]{1,120}$/.test(data.model)?p.name+' · '+data.model:label
   p.until=0;p.status='Conectado · '+actual
   notify({text:'Respuesta de '+actual,model:actual,used,output,ctx})
   return {message,model:actual,errors:[]}
  }catch{
   signal?.throwIfAborted()
   if(controller.signal.aborted)return null
   const status=r?.status
   const delay=retryTime(r?.headers.get('retry-after'),now())||(status===429?retryTime(r.headers.get('x-ratelimit-reset-requests'),now()):0)
   const auth=[401,402,403].includes(status)
   p.status=status===410?'HTTP 410 · modelo retirado. Pulsa Probar para actualizar el catálogo':status===404?'HTTP 404 · modelo no disponible':auth?'Revisa la clave o el plan':status===429?'Cuota temporal agotada':r?.ok?'Respuesta incompleta o inválida':status?'HTTP '+status:'Sin conexión o tiempo agotado'
   if(status===410&&p.id==='nvidia')p.models=p.models.filter(m=>m!==model)
   if(auth||status===429||!r||status>=500||delay)p.until=now()+(delay||(auth?300000:status===429?60000:15000))
   notify({text:label+' · '+p.status+(p.until>now()?' · reintento en '+Math.ceil((p.until-now())/1000)+' s':'')})
   return null
  }
 }
 async function remote(opts,only=''){
  for(const p of entries){
   if(!p.key||only&&only!==p.id)continue
   const generation=p.controller
   if(p.until>now()){opts.notify?.({text:p.name+' en pausa · '+Math.ceil((p.until-now())/1000)+' s'});continue}
   if(p.id==='nvidia'&&(opts.test||!p.models.length)){
    opts.signal?.throwIfAborted()
    const available=await discover(send,p.key,generation.signal).catch(()=>[])
    if(generation.signal.aborted)continue
    if(available.length)p.models=available
    else if(opts.test)p.models=[nemotron]
   }
   for(const model of p.models){
    opts.signal?.throwIfAborted()
    if(generation.signal.aborted||p.until>now())break
    const result=await request(p,model,opts)
    if(result)return result
    if(p.id==='nvidia'&&!p.models.length&&!generation.signal.aborted){
     p.status='HTTP 410 · modelo retirado. Prueba de nuevo para revisar el catálogo.'
     p.until=now()+60000
    }
   }
  }
  return null
 }
 async function test(id){
  if(!entries.some(p=>p.id===id&&p.key))throw Error('Conecta primero el proveedor.')
  await remote({test:true,messages:[{role:'system',content:'Respond briefly.'},{role:'user',content:'Reply OK.'}]},id)
  return list()
 }
 return {configure,list,test,remote}
}
export function localMode(d,complex){
 if(d.profile==='auto'&&d.selfCode)return 'local'
 if(d.profile==='auto'&&!complex&&d.prompt.length<=100&&!d.selfCode)return 'save'
 return d.profile
}
export function dispatch(pool,d,ask,notify,signal,complex){
 const scope=scopeFor(d)
 const enabled=!!scope&&scope===d.share&&pool.list().some(p=>p.configured)
 const cloudFirst=enabled&&(complex||d.profile==='power'||scope!=='chat')
 return async opts=>{
  const options={...opts,notify,signal,complex,key:null,mode:localMode(d,complex)}
  if(cloudFirst){
   const response=await pool.remote(options)
   if(response)return response
   notify({text:'Sin respuesta válida de la nube · pasando a Ollama'})
  }
  return ask(options)
 }
}

export async function installCoder(notify,signal,send=fetch){
 const r=await send(local+'/api/pull',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:coder,stream:true}),redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(1800000)])})
 if(!r.ok)throw Error('Ollama no pudo descargar Qwen Coder.')
 let buf='',last='',done=false
 function progress(line){
  if(!line.trim())return
  const p=JSON.parse(line)
  if(p.error)throw Error('Descarga interrumpida. Comprueba Internet y el espacio disponible.')
  done=p.status==='success'
  const text=p.total?'Descargando capa · '+Math.floor(100*(p.completed||0)/p.total)+' %':p.status==='verifying sha256 digest'?'Comprobando descarga':'Preparando Qwen Coder 7B'
  if(text!==last){last=text;notify({text})}
 }
 for await(const chunk of r.body.pipeThrough(new TextDecoderStream())){
  const lines=(buf+chunk).split('\n');buf=lines.pop()
  for(const line of lines)progress(line)
 }
 progress(buf)
 if(!done)throw Error('Ollama no confirmó la descarga.')
 return {answer:'Qwen Coder 7B está disponible en el selector de modelos.'}
}

