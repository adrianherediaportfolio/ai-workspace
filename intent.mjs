// Route only explicit UI requests. Do not send maintenance requests to a cloud model.
export function intent(d){
 if(d.action||d.repo||d.dir||d.web)return ''
 const s=String(d.prompt||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
 if(!s||s.length>1200||s.includes(''+String.fromCharCode(96).repeat(3)))return ''
 const app=/esta (?:misma )?(?:app|aplicacion|interfaz)|ai workspace|tu (?:interfaz|apariencia)|en el chat/.test(s)
 const change=/mejor|cambi|quiero|arregl|agreg|anad|crea|pon|quit|ocult|elimin|desactiv|activ|evit|corrig|haz que|modific|configur|dej[ae]|no (?:me )?(?:abr|sal|aparez)/.test(s)
 const consoleIssue=/\b(?:cmd|powershell|consolas?|terminales?)\b/.test(s)&&/ventan|parpade|molest|aparec|al envi|cada vez|cada mensaje|cuando te/.test(s)
 if(consoleIssue&&(change||app||d.custom))return 'quiet'
 if(change&&app&&!/tamano de (?:letra|texto)|color principal|modelo predeterminado|prompt reutilizable|instrucciones predeterminadas/.test(s))return 'code'
 if(d.custom||change&&(app||/boton (?:para|de|llamado)|tamano de (?:letra|texto)|color (?:principal|de fondo)/.test(s)))return 'custom'
 return ''
}
export function silenceReply(){
 return {answer:'AI Workspace 0.0.7 ya usa el arranque silencioso. Enviar mensajes no abre CMD ni inicia Ollama. Para arrancar la app sin consola usa el acceso «Abrir-sin-consola.vbs». Si otra ventana sigue apareciendo, comprueba su título. El modelo puede mantener la GPU ocupada durante diez minutos desde la última consulta.'}
}

export function chatHelp(prompt){
 const s=String(prompt).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
 if(!/\b(chats?|conversacion(?:es)?)\b/.test(s)||!/(renombr|cambiar (?:el )?nombre|cerrar|archiv|recuper|restaur)/.test(s))return
 if(!/^(?:¿\s*)?(?:no se pued|se pued|como (?:se |puedo |hago para )?|donde |puedo |es posible |por que no pued)/.test(s)||/implement|anad|agrega|modifica|crea un|quiero que|arregla|corrige|elimin|borrar/.test(s))return
 return {chatActions:true,answer:'Puedes gestionar cada conversación desde **⋯** en la barra lateral.\n\n- **Renombrar** te permite cambiar el título y guardarlo con Enter.\n- **Cerrar chat** lo quita de la lista sin borrar sus mensajes.\n- En **Archivados** puedes restaurarlo.\n\nTambién puedes usar el botón de abajo para este chat.'}
}


// Separate conversation from edits before passing any source code to the model.
export function interaction(prompt){
 const s=prompt.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
 const greet='(?:hola+|buenas(?: tardes| noches)?|buenos dias|hey|hello|hi|saludos)'
 if(new RegExp('^'+greet+'(?: que tal| como estas)?$').test(s))return 'hello'
 if(/^(?:ok|vale|perfecto|muchas gracias|gracias|genial|de acuerdo)(?: gracias)?$/.test(s))return 'ack'
 const task=s.replace(new RegExp('^'+greet+' '),'').replace(/^por favor /,'')
 if(/^(como|que|cuando|donde|por que|cual|quien|cuanto|explica\w*|dime|sabes|tienes|hay|es posible|puedo|se puede|propon\w*|sugiere\w*|dame ideas|puedes explicar\w*|puedes decir\w*)\b/.test(task)||/\b(sin (hacer cambios|modificar|cambiar|tocar)|no (cambies|modifiques|edites|hagas cambios)|solo (pregunto|quiero saber|explica\w*))\b/.test(task))return 'talk'
 if(/\b(anad\w*|agrega\w*|implement\w*|cambi[ae]\w*|cambiar|modifica\w*|corrig\w*|arregla\w*|quita\w*|elimina\w*|mejora\w*|crea\w*|pon|poner|ponme|haz|hazlo|aumenta\w*|reduce\w*|oculta\w*|mueve\w*|ajusta\w*|sustituye\w*|renombra\w*|quiero (que|un|una|el|la|los|las)|ahora en|mas grande|mas pequeno)\b/.test(task))return 'edit'
 return 'talk'
}
export async function converse(d,kind,ask,notify,signal){
 const answer=text=>({answer:text,conversation:true})
 if(kind==='hello'||kind==='ack'){
  notify({text:'Respuesta de bienvenida local',model:'AI Workspace'})
  return answer(kind==='hello'?'¡Hola! ¿Qué te gustaría mejorar de AI Workspace? Puedes hacerme una pregunta o pedirme un cambio, por ejemplo «Añade un botón para copiar cada respuesta».':'¡De acuerdo! Cuando quieras, seguimos.')
 }
 notify({text:'Respondiendo sin editar la aplicación'})
 const messages=[{role:'system',content:'Eres el asistente de AI Workspace para Windows. Conversa en español. En este turno solo respondes preguntas o propones ideas, sin editar ni afirmar que has ejecutado acciones. Automejora permite proponer cambios en HTML, CSS y JavaScript, con revisión y prueba antes de conservarlos. Para cambios pide una instrucción concreta. Si faltan detalles, pregunta brevemente.'},
 ...(d.history||[]).slice(-8).map(m=>({role:m.role==='assistant'?'assistant':'user',content:String(m.content).slice(-800)})),{role:'user',content:d.prompt}]
 const result=await ask({messages,mode:['4b','9b','power'].includes(d.profile)?d.profile:'local',key:null,tools:[],notify,signal})
 return {...answer(result.message.content),canDraft:true}
}

