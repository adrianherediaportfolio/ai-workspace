import {exe} from './runtime.mjs'
import {spawnSync} from 'node:child_process'
const gh=exe('gh')
if(!gh)console.log('Instala GitHub CLI en Ajustes > Actualizar componentes.')
else{
 const run=args=>spawnSync(gh,args,{stdio:'inherit'}).status
 if(run(['auth','status','--hostname','github.com']))run(['auth','login','--hostname','github.com','--web','--git-protocol','https'])
}
