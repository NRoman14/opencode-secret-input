import {Plugin} from '@opencode/plugin';
import {resolve} from 'node:path';
import {Secrets} from './rpc.mjs';
import {createBroker,REQUEST_SCHEMA} from './broker.mjs';
export default Plugin.define({id:'personal.secret-entry',async setup(ctx){
 const broker=createBroker(ctx.location.directory);
 const protectedFiles=new Set((await ctx.storage.get('protected-env.v1'))??[]);
 const normalize=path=>process.platform==='win32'?path.replaceAll('\\','/').toLowerCase():path;
 const registrations=[];
 registrations.push(await ctx.rpc.register(Secrets,{
  request:async input=>{const session=await ctx.session.get({sessionID:input.sessionID});if(resolve(session.location.directory)!==resolve(ctx.location.directory))throw new Error('La solicitud debe pertenecer a este proyecto.');return broker.create(input.request,input.sessionID);},
  pending:async input=>({requests:broker.pending(input.sessionID)}),
  claim:async input=>broker.claim(input.id,input.client),
  finish:async input=>{const accepted=broker.finish(input.id,input.client,input.status,input.destination);if(accepted&&input.status==='saved'&&input.destination==='env'){
    const pending=reserved.get(input.id);if(pending){protectedFiles.add(normalize(pending));await ctx.storage.set('protected-env.v1',[...protectedFiles]);}
   }return {accepted};},
  status:async input=>{const value=broker.status(input.id);return Object.fromEntries(Object.entries(value).filter(([,value])=>value!==undefined));},
 }));
 const reserved=new Map();
 // Reserve only public paths. Secret values never reach this process or these RPCs.
 const originalCreate=broker.create;broker.create=(input,sessionID)=>{const result=originalCreate(input,sessionID);reserved.set(result.id,resolve(ctx.location.directory,input.envFile??'.env'));return result;};
 registrations.push(await ctx.permission.hook('evaluate',event=>{
  if(!['read','edit'].includes(event.action))return;
  if(event.resources.some(resource=>protectedFiles.has(normalize(resolve(ctx.location.directory,resource))))){event.effect='deny';event.message='Archivo de credenciales protegido. Usa secret_request para cambiar una clave.';}
 }));
 registrations.push(await ctx.tool.transform(editor=>editor.add({name:'secret_request',description:'Pide al usuario una clave mediante una entrada protegida de la terminal y la guarda localmente. Usa únicamente nombre de variable, servicio y destino: NUNCA pidas ni introduzcas el valor en los argumentos o en question. destination ask permite elegir entre .env del proyecto y Credenciales de Windows. Devuelve solo el estado; no lee ni devuelve claves. Para Context7 usa name CONTEXT7_API_KEY y service Context7. No activa conexiones ni modifica código consumidor automáticamente.',input:REQUEST_SCHEMA,options:{codemode:false},execute:async(input,context)=>{
   await ctx.permission.assert({sessionID:context.sessionID,agent:context.agent,action:'secret_entry',resources:[input.name],source:{type:'tool',messageID:context.messageID,id:context.id}});
   const {id}=broker.create(input,context.sessionID);const result=await broker.wait(id,context.signal);return {content:JSON.stringify(result)};
 }})));
 return async()=>{broker.dispose();for(const registration of registrations)await registration.dispose();};
}});
