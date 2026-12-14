import {prepare} from './migrate.cjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
test('migración independiente, conserva los chats y no arrastra el estado del servidor',t=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'migration-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 const old=path.join(home,'AI-Workspace','AI-Workspace-2-Portable')
 const folder=path.join(old,'data','chats')
 fs.mkdirSync(folder,{recursive:true})
 fs.writeFileSync(path.join(old,'app.mjs'),'old')
 const lock=path.join(old,'data','instance.json')
 fs.writeFileSync(lock,JSON.stringify({pid:process.pid}))
 assert.throws(()=>prepare(home),/Cerrar servidor/)
 fs.unlinkSync(lock)
 const file='a'.repeat(36)+'.json'
 fs.writeFileSync(path.join(folder,file),'{}')
 fs.writeFileSync(path.join(folder,'private.txt'),'private')
 fs.writeFileSync(path.join(old,'gh.path'),process.execPath)
 const dest=prepare(home)
 const migrated=path.join(dest,'data','chats',file)
 assert.equal(fs.readFileSync(migrated,'utf8'),'{}')
 assert.deepEqual(fs.readdirSync(path.dirname(migrated)),[file])
 assert(!fs.existsSync(path.join(dest,'gh.path')))
 assert(!fs.existsSync(path.join(dest,'data','instance.json')))
 fs.writeFileSync(migrated,'{"id":"new"}')
 assert.equal(prepare(home),dest)
 assert.equal(fs.readFileSync(migrated,'utf8'),'{"id":"new"}')
 assert.equal(fs.readFileSync(path.join(folder,file),'utf8'),'{}')
})
