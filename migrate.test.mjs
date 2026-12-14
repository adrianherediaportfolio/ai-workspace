import {prepare} from './migrate.cjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {fork} from 'node:child_process'
import {once} from 'node:events'
test('migración independiente, conserva los chats y no arrastra el estado del servidor',t=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'migration-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 const old=path.join(home,'AI-Workspace','AI-Workspace-2-Portable')
 const folder=path.join(old,'data','chats')
 fs.mkdirSync(folder,{recursive:true})
 fs.writeFileSync(path.join(old,'app.mjs'),'old')
 const lock=path.join(old,'data','instance.json')
 fs.writeFileSync(lock,JSON.stringify({pid:process.pid}))
 const file='a'.repeat(36)+'.json'
 fs.writeFileSync(path.join(folder,file),'{}')
 fs.writeFileSync(path.join(folder,'private.txt'),'private')
 fs.writeFileSync(path.join(old,'gh.path'),process.execPath)
 const dest=prepare(home)
 assert.equal(JSON.parse(fs.readFileSync(lock)).pid,process.pid)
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
test('el servidor de escritorio arranca por IPC con puerto independiente y se cierra sin tocar la aplicación anterior',{timeout:12000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'desktop-port-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 for(const name of fs.readdirSync(import.meta.dirname).filter(n=>n.endsWith('.mjs')))fs.copyFileSync(path.join(import.meta.dirname,name),path.join(dir,name))
 const child=fork(path.join(dir,'app.mjs'),['--desktop'],{cwd:dir,env:{SystemRoot:process.env.SystemRoot,PATH:''},windowsHide:true,silent:true})
 t.after(()=>{if(child.exitCode===null)child.kill()})
 child.stderr.pipe(process.stderr)
 const exited=once(child,'exit')
 const msg=await Promise.race([once(child,'message').then(([m])=>m),exited.then(()=>null)])
 assert.ok(msg?.url)
 const u=new URL(msg.url)
 assert.equal(u.hostname,'127.0.0.1')
 assert.ok(Number(u.port)>0)
 assert.notEqual(u.port,'11452')
 assert.equal(u.hash.length,65)
 child.send({action:'close'})
 assert.equal((await exited)[0],0)
})
