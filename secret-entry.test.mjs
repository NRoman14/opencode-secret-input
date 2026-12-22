import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,link,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createBroker,validateRequest,REQUEST_SCHEMA} from './broker.mjs';
import {createSecretBuffer} from './buffer.mjs';
import {targetFor,exists,saveSecret,removeTestCredential} from './storage.mjs';

test('requests accept metadata only and reject path escapes',()=>{
 assert.equal(REQUEST_SCHEMA.additionalProperties,false);
 for(const input of [{name:'KEY',value:'fictional'},{name:'KEY',envFile:'../.env'},{name:'key'},{name:'KEY',service:'x\n'},{name:'KEY',destination:'shell'}])assert.throws(()=>validateRequest(input));
 assert.equal(validateRequest({name:'CONTEXT7_API_KEY'}).destination,'ask');
});
test('only the claiming UI can finish; results never contain values',async()=>{
 const broker=createBroker('/project');const {id}=broker.create({name:'CONTEXT7_API_KEY'},'s');
 assert.equal(broker.pending('other').length,0);assert.deepEqual(broker.claim(id,'a'),{claimed:true});
 assert.deepEqual(broker.claim(id,'b'),{claimed:false});assert.equal(broker.finish(id,'b','saved','env'),false);
 const result=broker.wait(id);assert.equal(broker.finish(id,'a','saved','env'),true);
 assert.deepEqual(await result,{status:'saved',destination:'env'});broker.dispose();
});
test('cancellation and disposal settle pending tools',async()=>{
 const broker=createBroker('/project'),abort=new AbortController();let {id}=broker.create({name:'KEY'},'s');
 const first=broker.wait(id,abort.signal);abort.abort();assert.deepEqual(await first,{status:'cancelled'});
 ({id}=broker.create({name:'KEY'},'s'));const second=broker.wait(id);broker.dispose();assert.deepEqual(await second,{status:'cancelled'});
});
test('buffer masks, edits unicode, rejects paste controls and clears on save failure',async()=>{
 const buffer=createSecretBuffer(20);buffer.insert('FAKE🔑');assert.equal(buffer.display(),'•••••');buffer.left();buffer.backspace();
 buffer.reveal(true);assert.equal(buffer.display(),'FAK🔑');buffer.reveal(false);assert.equal(buffer.insert('\nno'),false);
 assert.equal(buffer.insert('x'.repeat(30)),false);let seen;
 await assert.rejects(buffer.save(value=>{seen=value;throw new Error('failure');}));assert.equal(seen,'FAK🔑');assert.equal(buffer.length,0);assert.equal(buffer.revealed,false);
});
async function fixture(t){const root=await mkdtemp(join(tmpdir(),'opencode-secret-test-'));t.after(()=>rm(root,{recursive:true,force:true}));execFileSync('git',['init','--quiet',root]);return root;}
test('.env preserves other variables, ignores its file and confirms replacement',async t=>{
 const root=await fixture(t);const path=join(root,'.env.test');await writeFile(path,'# keep\nOTHER=untouched\n');
 const target=await targetFor(root,{name:'CONTEXT7_API_KEY',envFile:'.env.test'},'env');assert.equal(await exists(target),false);
 await saveSecret(target,'FAKE_context7_test');assert.equal(await exists(target),true);
 await assert.rejects(saveSecret(target,'FAKE_replace'),{code:'exists'});
 await saveSecret(target,'FAKE_replace',true);
 assert.equal(await readFile(path,'utf8'),"# keep\nOTHER=untouched\nCONTEXT7_API_KEY='FAKE_replace'\n");
 assert.equal(await readFile(join(root,'.gitignore'),'utf8'),'/.env.test\n');
 assert.equal((await readdir(root)).some(name=>name.endsWith('.tmp')),false);
});
test('tracked files and hard links cannot receive secrets',async t=>{
 const root=await fixture(t),path=join(root,'.env');await writeFile(path,'OTHER=keep\n');execFileSync('git',['-C',root,'add','-f','.env']);
 const target=await targetFor(root,{name:'KEY'},'env');await assert.rejects(saveSecret(target,'FAKE'),{code:'tracked_file'});
 execFileSync('git',['-C',root,'rm','--cached','.env']);await link(path,join(root,'linked'));
 await assert.rejects(saveSecret(target,'FAKE'),{code:'unsafe_file'});assert.equal(await readFile(path,'utf8'),'OTHER=keep\n');
});
test('Windows credential adapter saves fictitious Context7 key and removes test entry',{skip:process.platform!=='win32'},async t=>{
 const root=await fixture(t),target=await targetFor(root,{name:'OPENCODE_TEST_CONTEXT7'},'windows');
 t.after(()=>removeTestCredential(target));assert.equal(await exists(target),false);
 await saveSecret(target,'FAKE_context7_credential');assert.equal(await exists(target),true);
 await assert.rejects(saveSecret(target,'FAKE_replace'),{code:'exists'});
 await saveSecret(target,'FAKE_replace',true);await removeTestCredential(target);assert.equal(await exists(target),false);
});

test('agent tool returns status only and protects the saved env file',async()=>{
 const {default:plugin}=await import('./server.mjs');let handlers,tool,permission;const metadata=new Map();
 const registration={dispose:async()=>{}};
 const cleanup=await plugin.setup({location:{directory:process.cwd()},storage:{get:async key=>metadata.get(key),set:async(key,value)=>metadata.set(key,value)},session:{get:async()=>({location:{directory:process.cwd()}})},rpc:{register:async(_schema,value)=>{handlers=value;return registration;}},permission:{assert:async()=>{},hook:async(_event,value)=>{permission=value;return registration;}},tool:{transform:async callback=>{callback({add:value=>{tool=value;}});return registration;}}});
 try{
  assert.equal(tool.name,'secret_request');assert.equal('value' in tool.input.properties,false);
  const promise=tool.execute({name:'CONTEXT7_API_KEY',destination:'env',envFile:'.env.secret-test'},{sessionID:'session',agent:'build',messageID:'message',id:'tool'});
  await new Promise(resolve=>setImmediate(resolve));const request=(await handlers.pending({sessionID:'session'})).requests[0];
  assert.equal((await handlers.claim({id:request.id,client:'test-ui'})).claimed,true);
  await handlers.finish({id:request.id,client:'test-ui',status:'saved',destination:'env'});
  assert.deepEqual(JSON.parse((await promise).content),{status:'saved',destination:'env'});
  const event={action:'read',resources:['.env.secret-test'],effect:'allow'};permission(event);assert.equal(event.effect,'deny');
  const other={action:'read',resources:['README.md'],effect:'allow'};permission(other);assert.equal(other.effect,'allow');
  assert.equal(metadata.get('protected-env.v1').length,1);
 }finally{await cleanup();}
});
