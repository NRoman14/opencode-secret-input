import {REQUEST_SCHEMA} from './broker.mjs';
const object=(properties={},required=[])=>({type:'object',properties,required,additionalProperties:false});
const string={type:'string'}, id=object({id:string},['id']);
const status=object({status:string,destination:string},['status']);
export const Secrets={id:'personal.secret-entry',methods:{
 request:{input:object({sessionID:string,request:REQUEST_SCHEMA},['sessionID','request']),output:id},
 pending:{input:object({sessionID:string},['sessionID']),output:object({requests:{type:'array',items:{type:'object'}}},['requests'])},
 claim:{input:object({id:string,client:string},['id','client']),output:object({claimed:{type:'boolean'}},['claimed'])},
 finish:{input:object({id:string,client:string,status:{type:'string',enum:['saved','cancelled','error']},destination:{type:'string',enum:['env','windows']}},['id','client','status']),output:object({accepted:{type:'boolean'}},['accepted'])},
 status:{input:id,output:status},
},events:{}};
