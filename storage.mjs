import {lstat,realpath,readFile,writeFile,rename,unlink,mkdir,open} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {spawn} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {credential as nativeCredential} from './credential-store.mjs';
async function credential(...args){try{return await nativeCredential(...args);}catch(error){throw new StorageError(['exists','platform_unsupported'].includes(error.code)?error.code:'storage_unavailable');}}
import {validateRequest} from './broker.mjs';
export class StorageError extends Error {constructor(code){super(code);this.code=code;}}
export function validateSecret(value){if(typeof value!=='string'||!value||Buffer.byteLength(value,'utf8')>2048||/[\x00-\x1f\x7f]/.test(value))throw new StorageError('invalid_value');}
async function stat(path){try{return await lstat(path);}catch(error){if(error.code==='ENOENT')return;throw new StorageError('storage_unavailable');}}
function run(command,args,input){return new Promise((resolveResult,reject)=>{const child=spawn(command,args,{windowsHide:true,stdio:['pipe','pipe','pipe']});let output='';const timer=setTimeout(()=>{child.kill();reject(new StorageError('storage_unavailable'));},15000);child.stdout.on('data',chunk=>{if(output.length<4096)output+=chunk.toString();});child.stderr.on('data',()=>{});child.stdin.on('error',()=>{});child.once('error',()=>{clearTimeout(timer);reject(new StorageError('storage_unavailable'));});child.once('close',code=>{clearTimeout(timer);resolveResult({code,output});});child.stdin.end(input??'');});}
export async function targetFor(directory,request,destination){const info=validateRequest(request);const root=await realpath(directory);const key=createHash('sha256').update(process.platform==='win32'?root.toLowerCase():root).digest('hex').slice(0,24);return destination==='env'?{kind:'env',root,name:info.name,path:join(root,info.envFile)}:{kind:'windows',root,name:info.name,target:`OpenCode.SecretEntry/${key}/${info.name}`};}
async function envState(target){const s=await stat(target.path);if(s&&(s.isSymbolicLink()||!s.isFile()||s.nlink>1))throw new StorageError('unsafe_file');if(s?.size>1024*1024)throw new StorageError('unsafe_file');const content=s?await readFile(target.path,'utf8'):'';return {content,exists:new RegExp('^\\s*(?:export\\s+)?'+target.name+'\\s*=','m').test(content),stat:s};}
export async function exists(target){try{return target.kind==='env'?(await envState(target)).exists:(await credential('exists',target)).exists;}catch(error){throw error instanceof StorageError?error:new StorageError('storage_unavailable');}}
async function excludeEnv(target){
 const tracked=await run('git',['-C',target.root,'ls-files','--error-unmatch','--',target.path]);
 if(tracked.code===0)throw new StorageError('tracked_file');
 // Never follow .gitignore links; an exact root-relative exclusion has no secret content.
 const ignore=join(target.root,'.gitignore'),s=await stat(ignore);
 if(s&&(s.isSymbolicLink()||!s.isFile()||s.nlink>1))throw new StorageError('unsafe_file');
 const content=s?await readFile(ignore,'utf8'):'';const line='/'+target.path.slice(target.root.length+1);
 if(!content.split(/\r?\n/).includes(line))await writeFile(ignore,content+(content&&!content.endsWith('\n')?'\n':'')+line+'\n',{mode:0o600});
}
export async function saveSecret(target,value,overwrite=false){
 validateSecret(value);
 try{
  if(target.kind==='windows'){await credential('write',target,value,overwrite);return;}
  const before=await envState(target);if(before.exists&&!overwrite)throw new StorageError('exists');
  if(value.includes("'")&&value.includes('"'))throw new StorageError('env_quotes');
  const quote=value.includes("'")?'"':"'";
  const replacement=target.name+'='+quote+value+quote;
  let done=false;const expression=new RegExp('^\\s*(?:export\\s+)?'+target.name+'\\s*=');
  const lines=before.content.split(/\r?\n/),result=[];
  for(const line of lines){if(expression.test(line)){const old=line.slice(line.indexOf('=')+1).trim();if((old.startsWith("'")&&!old.endsWith("'"))||(old.startsWith('"')&&!old.endsWith('"')))throw new StorageError('multiline_existing');if(!done)result.push(replacement);done=true;}else result.push(line);}
  if(!done){if(result.at(-1)==='')result.pop();result.push(replacement,'');}
  await excludeEnv(target);
  const temp=join(dirname(target.path),'.opencode-secret-'+randomUUID()+'.tmp');
  try{const handle=await open(temp,'wx',0o600);try{await handle.writeFile(result.join('\n'),'utf8');await handle.sync();}finally{await handle.close();}
    const after=await envState(target);if(after.content!==before.content)throw new StorageError('changed_file');
    await rename(temp,target.path);
  }finally{await unlink(temp).catch(()=>{});}
 }catch(error){throw error instanceof StorageError?error:new StorageError('storage_unavailable');}
}
export async function removeTestCredential(target){if(!target.name.startsWith('OPENCODE_TEST_'))throw new StorageError('invalid_test_target');await credential('delete',target);}
