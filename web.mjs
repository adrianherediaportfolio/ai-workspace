import {gunzipSync} from 'node:zlib'
import https from 'node:https'
import {resolve4} from 'node:dns/promises'
import {isIP} from 'node:net'
export function allowed(ip){
 if(isIP(ip)!==4)return false
 const [a,b,c]=ip.split('.').map(Number)
 return !([0,10,127].includes(a)||a>=224||a===100&&b>=64&&b<128||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===88)||a===198&&(b===18||b===19||b===51)||a===203&&b===0&&c===113)
}
export function normalize(raw){
 const url=new URL(raw)
 if(url.protocol!=='https:'||url.port||url.username||url.password||isIP(url.hostname)||!url.hostname.includes('.')||url.hostname.endsWith('.local')||url.hostname.endsWith('.internal'))throw Error('Solo se admiten páginas HTTPS públicas.')
 url.hash=''
 return url
}
export async function page(raw,signal,depth=0){
 const url=normalize(raw)
 if(depth>3)throw Error('Demasiadas redirecciones.')
 const ips=await resolve4(url.hostname)
 if(!ips.length||!ips.every(allowed))throw Error('Dirección no pública.')
 signal?.throwIfAborted()
 return new Promise((ok,fail)=>{
 const req=https.get(url,{agent:false,family:4,lookup:(_,opts,cb)=>cb(null,ips[0],4),signal:AbortSignal.any([AbortSignal.timeout(15000),...(signal?[signal]:[])]),headers:{'User-Agent':'AIWorkspace/0.0.1 (desktop research client)','Accept':'text/html,text/plain,application/json,application/xhtml+xml,text/markdown'}},r=>{
 if(r.statusCode>=300&&r.statusCode<400&&r.headers.location){
 r.destroy()
 try{ok(page(new URL(r.headers.location,url),signal,depth+1))}catch(e){fail(e)}return
 }
 if(r.statusCode!==200||!/^text\/(plain|html|markdown)|^application\/(json|xhtml\+xml)/i.test(r.headers['content-type']||'')){r.destroy();return fail(Error('HTTP '+r.statusCode+' o contenido incompatible'))}
 let n=0,buf=[]
 r.on('data',b=>{n+=b.length;if(n>2300000){r.destroy();fail(Error('Página demasiado grande'))}else buf.push(b)})
 r.on('error',fail);r.on('end',()=>{try{let b=Buffer.concat(buf);if(b[0]===31&&b[1]===139)b=gunzipSync(b,{maxOutputLength:3000000});ok(b.toString('utf8'))}catch(e){fail(e)}})
 })
 req.on('error',fail)
 })
}
function plain(v){
 return String(v||'').replace(/<(script|style|svg|nav|header|footer|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]{0,1500}>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/\s+/g,' ').trim()
}
export async function research(query,emit,signal,request=page){
 let sources=[]
 const links=[...new Set(query.match(/https:\/\/[^\s<>"']+/ig)||[])].slice(0,3)
 if(links.length){
 for(const link of links){
 const url=normalize(link.replace(/[),.;]+$/,''))
 emit('Leyendo '+url.hostname)
 try{const content=plain(await request(url.href,signal));if(content)sources.push({url:url.href,title:url.hostname,content:content.slice(0,3900)})}catch{emit('Sin respuesta legible de '+url.hostname)}
 }
 }else{
 const q=encodeURIComponent(query.slice(0,200))
 const services=[
 ['GitHub','https://api.github.com/search/repositories?per_page=3&q='+q,x=>x.items.map(a=>[a.full_name,a.html_url,a.description])],
 ['Wikipedia','https://es.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=3&srsearch='+q,x=>x.query.search.map(a=>[a.title,'https://es.wikipedia.org/?curid='+a.pageid,a.snippet])],
 ['Stack Overflow','https://api.stackexchange.com/2.3/search/advanced?pagesize=3&order=desc&sort=relevance&site=stackoverflow&filter=withbody&q='+q,x=>x.items.map(a=>[a.title,a.link,a.body])]]
 await Promise.all(services.map(async ([name,url,map])=>{
 emit('Buscando en '+name)
 try{
 const rows=map(JSON.parse(await request(url,signal)))
 for(const [title,href,body] of rows.slice(0,2))sources.push({url:normalize(href).href,title:plain(title).slice(0,100),content:plain(body).slice(0,600)})
 emit(name+' · '+rows.length+' resultados')
 }catch{emit(name+' · consulta no disponible')}
 }))
 }
 signal?.throwIfAborted()
 if(!sources.length)throw Error('Sin resultados. Prueba palabras clave más cortas o pega una URL HTTPS pública.')
 return sources
}
