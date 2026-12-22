// Local TUI adapter. Never return a credential or propagate native error messages.
export async function credential(action,target,value,overwrite=false){
 if(process.platform!=='win32')throw Object.assign(new Error('platform_unsupported'),{code:'platform_unsupported'});
 try{
  const {AsyncEntry}=await import('@napi-rs/keyring');
  const entry=AsyncEntry.withTarget(target.target,'OpenCode.SecretEntry',target.name);
  if(action==='exists')return {exists:(await entry.getPassword())!==null};
  if(action==='delete'){await entry.deleteCredential();return;}
  if(action!=='write')throw new Error();
  if(!overwrite&&(await entry.getPassword())!==null)throw Object.assign(new Error('exists'),{code:'exists'});
  await entry.setPassword(value);
 }catch(error){const code=error?.code==='exists'?'exists':'storage_unavailable';throw Object.assign(new Error(code),{code});}
}
