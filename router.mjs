import {gpuSlot} from './jobs.mjs'
const reserve=gpuSlot()
import {setTimeout as wait} from 'node:timers/promises'
export const local='http://127.0.0.1:11439'
export const coder='qwen2.5-coder:7b'
export const small='qwen3.5:4b-q4_K_M', big='qwen3.5:9b-q4_K_M', free='openrouter/free'
const remote='https://openrouter.ai/api/v1/chat/completions'
export function newer(name){
 return /^qwen(?:3\.(?:[6-9]|[1-9]\d)|[4-9](?:\.\d{1,2})?):(?:4|9|27)b$/.test(name)
}
const size=name=>parseInt(name.split(':')[1])
let upgrades=[]
export function inventory(models){
 upgrades=models.filter(newer).sort((a,b)=>size(b)-size(a)||b.localeCompare(a,'en',{numeric:true}))
}
export async function releases(send=fetch){
 const page=async path=>{
  const r=await send('https://ollama.com/'+path,{redirect:'error',signal:AbortSignal.timeout(9000)})
  if(!r.ok)throw Error('Catálogo no disponible')
  return r.text()
 }
 const html=await page('search?q=qwen').catch(()=>'')
 const names=new Set(['qwen3.6'])
 for(const m of html.matchAll(/\/library\/(qwen\d(?:\.\d{1,2})?)(?=["'/?#\s])/g)){
  if(newer(m[1]+':4b')&&names.size<6)names.add(m[1])
 }
 const result=await Promise.allSettled([...names].map(async name=>{
  const html=await page('library/'+name+'/tags')
  return [4,9,27].map(n=>name+':'+n+'b').filter(id=>html.includes(id+'"')||html.includes(id+'<'))
 }))
 const found=result.flatMap(x=>x.value||[])
 if(!found.length)throw Error('No se pudo verificar el catálogo de Qwen.')
 return found.sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))
}
export async function probe(model,send=fetch){
 if(![small,big,coder,...upgrades].includes(model))throw Error('Modelo desconocido')
 const signal=AbortSignal.timeout(180000)
 const release=await reserve(signal,()=>{})
 try{
  const r=await send(local+'/api/chat',{method:'POST',redirect:'error',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({model,stream:false,messages:[{role:'user',content:'Reply OK'}],...(model===coder?{}:{think:false}),options:{num_ctx:2048,num_predict:12},keep_alive:'1m'})})
  if(!r.ok)return {error:'Ollama HTTP '+r.status+' · revisa la instalación y la memoria disponible'}
  return (await r.json()).message?.content?.trim()?{ok:true}:{error:'Sin respuesta de texto'}
 }catch(e){return {error:signal.aborted?'Tiempo de espera agotado':'Sin conexión con Ollama'}}
 finally{release()}
}
export function chain(mode,key,complex){
 const cloud=key?[free]:[]
 switch(mode){
 case 'auto': return complex?[...cloud,big,small]:[big,small,...cloud]
 case 'power': return [...cloud,...chain('local')]
 case 'save': return complex?[...cloud,big,small]:[small,big]
 case 'local': return [...upgrades.filter(x=>size(x)>=9),big,...upgrades.filter(x=>size(x)===4),small]
 case '4b': return [small]
 case '9b': return [big]
 case 'coder': return [coder]
 default: if(upgrades.includes(mode))return [mode];throw Error('Perfil desconocido')
 }
}
export function compact(messages,max=10000){
 if(JSON.stringify(messages).length<=max)return messages
 let tail=[],size=0
 for(let m of messages.slice(1).reverse()){
  size+=JSON.stringify(m).length
  if(size>max-Math.min(2400,Math.floor(max/5)))break
  tail.unshift(m)
 }
 while(tail.length&&tail[0].role!=='user')tail.shift()
 if(!tail.length)throw Error('Turno demasiado largo. Reduce la selección o abre otro chat.')
 let past=messages.slice(1,-tail.length).filter(m=>m.role==='user').map(m=>m.content.slice(0,160)).join('\n').slice(-650)
 return [messages[0],{role:'user',content:'Extractos de peticiones anteriores, ya tratadas:\n'+past},...tail]
}
export function router(send=fetch,now=Date.now,sleep=wait){
 const until=new Map()
 return async function run(opts){
  const first=await once(opts)
  if(!first.partial)return first
  const original=opts.messages.at(-1).content
  for(let i=1;i<=2&&first.partial&&!opts.tools?.length;i++){
   opts.notify?.({text:'Continuando respuesta · '+i+' de 2'})
   const tail=first.message.content.slice(-Math.floor((opts.ctx||8192)*.34))
   const request=String(original).slice(-Math.floor((opts.ctx||8192)*1.12))
   try{
    const next=await once({...opts,mode:first.model===big?'9b':first.model===small?'4b':opts.mode,
     only:first.model.startsWith('OpenRouter')?free:null,
     messages:[opts.messages[0],{role:'user',content:request+'\n\nFinal de tu respuesta parcial:\n'+tail+'\n\nContinúa exactamente donde se cortó, sin repetir texto. Termina brevemente. Si falta evidencia, indícalo.'}]})
    if(!next.message.content||first.message.content.endsWith(next.message.content))break
    first.message.content+=next.message.content
    first.partial=next.partial
   }catch{opts.signal?.throwIfAborted();break}
  }
  if(first.partial)first.message.content+='\n\n**Respuesta parcial.** Se ha conservado lo recibido. Pide continuar por el último punto.'
  return first
 }
 async function once({only,mode,key,messages,tools=[],complex=false,ctx=8192,notify=()=>{},signal,format}){
 const errors=[]
 const tell=(text,extra={})=>notify({text,...extra})
 const limited=compact(messages,Math.floor(ctx*1.65))
 if(limited!==messages)tell('Compactación · conservando turnos recientes')
 tell('Preparando contexto',{estimate:Math.ceil(JSON.stringify(limited).length/3),ctx})
 for(const model of only?[only]:chain(mode,key,complex)){
  signal?.throwIfAborted()
  if((until.get(model)||0)>now()){tell(model+' en pausa');errors.push(model+' en pausa');continue}
  const cloud=model===free
  let body={model,messages:limited,stream:!cloud,...(tools.length?{tools}:{})}
  body.messages=body.messages.map(m=>{
 if(m.tool_calls)return {...m,tool_calls:m.tool_calls.map(t=>({...t,function:{...t.function,arguments:cloud?JSON.stringify(t.function.arguments):t.function.arguments}}))}
 if(m.role==='tool')return cloud?{role:'tool',content:m.content,tool_call_id:m.tool_call_id}:{role:'tool',content:m.content,tool_name:m.tool_name}
 return m
 })
 if(cloud) Object.assign(body,{max_tokens:mode==='power'?4096:1800,provider:{data_collection:'deny',require_parameters:true,max_price:{prompt:0,completion:0,request:0}}})
  else Object.assign(body,{...(format?{format}:{}),...(model===coder?{}:{think:mode==='power'}),options:{num_ctx:ctx,num_predict:Math.min(Math.floor(ctx*0.35),mode==='power'?5200:3600),temperature:0.2},keep_alive:'10m'})
  for(let n=0;n<3;n++){
   let response,started,sent=false,release
   try{
    if(!cloud)release=await reserve(signal,notify)
    signal?.throwIfAborted();started=Date.now()
    tell((n?'Reintento '+n+' · ':'Consultando ')+model,{model,queued:false})
    response=await send(cloud?remote:local+'/api/chat',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',...(cloud?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(body),signal:AbortSignal.any([AbortSignal.timeout(cloud?45000:300000),...(signal?[signal]:[])])})
    if(!response.ok)throw Error()
    let data
    if(cloud||!(response.headers.get('content-type')||'').includes('ndjson'))data=await response.json()
    else{
     let buffer='',content='',calls=[],thinking=false
     function step(line){
      if(!line.trim())return
      data=JSON.parse(line)
      if(data.error)throw Error('Ollama')
      const m=data.message||{}
      if(m.thinking&&!thinking){tell('Modelo calculando la respuesta');thinking=true}
      if(m.content){
       if(!sent)tell('Generando respuesta',{firstMs:Date.now()-started})
       sent=true;content+=m.content
       if(!format)notify({delta:m.content})
      }
      calls.push(...(m.tool_calls||[]))
     }
     for await(const part of response.body.pipeThrough(new TextDecoderStream())){
       const lines=(buffer+part).split('\n');buffer=lines.pop()
       for(const line of lines)step(line)
     }
     step(buffer)
     if(!data?.done)throw Error('Flujo incompleto')
     data.message={content,tool_calls:calls}
    }
    tell('Respuesta recibida',{used:data.prompt_eval_count??data.usage?.prompt_tokens,output:data.eval_count??data.usage?.completion_tokens,rate:data.eval_duration?+(data.eval_count*1e9/data.eval_duration).toFixed(1):undefined,ctx})

    let msg=cloud?data.choices?.[0]?.message:data.message
    const partial=data.done_reason==='length'||data.choices?.[0]?.finish_reason==='length'
    if(!msg||(!msg.content&&!msg.tool_calls?.length)||data.error||partial&&(format||msg.tool_calls?.length))throw Error()
    const calls=(msg.tool_calls||[]).map((t,i)=>({id:t.id||'call_'+i,type:'function',function:{name:t.function.name,arguments:typeof t.function.arguments==='string'?JSON.parse(t.function.arguments):t.function.arguments}}))
    return {partial,model:cloud?'OpenRouter · '+String(data.model||free).slice(0,100):model,message:{role:'assistant',content:msg.content||'',...(calls.length?{tool_calls:calls}:{})},errors}
   }catch{
    signal?.throwIfAborted()
    if(sent&&!format)throw Error("Respuesta incompleta. No se repitió la petición.")
    tell(model+" · "+(response?.status||"sin conexión")+" · comprobando alternativas")
    let code=response?.status||0,after=response?.headers?.get('retry-after')
    if(!after&&code>=500&&n<2){await sleep(400*2**n);continue}
    const delay=after?(Number.isFinite(+after)?1000*Number(after):Date.parse(after)-now()):0
    until.set(model,now()+Math.max(delay||0,code===429?60000:15000))
    errors.push(model+' '+(code||'sin conexión. Si Ollama está parado, usa Ajustes → Iniciar Ollama.'))
    break
   }finally{release?.()}
  }
 }
 throw Error(errors.join(' · '))
 }
}

