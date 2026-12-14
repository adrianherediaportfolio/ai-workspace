import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {manager} from './changes.mjs'
import {intent} from './intent.mjs'
const css={file:'style.css',find:'--size:16px',insert:'--size:17px'}
const feature={file:'ui.js',find:'a.append(content)',insert:"a.append(content)\n if(item.role==='assistant'){const b=node('button','Copiar');b.onclick=()=>navigator.clipboard.writeText(item.content);a.append(b)}"}
function init(t,delay){
 const dir=fs.mkdtempSync(path.resolve('verify-change-'))
 for(const name of ['ui.js','style.css','index.html'])fs.copyFileSync(name,path.join(dir,name))
 fs.mkdirSync(path.join(dir,'data','chats'),{recursive:true})
 fs.writeFileSync(path.join(dir,'data','chats','fixture.json'),'conservar')
 t.after(()=>{assert.equal(fs.readFileSync(path.join(dir,'data','chats','fixture.json'),'utf8'),'conservar');fs.rmSync(dir,{force:true,recursive:true})})
 return {dir,m:manager(dir,delay)}
}
test('petición técnica en el chat y ajustes se distinguen',()=>{
 assert.equal(intent({prompt:'Añade un botón para copiar en esta app'}),'code')
 assert.equal(intent({prompt:'Cambia el tamaño de letra en esta app'}),'custom')
 assert.equal(intent({prompt:'en esta app quiero otra cosa',repo:'a/b'}),'')
})
test('cambio multiar­chivo, aprobación explícita, persistencia y restauración',t=>{
 const {dir,m}=init(t)
 const patch=m.stage([feature,css])
 assert.equal(patch.blocks.length,2)
 assert.equal(m.status().version,'base')
 assert(!fs.existsSync(path.join(dir,'data','versions')))
 assert.throws(()=>m.apply('fake'))
 m.apply(patch.id)
 assert.match(fs.readFileSync(m.file('ui.js'),'utf8'),/navigator.clipboard/)
 assert.match(fs.readFileSync(m.file('style.css'),'utf8'),/--size:17px/)
 assert.throws(()=>m.confirm('fake'))
 m.confirm(patch.id)
 const other=manager(dir);assert.equal(other.recover().version,patch.id)
 assert.equal(other.rollback().version,'base')
 assert(!fs.readFileSync(m.file('ui.js'),'utf8').includes('navigator.clipboard'))
})
test('rechaza código defectuoso, archivos protegidos, script añadido y cambios de acceso',t=>{
 const {m}=init(t)
 for(const op of [{...feature,insert:'if ('},{...feature,insert:"fetch('/list')"},{...css,file:'../app.mjs'},{...css,file:'server.js'},{...css,insert:'}'},{file:'index.html',find:'</body>',insert:'<script>alert(1)</script></body>'},{file:'index.html',find:'id="prompt"',insert:'id="p2"'},{...feature,find:'const'},{...feature,insert:"$('noSuchButton').click()"}])assert.throws(()=>m.stage([op]))
 assert.equal(m.status().version,'base')
})
test('dos propuestas simultáneas y base cambiada no se pisan',t=>{
 const {m}=init(t)
 const x=m.stage([css]),y=m.stage([feature])
 assert.throws(()=>m.apply(x.id))
 fs.appendFileSync(m.file('ui.js'),'\n')
 assert.throws(()=>m.apply(y.id))
})
test('sin confirmación el temporizador revierte',async t=>{
 const {m}=init(t,30)
 m.apply(m.stage([css]).id)
 assert.equal(m.status().trial,true)
 await wait(90)
 assert.equal(m.status().version,'base')
})
test('reinicio durante la prueba recupera la versión anterior',t=>{
 const {dir,m}=init(t)
 m.apply(m.stage([feature]).id)
 assert.equal(manager(dir).recover().version,'base')
})
test('selección real de archivos y segundo intento simulado corrigen la edición',async t=>{
 const {m}=init(t)
 let n=0
 const ask=async opts=>{
 assert.equal(opts.mode,'local');assert.equal(opts.key,null)
 assert(opts.messages[1].content.includes(feature.find))
 assert(JSON.stringify(opts.messages).length<13000)
 n++
 return {message:{content:JSON.stringify({summary:'Copiar respuesta',edits:[n===1?{...feature,find:'wrong snippet'}:feature]})}}
 }
 const r=await m.draft('Añade un botón de copiar respuesta',ask,()=>{},new AbortController().signal)
 assert.equal(n,2);assert.equal(r.patch.blocks[0].file,'ui.js')
 assert.equal(m.status().version,'base')
})
test('cambio no compatible y cancelación no modifican archivos',async t=>{
 const {m}=init(t)
 const res=await m.draft('servidor',async()=>({message:{content:'{"summary":"no","edits":[]}'}}),()=>{},new AbortController().signal)
 assert(!res.patch)
 await assert.rejects(m.draft('cancelar',async()=>{},()=>{},AbortSignal.abort()))
 assert(!m.status().trial)
})
test('automejora admite rutas relativas y descarta ediciones redundantes sin aplicar el cambio automáticamente',async t=>{
 const {m}=init(t)
 const edits=[{...css,insert:css.find},{...css,file:'./style.css'}]
 const res=await m.draft('Aumenta la letra',async()=>({message:{content:JSON.stringify({edits,summary:'Letra mayor'})}}),()=>{},new AbortController().signal)
 assert.equal(res.patch.blocks.length,1)
 assert.equal(res.patch.blocks[0].file,'style.css')
 assert.equal(m.status().version,'base')
})
