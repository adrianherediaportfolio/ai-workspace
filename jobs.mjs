// Separate request lifetimes; only the local GPU slot is shared.
export function jobs(){
 const active=new Map()
 return {
  get size(){return active.size},
  begin(id,exclusive=false){
   if(!/^[a-zA-Z0-9-]{1,64}$/.test(id))throw Error('Chat no válido.')
   if(active.has(id))throw Error('Este chat ya está trabajando.')
   if((exclusive&&active.size)||[...active.values()].some(t=>t.exclusive))throw Error('Espera al final de las tareas antes de actualizar.')
   if(active.size>=4)throw Error('Hay cuatro tareas activas. Espera o detén alguna.')
   const controller=new AbortController()
   active.set(id,{controller,exclusive})
   return {controller,close(){if(active.get(id)?.controller===controller)active.delete(id)}}
  },
  cancel(id){active.get(id)?.controller.abort()}
 }
}
export function gpuSlot(){
 let occupied=false
 const queue=[]
 function next(){
  if(occupied||!queue.length)return
  const w=queue.shift()
  w.signal?.removeEventListener('abort',w.stop)
  occupied=true
  let released=false
  w.resolve(()=>{if(!released){released=true;occupied=false;next()}})
 }
 return (signal,notify)=>new Promise((resolve,reject)=>{
  signal?.throwIfAborted()
  const w={resolve,signal,stop(){const i=queue.indexOf(w);if(i>=0)queue.splice(i,1);reject(signal.reason)}}
  if(occupied)notify({text:'Esperando turno en la GPU · '+(queue.length+1)+' por delante',queued:true})
  queue.push(w)
  signal?.addEventListener('abort',w.stop,{once:true})
  next()
 })
}
