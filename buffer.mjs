export function createSecretBuffer(maxBytes=2048){
 let value=[],cursor=0,reveal=false;
 return {
  insert(text){if(typeof text!=='string'||/[\x00-\x1f\x7f]/.test(text))return false;const chars=Array.from(text);const next=[...value.slice(0,cursor),...chars,...value.slice(cursor)];if(Buffer.byteLength(next.join(''),'utf8')>maxBytes)return false;value=next;cursor+=chars.length;return true;},
  backspace(){if(cursor)value.splice(--cursor,1);},delete(){value.splice(cursor,1);},left(){cursor=Math.max(0,cursor-1);},right(){cursor=Math.min(value.length,cursor+1);},home(){cursor=0;},end(){cursor=value.length;},
  get length(){return value.length;},get cursor(){return cursor;},get revealed(){return reveal;},
  reveal(state){reveal=!!state;},display(){return reveal?value.join(''):'•'.repeat(value.length);},
  // The storage callback is local; its return value must never contain the value.
  async save(callback){const text=value.join('');try{return await callback(text);}finally{value.fill('');value=[];cursor=0;reveal=false;}},
  clear(){value.fill('');value=[];cursor=0;reveal=false;},
 };
}
