import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
export const ultra='nvidia/nemotron-3-ultra-550b-a55b'
export const nemotron='nvidia/nemotron-3.5-super-vl-120b-a12b'
const fallback='nvidia/nemotron-3-super-120b-a12b'
export const settingsFile=path.join(os.homedir(),'.config','nvidia','agent.env')
export function parseKey(text){
 const rows=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(s=>/^\s*(?:export\s+)?NVIDIA_API_KEY\s*=/.test(s))
 if(rows.length!==1)throw Error('Debe haber una sola entrada NVIDIA_API_KEY en agent.env.')
 const match=rows[0].match(/^\s*(?:export\s+)?NVIDIA_API_KEY\s*=\s*(['"]?)([A-Za-z0-9._-]{20,512})\1\s*(?:#.*)?$/)
 if(!match||/placeholder|your_?api|replace_?me|example|tu_clave/i.test(match[2]))throw Error('Falta una clave válida en agent.env.')
 return match[2]
}
// Never pass credential contents to the shell. Only create a new file, never replace an existing one.
const permissions=String.raw`$ErrorActionPreference='Stop'
$file=$env:AW_NVIDIA_FILE
$me=[Security.Principal.WindowsIdentity]::GetCurrent().User
if(!(Test-Path -LiteralPath $file)){
 if($env:AW_CREATE -ne 'yes'){throw 'Missing file'}
 $acl=New-Object System.Security.AccessControl.FileSecurity
 $acl.SetAccessRuleProtection($true,$false)
 $acl.SetOwner($me)
 $rule=New-Object System.Security.AccessControl.FileSystemAccessRule($me,'FullControl','Allow')
 $acl.AddAccessRule($rule)
 $stream=[IO.FileStream]::new($file,[IO.FileMode]::CreateNew,[Security.AccessControl.FileSystemRights]::FullControl,[IO.FileShare]::None,4096,[IO.FileOptions]::None,$acl)
 try{
  $bytes=[Text.Encoding]::UTF8.GetBytes("NVIDIA_API_KEY=''")
  $stream.Write($bytes,0,$bytes.Length)
 }finally{$stream.Dispose()}
}
$a=Get-Acl -LiteralPath $file
if($a.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $me.Value){throw 'Owner'}
foreach($rule in $a.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
 if($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -ne $me.Value){throw 'Private file required'}
}`
export function protect(file,create=false){
 const dir=path.dirname(file)
 for(const folder of [path.dirname(dir),dir]){
  if(create&&!fs.existsSync(folder))fs.mkdirSync(folder)
  const st=fs.lstatSync(folder)
  if(st.isSymbolicLink()||!st.isDirectory())throw Error('Ruta no admitida.')
 }
 if(fs.existsSync(file)){
  const s=fs.lstatSync(file)
  if(!s.isFile()||s.nlink!==1||s.size>16384)throw Error('Archivo no admitido.')
 }
 execFileSync(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',permissions],{stdio:'ignore',timeout:15000,windowsHide:true,env:{SystemRoot:process.env.SystemRoot,USERPROFILE:os.homedir(),TEMP:os.tmpdir(),TMP:os.tmpdir(),AW_NVIDIA_FILE:file,AW_CREATE:create?'yes':'no'}})
}
export function localKey(create=false){
 let text
 try{
  protect(settingsFile,create)
  if(create)return settingsFile
  text=fs.readFileSync(settingsFile,'utf8')
 }catch{throw Error('No se pudo acceder a agent.env. Comprueba que sea un archivo privado de tu usuario, sin enlaces.')}
 return parseKey(text)
}
export async function discover(send,key,signal){
 const r=await send('https://integrate.api.nvidia.com/v1/models',{method:'GET',redirect:'error',headers:{Authorization:'Bearer '+key},signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])})
 if(!r.ok)return []
 const ids=new Set((await r.json()).data.map(m=>m.id))
 return [ultra,nemotron,fallback].filter(id=>ids.has(id))
}
