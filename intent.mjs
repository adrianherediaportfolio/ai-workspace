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
 return {answer:'AI Workspace 0.0.2 ya usa el arranque silencioso. Enviar mensajes no abre CMD ni inicia Ollama. Para arrancar la app sin consola usa el acceso «Abrir-sin-consola.vbs». Si otra ventana sigue apareciendo, comprueba su título. El modelo puede mantener la GPU ocupada durante diez minutos desde la última consulta.'}
}

export function chatHelp(prompt){
 const s=String(prompt).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
 if(!/\b(chats?|conversacion(?:es)?)\b/.test(s)||!/(renombr|cambiar (?:el )?nombre|cerrar|archiv|recuper|restaur)/.test(s))return
 if(!/^(?:¿\s*)?(?:no se pued|se pued|como (?:se |puedo |hago para )?|donde |puedo |es posible |por que no pued)/.test(s)||/implement|anad|agrega|modifica|crea un|quiero que|arregla|corrige|elimin|borrar/.test(s))return
 return {chatActions:true,answer:'Puedes gestionar cada conversación desde **⋯** en la barra lateral.\n\n- **Renombrar** te permite cambiar el título y guardarlo con Enter.\n- **Cerrar chat** lo quita de la lista sin borrar sus mensajes.\n- En **Archivados** puedes restaurarlo.\n\nTambién puedes usar el botón de abajo para este chat.'}
}

