import {randomUUID} from 'node:crypto';
export const REQUEST_SCHEMA={type:'object',properties:{name:{type:'string',maxLength:64},service:{type:'string',maxLength:80},destination:{type:'string',enum:['ask','env','windows']},envFile:{type:'string',maxLength:80}},required:['name'],additionalProperties:false};
export function validateRequest(input) {
 if(!input||typeof input!=='object'||Object.keys(input).some(key=>!['name','service','destination','envFile'].includes(key)))throw new Error('invalid_request');
 if(!/^[A-Z_][A-Z0-9_]{0,63}$/.test(input.name??''))throw new Error('invalid_name');
 if(input.service!==undefined&&(typeof input.service!=='string'||input.service.length>80||/[\x00-\x1f\x7f\x1b]/.test(input.service)))throw new Error('invalid_service');
 if(!['ask','env','windows'].includes(input.destination??'ask'))throw new Error('invalid_destination');
 if(!/^\.env(?:\.[A-Za-z0-9_-]+)?$/.test(input.envFile??'.env'))throw new Error('invalid_file');
 return {name:input.name,service:input.service??input.name,destination:input.destination??'ask',envFile:input.envFile??'.env'};
}
export function createBroker(directory) {
 const requests=new Map();
 function finish(id,client,status,destination){const item=requests.get(id);if(!item||item.client!==client||item.status!=='pending')return false;if(!['saved','cancelled','error'].includes(status))return false;item.status=status;item.destination=['env','windows'].includes(destination)?destination:undefined;item.resolve?.({status:item.status,destination:item.destination});return true;}
 return {
  create(input,sessionID){const info=validateRequest(input);const id=randomUUID();const item={...info,id,directory,sessionID,status:'pending',created:Date.now()};requests.set(id,item);return {id};},
  pending(sessionID){return [...requests.values()].filter(item=>item.sessionID===sessionID&&item.status==='pending'&&Date.now()-item.created<600000).map(({client,resolve,...item})=>item);},
  claim(id,client){const item=requests.get(id);if(!item||item.status!=='pending'||item.client||!client)return {claimed:false};item.client=client;return {claimed:true};},
  finish,
  status(id){const item=requests.get(id);return {status:item?.status??'missing',destination:item?.destination};},
  wait(id,signal){const item=requests.get(id);if(!item)return Promise.resolve({status:'missing'});return new Promise(resolve=>{let settled=false;const done=value=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);resolve(value);};const cancel=()=>{item.status='cancelled';done({status:'cancelled'});};const timer=setTimeout(cancel,600000);item.resolve=done;if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});if(item.status!=='pending')done({status:item.status,destination:item.destination});});},
  dispose(){for(const item of requests.values())if(item.status==='pending'){item.status='cancelled';item.resolve?.({status:'cancelled'});}requests.clear();},
 };
}
