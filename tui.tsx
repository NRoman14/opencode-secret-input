import {Plugin} from '@opencode/plugin/tui';
import {type BoxRenderable,type KeyEvent} from '@opentui/core';
import {createSignal,onCleanup} from 'solid-js';
import {randomUUID} from 'node:crypto';
import {Secrets} from './rpc.mjs';
import {createSecretBuffer} from './buffer.mjs';
import {exists,saveSecret,targetFor} from './storage.mjs';

const messages:Record<string,string>={exists:'La clave ya existe. Vuelve a abrir para confirmar su sustitución.',tracked_file:'El archivo está versionado en Git. Elige otro .env o Credenciales de Windows.',unsafe_file:'El destino no es un archivo local seguro.',changed_file:'El archivo cambió mientras se guardaba. No se ha sobrescrito.',env_quotes:'Esta combinación de comillas no se puede guardar en .env. Usa Credenciales de Windows.',multiline_existing:'La variable existente ocupa varias líneas; no se modificó.',invalid_value:'Introduce una clave de una sola línea, de hasta 2048 bytes.',platform_unsupported:'Credenciales de Windows no está disponible aquí. Elige .env.'};
export default Plugin.define({id:'personal.secret-entry.cli',setup(context){
 const rpc=context.client.rpc(Secrets),client=randomUUID();let busy=false,disposed=false,closeActive:(()=>void)|undefined;
 const current=()=>{const route=context.ui.router.current();return route.type==='session'?context.data.session.get(route.sessionID):undefined;};
 function collect(request:any,target:any,overwrite:boolean):Promise<string>{
  return new Promise(resolveResult=>{
   let completed=false,saving=false,root:BoxRenderable|undefined,eyeTimer:ReturnType<typeof setTimeout>|undefined;
   const buffer=createSecretBuffer();const [revision,update]=createSignal(0),[error,setError]=createSignal('');
   const redraw=()=>update(value=>value+1);
   const conceal=()=>{clearTimeout(eyeTimer);buffer.reveal(false);redraw();};
   const reveal=()=>{if(saving)return;buffer.reveal(true);redraw();clearTimeout(eyeTimer);eyeTimer=setTimeout(conceal,5000);};
   const finish=(status:string)=>{if(completed)return;completed=true;clearInterval(heartbeat);buffer.clear();conceal();resolveResult(status);};
   const cancel=()=>{if(completed||saving)return;finish('cancelled');context.ui.dialog.clear();};
   const save=async()=>{if(completed||saving||!buffer.length)return;conceal();saving=true;setError('Guardando…');try{const active:any=await rpc.status({id:request.id},{location:{directory:request.directory}});if(active.status!=='pending'){saving=false;cancel();return;}await buffer.save((value:string)=>saveSecret(target,value,overwrite));finish('saved');context.ui.dialog.clear();}catch(failure:any){saving=false;setError(messages[failure?.code]??'No se pudo guardar la clave. No se ha mostrado su valor.');redraw();}};
   closeActive=cancel;
   const heartbeat=setInterval(()=>{void rpc.status({id:request.id},{location:{directory:request.directory}}).then((state:any)=>{if(state.status!=='pending'&&!saving)cancel();}).catch(()=>{if(!saving)cancel();});},1000);
   context.ui.dialog.show(()=>{
    context.ui.dialog.set({size:'large',centered:true});
    context.keymap.layer(()=>({mode:'modal',priority:1000,commands:[{bind:'escape',run:cancel},{bind:'return',run:save}]}));
    const events=context.renderer as unknown as {on:(name:string,fn:(...args:any[])=>void)=>void;off:(name:string,fn:(...args:any[])=>void)=>void};
    const focusChanged=()=>{if(context.renderer.currentFocusedRenderable!==root)conceal();};
    events.on('blur',conceal);events.on('focused_renderable',focusChanged);
    const timer=setTimeout(()=>root?.focus(),0);
    onCleanup(()=>{clearTimeout(timer);clearTimeout(eyeTimer);events.off('blur',conceal);events.off('focused_renderable',focusChanged);buffer.clear();});
    const key=(event:KeyEvent)=>{
     event.preventDefault();event.stopPropagation();if(saving)return;conceal();
     if(event.name==='backspace')buffer.backspace();else if(event.name==='delete')buffer.delete();else if(event.name==='left')buffer.left();else if(event.name==='right')buffer.right();else if(event.name==='home')buffer.home();else if(event.name==='end')buffer.end();else if(event.ctrl&&event.name==='u')buffer.clear();else if(!event.ctrl&&!event.meta&&!event.super&&event.eventType!=='release'){const text=event.name==='space'?' ':event.sequence;if(text&&!/[\x00-\x1f\x7f\x1b]/.test(text))buffer.insert(text);}
     redraw();
    };
    return <box padding={1} gap={1}>
      <text fg={context.theme.text.base}><b>{request.service} · introducir clave</b></text>
      <text fg={context.theme.text.muted} wrapMode='word'>{request.name}{'\n'}{target.kind==='env'?target.path:'Credenciales de Windows · '+target.target}</text>
      <box ref={value=>{root=value;}} focusable height={3} border borderStyle='single' borderColor={context.theme.text.muted} flexDirection='row' onMouseDown={()=>root?.focus()} onKeyDown={key}
       onPaste={event=>{event.preventDefault();event.stopPropagation();if(!saving){conceal();if(!buffer.insert(new TextDecoder().decode(event.bytes)))setError(messages.invalid_value);redraw();}}}>
       <text flexGrow={1} wrapMode='none' truncate fg={context.theme.text.base}>{(()=>{revision();return buffer.length?buffer.display():'Pega la clave aquí';})()}</text>
       <text width={6} fg={context.theme.text.base} onMouseDown={event=>{event.stopPropagation();if(event.button===0)reveal();}} onMouseUp={conceal} onMouseOut={conceal} onMouseDragEnd={conceal}>[ {'\uf06e'} ]</text>
      </box>
      <text fg={context.theme.text.muted}>Mantén pulsado el ojo para ver · Ctrl+U borra · Enter guarda · Esc cancela</text>
      <text fg={context.theme.text.muted} wrapMode='word'>{error()}</text>
      <box flexDirection='row' gap={3}><text fg={context.theme.text.base} onMouseUp={event=>{event.stopPropagation();if(event.button===0)void save();}}>[Guardar]</text><text fg={context.theme.text.muted} onMouseUp={event=>{event.stopPropagation();if(event.button===0)cancel();}}>[Cancelar]</text></box>
    </box>;
   },()=>{finish('cancelled');closeActive=undefined;});
  });
 }
 async function handle(request:any){
  let destination=request.destination;const options={location:{directory:request.directory}};
  try{
   if(destination==='ask')destination=await context.ui.dialog.select({title:request.service+' · dónde guardar',options:[{title:request.envFile+' del proyecto',value:'env',description:'El valor se guardará en disco, fuera del historial del chat'},{title:'Credenciales de Windows',value:'windows',description:'Almacén del usuario; requiere una integración para consumirla'}]});
   if(!destination){await rpc.finish({id:request.id,client,status:'cancelled'},options);return;}
   const target=await targetFor(request.directory,{name:request.name,service:request.service,envFile:request.envFile,destination},destination);
   const existing=await exists(target);let overwrite=false;
   if(existing){overwrite=!!(await context.ui.dialog.confirm({title:'La clave ya existe',message:`¿Sustituir ${request.name} en ${destination==='env'?request.envFile:'Credenciales de Windows'}? No se mostrará el valor anterior.`}));if(!overwrite){await rpc.finish({id:request.id,client,status:'cancelled'},options);return;}}
   const status=await collect(request,target,overwrite);await rpc.finish({id:request.id,client,status,destination},options);
  }catch(error:any){context.ui.toast.show({title:'Guardar clave',message:messages[error?.code]??'No se pudo abrir o guardar la credencial.',variant:'error'});await rpc.finish({id:request.id,client,status:'error'},options).catch(()=>{});}
 }
 async function poll(){if(busy||disposed)return;const session=current();if(!session)return;busy=true;try{const options={location:session.location};const result:any=await rpc.pending({sessionID:session.id},options);const request=result.requests?.find((item:any)=>!item.client);if(request){const claim:any=await rpc.claim({id:request.id,client},options);if(claim.claimed)await handle(request);}}catch{}finally{busy=false;}}
 const timer=setInterval(()=>void poll(),700);
 context.keymap.layer(()=>({mode:'global',commands:[{id:'personal.secrets.manual',title:'Guardar una clave sin enviarla al modelo',palette:true,slash:{name:'guardar-clave'},run:async()=>{
  const session=current();if(!session||busy)return;busy=true;let name:string|undefined;try{name=await context.ui.dialog.prompt({title:'Nombre de la variable (no pegues aquí la clave)',value:'CONTEXT7_API_KEY'});}finally{busy=false;}if(!name)return;
  try{await rpc.request({sessionID:session.id,request:{name,service:name==='CONTEXT7_API_KEY'?'Context7':name,destination:'ask'}},{location:session.location});void poll();}catch{context.ui.toast.show({message:'No se pudo solicitar la entrada. Usa un nombre de variable válido.',variant:'error'});}
 }}]}));
 return()=>{disposed=true;clearInterval(timer);closeActive?.();};
}});
