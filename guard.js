// Trusted bootstrap. Runs before the candidate UI.
;(()=>{
 const script=document.currentScript
 const id=script.dataset.version
 if(script.dataset.trial!=='true')return
 const secret=location.hash.slice(1)||sessionStorage.getItem('aw')
 let finished=false,healthy=false
 const box=document.createElement('div')
 box.style.cssText='position:fixed;z-index:2147483647;inset:8px 8px auto auto;max-width:92vw;color:#fff;background:#252934;border:2px solid #9be5c8;padding:12px;border-radius:12px;box-shadow:0 6px 25px #0006;font:14px Segoe UI'
 const label=document.createElement('div'),keep=document.createElement('button'),back=document.createElement('button')
 label.textContent='Comprobando la interfaz…';keep.textContent='Conservar versión';back.textContent='Revertir'
 keep.disabled=true;keep.style.marginRight='8px';box.append(label,keep,back)
 document.body.append(box)
 async function post(url){
 const r=await fetch('/self/'+url,{method:'POST',headers:{Authorization:'Bearer '+secret},body:JSON.stringify({id})})
 const data=await r.json();if(data.error)throw Error(data.error)
 return data
 }
 async function undo(){
 if(finished)return
 finished=true
 try{await post('rollback')}catch{}
 location.reload()
 }
 window.addEventListener('error',()=>{if(!finished)undo()})
 back.onclick=undo
 keep.onclick=async e=>{
 if(!e.isTrusted||!healthy||finished)return
 try{await post('confirm');finished=true;box.remove()}catch{await undo()}
 }
 const started=Date.now()
 const interval=setInterval(async()=>{
 if(finished){clearInterval(interval);return}
 const secs=Math.floor((Date.now()-started)/1000)
 const send=document.getElementById('send'),prompt=document.getElementById('prompt')
 if(!healthy&&send?.onclick&&prompt?.onkeydown&&document.getElementById('thread')?.children.length&&send.getClientRects().length&&prompt.getClientRects().length){
 healthy=true;keep.disabled=false
 }
 if(!healthy&&secs>=14)return undo()
 if(healthy)label.textContent='Versión de prueba · comprueba el cambio · '+Math.max(0,60-secs)+' s'
 try{const state=await post('status');if(!finished&&state.version!==id){finished=true;location.reload()}}catch{}
 },1000)
})()
