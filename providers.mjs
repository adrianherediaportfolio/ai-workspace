import {googleRequest,googleResponse,googleFailure,networkFailure} from './gemini.mjs'
import {ultra,nemotron,discover,localKey} from './nvidia.mjs'
import {compact,local,coder,newer} from './router.mjs'

// Provider addresses, prices and model IDs are never supplied by a chat or by a model.
const catalog=[
 ['openrouter','OpenRouter','https://openrouter.ai/api/v1/chat/completions','https://openrouter.ai/keys',['z-ai/glm-5.3:free','openrouter/free']],
 ['gemini','Google AI Studio','https://generativelanguage.googleapis.com/v1beta/models/','https://aistudio.google.com/apikey',['gemini-3.8-flash','gemini-3.1-flash-lite']],
 ['nvidia','NVIDIA NIM','https://integrate.api.nvidia.com/v1/chat/completions','https://build.nvidia.com/settings/api-keys',[nemotron]],
 ['groq','Groq','https://api.groq.com/openai/v1/chat/completions','https://console.groq.com/keys',['openai/gpt-oss-120b','openai/gpt-oss-20b']]
]
export function targets(d){
 if(d.profile==='ultra')return ['nvidia']
 if(['auto','power'].includes(d.profile))return d.nvidiaOnly?['nvidia']:['nvidia','gemini','openrouter','groq']
 return catalog.some(([id])=>id===d.profile)?[...new Set([d.profile,'nvidia'])]:[]
}
export function scopeFor(d){
 if(!targets(d).length||d.action||d.custom)return ''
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
function messagesFor(messages,format,google=false){
 const result=messages.map(m=>{
  if(m.role==='tool')return {role:'tool',content:m.content,tool_call_id:m.tool_call_id}
  const out={role:m.role,content:m.content}
  if(m.tool_calls)out.tool_calls=m.tool_calls.map(t=>({...(google&&t.thoughtSignature?{thoughtSignature:t.thoughtSignature}:{}),id:t.id,type:'function',function:{name:t.function.name,arguments:JSON.stringify(t.function.arguments)}}))
  return out
 })
 if(format)result[0].content+='\nFormato JSON obligatorio, sin Markdown. Esquema: '+JSON.stringify(format)
 return result
}
function normalize(data,tools,format){
 const choice=data.choices?.[0],m=choice?.message
 if(!m||data.error||!['stop','tool_calls'].includes(choice.finish_reason))throw Error()
 let text=typeof m.content==='string'?m.content.trim():''
 if(format){
  const obj=JSON.parse(text.replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,''))
  text=JSON.stringify(obj)
  if(!Array.isArray(obj.edits)||obj.edits.length&&obj.edits.every(e=>!e.find||e.find===e.insert)||typeof obj.summary!=='string')throw Error()
 }
 const calls=(m.tool_calls||[]).map((t,i)=>{
  const name=t.function.name
  if(!tools.some(x=>x.function.name===name))throw Error()
  const args=typeof t.function.arguments==='string'?JSON.parse(t.function.arguments):t.function.arguments
  if(!args||typeof args!=='object'||Array.isArray(args))throw Error()
  return {...(t.thoughtSignature?{thoughtSignature:t.thoughtSignature}:{}),id:t.id||'call_'+i,type:'function',function:{name,arguments:args}}
 })
 if(!text&&!calls.length)throw Error()
 return {role:'assistant',content:text,...(calls.length?{tool_calls:calls}:{})}
}
const number=v=>Number.isSafeInteger(v)&&v>=0?v:0
export function providers(send=fetch,now=Date.now,loadKey=localKey,remember=()=>{}){
 const entries=catalog.map(([id,name,url,link,models])=>({id,name,url,link,models,key:'',calls:0,tokens:0,status:'Sin configurar',until:0,remaining:null,controller:new AbortController()}))
 function list(){
  return entries.map(({id,name,link,models,key,calls,tokens,status,until,remaining,autoLoad})=>({id,name,link,autoLoad:!!autoLoad,models:[...models],connected:!!key&&status.startsWith('Conectado')&&until<=now(),configured:!!key,calls,tokens,status:until&&until<=now()?status+' · Puedes volver a probar':status,wait:Math.max(0,Math.ceil((until-now())/1000)),remaining}))
 }
 function configure({id,secret,freeOnly,remove,autoLoad=false}){
  const p=entries.find(x=>x.id===id)
  if(!p)throw Error('Proveedor desconocido.')
  if(!remove&&id==='nvidia'){
   if(secret!==undefined||freeOnly!==true)throw Error('Configura NVIDIA desde el archivo local y confirma el plan gratuito.')
   secret=loadKey()
   p.models=[nemotron]
  }
  if(!remove&&(freeOnly!==true||typeof secret!=='string'||!/^[!-~]{8,512}$/.test(secret)))throw Error('Introduce una clave válida y confirma que la cuenta no tiene facturación.')
  if(id==='nvidia')remember(!remove&&autoLoad===true)
  p.controller.abort()
  Object.assign(p,{controller:new AbortController(),autoLoad:!remove&&autoLoad===true,key:remove?'':secret,calls:0,tokens:0,remaining:null,status:remove?'Sin configurar':'Configurado · falta probar',until:0})
  return list()
 }
 async function request(p,model,opts){
  const {notify=()=>{},signal,tools=[],format,ctx=8192}=opts
  const controller=p.controller
  const google=p.id==='gemini'
  const body={model,messages:messagesFor(compact(opts.messages,Math.floor(ctx*1.65)),format,google),stream:false,max_tokens:opts.test?512:opts.mode==='power'||format?4096:3000}
  if(model===ultra){
   body.chat_template_kwargs={enable_thinking:!opts.test}
   if(!opts.test)body.max_tokens=8192
  }
  if(tools.length)body.tools=tools
  if(format&&p.id!=='nvidia')body.response_format={type:'json_object'}
  if(p.id==='openrouter')body.provider={data_collection:'deny',require_parameters:true,max_price:{prompt:0,completion:0,request:0}}
  if(p.id==='groq')body.reasoning_effort='low'
  const label=p.name+' · '+model
  notify({text:'Consultando '+label,model:label,queued:false,ctx})
  p.calls++
  let r,problem
  try{
   const {headers,payload}=google?googleRequest(body,p.key):{headers:{Authorization:'Bearer '+p.key},payload:body}
   const url=google?p.url+model+':generateContent':p.url
   r=await send(url,{method:'POST',headers:{...headers,'Content-Type':'application/json'},redirect:'error',body:JSON.stringify(payload),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(model===ultra?(opts.test?60000:180000):opts.test?45000:90000),...(signal?[signal]:[])])})
   signal?.throwIfAborted();controller.signal.throwIfAborted()
   const left=r.headers.get('x-ratelimit-remaining-requests')
   p.remaining=left!=null&&/^\d+$/.test(left)?Number(left):null
   if(!r.ok){if(google)problem=await googleFailure(r);throw Error()}
   const raw=await r.json()
   const data=google?googleResponse(raw):raw
   signal?.throwIfAborted();controller.signal.throwIfAborted()
   const used=number(data.usage?.prompt_tokens),output=number(data.usage?.completion_tokens)
   p.tokens+=used+output
   if(data.usage?.cost>0){p.key='';if(p.id==='nvidia'){p.autoLoad=false;remember(false)}p.status='Coste comunicado. Desconectado.';controller.abort();notify({text:p.name+' desconectado por coste informado'});return null}
   if(model===ultra&&data.model&&data.model!==ultra)throw Error('Modelo distinto')
   const message=normalize(data,tools,format)
   const actual=p.id==='openrouter'&&/^[\w.\/:-]{1,120}$/.test(data.model)?p.name+' · '+data.model:label
   p.until=0;p.status='Conectado · '+actual
   notify({text:'Respuesta de '+actual,model:actual,used,output,ctx})
   return {message,model:actual,errors:[]}
  }catch(err){
   signal?.throwIfAborted()
   if(controller.signal.aborted)return null
   const status=r?.status
   const delay=retryTime(r?.headers.get('retry-after'),now())||retryTime(problem?.retry,now())||(status===429?retryTime(r.headers.get('x-ratelimit-reset-requests'),now()):0)
   const auth=[401,402,403].includes(status)
   p.status=problem?.status?problem.status:status===410?'HTTP 410 · modelo retirado. Pulsa Probar para actualizar el catálogo':status===404?'HTTP 404 · modelo no disponible':status===401?'HTTP 401 · clave rechazada, caducada o revocada':auth?'HTTP '+status+' · revisa permisos y plan':status>=500?'HTTP '+status+' · servicio no disponible temporalmente':status===429?'Cuota temporal agotada':r?.ok?'Respuesta incompleta o inválida':status?'HTTP '+status:networkFailure(err)
   if(model===ultra){
    if(err.message==='Modelo distinto')p.status='El servidor respondió con otro modelo'
    p.status='Nemotron Ultra · '+p.status
   }
   if((status===410||model===ultra&&status===404)&&p.id==='nvidia')p.models=p.models.filter(m=>m!==model)
   if(google&&status===400)p.until=now()+15000
   if(auth||status===429||!r||status>=500&&!(google&&status===503&&model===p.models[0])||delay)p.until=now()+(delay||(auth?300000:status===429?60000:15000))
   notify({text:label+' · '+p.status+(p.until>now()?' · reintento en '+Math.ceil((p.until-now())/1000)+' s':'')})
   return null
  }
 }
 async function remote(opts,only=''){
  const order=Array.isArray(only)?only:only?[only]:entries.map(x=>x.id)
  for(const id of order){
   const p=entries.find(x=>x.id===id)
   if(!p?.key)continue
   const generation=p.controller
   if(p.until>now()){opts.notify?.({text:p.name+' en pausa · '+Math.ceil((p.until-now())/1000)+' s'});continue}
   const pinned=p.id==='nvidia'&&opts.ultraOnly===true
   if(p.id==='nvidia'&&!pinned&&(opts.test||!p.models.length)){
    opts.signal?.throwIfAborted()
    const available=await discover(send,p.key,generation.signal).catch(()=>[])
    if(generation.signal.aborted)continue
    if(available.length)p.models=available
    else if(opts.test)p.models=[nemotron]
   }
   for(const model of pinned?[ultra]:p.models){
    opts.signal?.throwIfAborted()
    if(generation.signal.aborted||p.until>now())break
    const result=await request(p,model,opts)
    if(result&&pinned&&!p.models.includes(ultra))p.models=[ultra,...p.models]
    if(result){if(p.id==='gemini'&&model!==p.models[0])p.models=[model,...p.models.filter(x=>x!==model)];return result}
    if(!pinned&&p.id==='nvidia'&&!p.models.length&&!generation.signal.aborted){
     p.status='HTTP 410 · modelo retirado. Prueba de nuevo para revisar el catálogo.'
     p.until=now()+60000
    }
   }
  }
  return null
 }
 async function test(id,ultraOnly=false){
  if(!entries.some(p=>p.id===id&&p.key))throw Error('Conecta primero el proveedor.')
  await remote({test:true,ultraOnly:id==='nvidia'&&ultraOnly,messages:[{role:'system',content:'Respond briefly.'},{role:'user',content:'Reply OK.'}]},id)
  return list()
 }
 function restoreNvidia(){
  try{configure({id:'nvidia',freeOnly:true,autoLoad:true})}catch{entries.find(p=>p.id==='nvidia').status='No se pudo cargar el archivo privado. Revísalo y vuelve a conectarlo.'}
 }
 return {configure,list,test,remote,restoreNvidia}
}
export function localMode(d,complex){
 return targets(d).length?(d.profile==='power'?'power':'local'):d.profile
}
export function dispatch(pool,d,ask,notify,signal,complex){
 const scope=scopeFor(d)
 const enabled=!!scope&&scope===d.share&&pool.list().some(p=>p.configured)
 const cloudFirst=enabled
 return async opts=>{
  const options={...opts,ultraOnly:d.profile==='ultra',notify,signal,complex,key:null,mode:localMode(d,complex)}
  if(cloudFirst){
   const response=await pool.remote(options,targets(d))
   if(response)return response
   notify({text:d.profile==='ultra'?'Ultra no respondió · pasando a Qwen local':'Sin respuesta válida de la nube · pasando a Ollama'})
  }
  return ask(options)
 }
}

export async function installCoder(notify,signal,send=fetch,model=coder){
 if(model!==coder&&!newer(model))throw Error('Modelo no permitido')
 const r=await send(local+'/api/pull',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,stream:true}),redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(1800000)])})
 if(!r.ok)throw Error('Ollama no pudo descargar el modelo.')
 let buf='',last='',done=false
 function progress(line){
  if(!line.trim())return
  const p=JSON.parse(line)
  if(p.error)throw Error('Descarga interrumpida. Comprueba Internet y el espacio disponible.')
  done=p.status==='success'
  const text=p.total?'Descargando capa · '+Math.floor(100*(p.completed||0)/p.total)+' %':p.status==='verifying sha256 digest'?'Comprobando descarga':'Preparando '+model
  if(text!==last){last=text;notify({text})}
 }
 for await(const chunk of r.body.pipeThrough(new TextDecoderStream())){
  const lines=(buf+chunk).split('\n');buf=lines.pop()
  for(const line of lines)progress(line)
 }
 progress(buf)
 if(!done)throw Error('Ollama no confirmó la descarga.')
 return {answer:(model===coder?'Qwen Coder 7B':model)+' está disponible en el selector de modelos.'}
}

