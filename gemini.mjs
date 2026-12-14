// Native Gemini REST. Keep the key out of URLs, logs and message history.
export function googleRequest(body,key){
 const contents=[],instructions=[],calls=new Map()
 for(const m of body.messages){
  if(m.role==='system'){instructions.push({text:m.content});continue}
  if(m.role==='tool'){
   const name=calls.get(m.tool_call_id)
   if(!name)throw Error('Missing function call')
   const response={functionResponse:{name,response:{result:m.content}}}
   if(contents.at(-1)?.parts?.[0]?.functionResponse)contents.at(-1).parts.push(response)
   else contents.push({role:'user',parts:[response]})
   continue
  }
  const parts=m.content?[{text:m.content}]:[]
  for(const t of m.tool_calls||[]){
   calls.set(t.id,t.function.name)
   const part={functionCall:{name:t.function.name,args:JSON.parse(t.function.arguments)}}
   if(t.thoughtSignature)part.thoughtSignature=t.thoughtSignature
   parts.push(part)
  }
  if(parts.length)contents.push({role:m.role==='assistant'?'model':'user',parts})
 }
 const generationConfig={maxOutputTokens:body.max_tokens}
 if(body.response_format)generationConfig.responseMimeType='application/json'
 const payload={contents,generationConfig}
 if(instructions.length)payload.systemInstruction={parts:instructions}
 if(body.tools?.length)payload.tools=[{functionDeclarations:body.tools.map(t=>t.function)}]
 return {headers:{'x-goog-api-key':key},payload}
}
export function googleResponse(data){
 const c=data.candidates?.[0]
 if(!c||c.finishReason!=='STOP')throw Error('Incomplete Gemini response')
 const parts=c.content?.parts||[]
 const content=parts.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('')
 const tool_calls=parts.filter(p=>p.functionCall).map((p,i)=>({id:'gemini_'+i,function:{name:p.functionCall.name,arguments:p.functionCall.args||{}},thoughtSignature:p.thoughtSignature}))
 const u=data.usageMetadata||{}
 const usage={prompt_tokens:u.promptTokenCount,completion_tokens:(u.candidatesTokenCount||0)+(u.thoughtsTokenCount||0)}
 return {choices:[{finish_reason:tool_calls.length?'tool_calls':'stop',message:{content,tool_calls}}],usage}
}
export async function googleFailure(r){
 const reasons={API_KEY_INVALID:'Clave inválida. Genera otra en Google AI Studio.',API_KEY_SERVICE_BLOCKED:'La clave no permite usar Gemini.',SERVICE_DISABLED:'La API de Gemini está desactivada en este proyecto.',API_KEY_HTTP_REFERRER_BLOCKED:'La clave está restringida a sitios web.',API_KEY_IP_ADDRESS_BLOCKED:'La clave tiene una restricción de IP.',BILLING_DISABLED:'El proyecto no dispone de acceso gratuito para esta consulta.'}
 let info
 try{info=(await r.json()).error}catch{}
 const details=Array.isArray(info?.details)?info.details:[]
 const reason=details.find(x=>Object.hasOwn(reasons,x?.reason))?.reason
 const retry=details.find(x=>typeof x?.retryDelay==='string')?.retryDelay
 const description=reasons[reason]||({400:'Solicitud o clave no válida. Revisa las restricciones del proyecto.',401:'La clave no se ha podido autenticar.',403:'Acceso denegado. Revisa la clave y los permisos del proyecto.',404:'Modelo no disponible en este proyecto.',429:'Cuota agotada. Consulta los límites en Google AI Studio.',500:'Error interno de Google.',502:'Error de la pasarela de Google.',503:'Gemini no disponible temporalmente.',504:'Google agotó el tiempo de respuesta.'})[r.status]||'Error de Google.'
 return {status:'Google HTTP '+r.status+' · '+description,retry:/^\d+(\.\d+)?s$/.test(retry)?retry:''}
}
export function networkFailure(err){
 const code=err?.cause?.code
 if(err?.name==='TimeoutError'||['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT'].includes(code))return 'Tiempo de espera agotado'
 if(['ENOTFOUND','EAI_AGAIN'].includes(code))return 'No se pudo resolver el servidor (DNS)'
 if(['ECONNREFUSED','ECONNRESET'].includes(code))return 'Conexión rechazada o interrumpida'
 if(/CERT|TLS|SSL/.test(code||''))return 'No se pudo validar la conexión segura'
 return 'Error de conexión'
}
