// Nonpayable finance workflow rehearsal. No external accounts, transfer,
// payable document, actual tax, purchase evidence or production integration.
import {randomUUID} from 'node:crypto';
import {sampleInvoicePreview,csvCell} from './analytics-v2.mjs';
const fail=code=>{throw Error(code);};
const flags=Object.freeze({synthetic_only:true,nonpayable:true,commercial_invoice_eligible:false,production_enabled:false});
const role=(actual,expected)=>{if(actual!==expected)fail('DEVELOPMENT_PERMISSION_DENIED');};
const time=x=>{if(!Number.isSafeInteger(x)||x<0)fail('INVALID_TIME');};
const request=x=>{if(typeof x!=='string'||!/^test_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x))fail('INVALID_REQUEST_ID');};
const amount=x=>{if(typeof x!=='string'||!/^[1-9][0-9]{0,47}$/.test(x))fail('INVALID_AMOUNT');return BigInt(x);};
function exact(x,keys){if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k)))fail('INVALID_FIELDS');}
const records=w=>Array.isArray(w.commercial_v2_finance_rehearsals)?w.commercial_v2_finance_rehearsals:[];
const events=w=>Array.isArray(w.commercial_v2_finance_events)?w.commercial_v2_finance_events:[];
function get(w,id){const item=records(w).find(r=>r.id===id);if(!item)fail('REHEARSAL_NOT_FOUND');return item;}
function state(w,item){
 const trail=events(w).filter(e=>e.rehearsal_id===item.id);
 let phase='draft',payment=0n,credits=0n;
 const original=BigInt(item.snapshot.fee_minor);
 for(const e of trail){
  if(e.action==='submit')phase='pending_approval';
  if(e.action==='approve')phase='approved_sample';
  if(e.action==='void')phase='void';
  if(e.action==='record_sample_payment')payment+=BigInt(e.amount_minor);
  if(e.action==='record_sample_credit')credits+=BigInt(e.amount_minor);
 }
 const remaining=phase==='void'?0n:original-payment-credits;
 if(remaining<0n)fail('INVALID_REHEARSAL_HISTORY');
 const status=phase==='approved_sample'?(remaining===0n?'closed_sample':payment>0n?'partially_recorded':credits>0n?'adjusted_sample':phase):phase;
 return {...structuredClone(item),status,phase,original_minor:String(original),simulated_payment_minor:String(payment),simulated_credit_minor:String(credits),sample_remaining_minor:String(remaining),events:structuredClone(trail),...flags};
}
export function listFinanceRehearsals(w){return records(w).map(r=>state(w,r));}
export function financeRehearsal(w,id){return state(w,get(w,id));}
export function createFinanceRehearsal(w,input,actor,now){
 role(actor,'owner');time(now);exact(input,['run_id','request_id']);request(input.request_id);
 const prior=records(w).find(r=>r.request_id===input.request_id);
 if(prior){
  if(prior.snapshot.run_id!==input.run_id)fail('IDEMPOTENCY_CONFLICT');
  return {created:false,rehearsal:state(w,prior)};
 }
 if(records(w).some(r=>r.snapshot.run_id===input.run_id))fail('RUN_ALREADY_ALLOCATED');
 if(records(w).length>=50)fail('DEVELOPMENT_LIMIT');
 const snapshot=sampleInvoicePreview(w,input.run_id);
 if(BigInt(snapshot.fee_minor)<=0n)fail('POSITIVE_SAMPLE_TOTAL_REQUIRED');
 // Only sample sources, not an invoice or a receivable.
 const item={id:'fr_'+randomUUID(),number:'SAMPLE-'+String(records(w).length+1).padStart(4,'0'),request_id:input.request_id,created_at:now,created_by:actor,snapshot:structuredClone(snapshot),...flags};
 w.commercial_v2_finance_rehearsals=[...records(w),item];
 return {created:true,rehearsal:state(w,item)};
}
export function appendFinanceEvent(w,id,input,actor,now){
 time(now);
 const action=input?.action;
 if(!['submit','approve','void','record_sample_payment','record_sample_credit'].includes(action))fail('INVALID_ACTION');
 const monetary=action==='record_sample_payment'||action==='record_sample_credit';
 exact(input,monetary?['action','request_id','amount_minor']:['action','request_id']);
 role(actor,['approve','record_sample_credit'].includes(action)?'approver':'owner');
 request(input.request_id);
 const current=get(w,id),value=monetary?String(amount(input.amount_minor)):null;
 const prior=events(w).find(e=>e.request_id===input.request_id);
 if(prior){
  if(prior.rehearsal_id!==id||prior.action!==action||prior.amount_minor!==value||prior.actor!==actor)fail('IDEMPOTENCY_CONFLICT');
  return {created:false,rehearsal:state(w,current)};
 }
 if(events(w).length>=500)fail('DEVELOPMENT_LIMIT');
 const v=state(w,current);
 if(now<current.created_at||v.events.some(e=>e.created_at>now))fail('INVALID_TIME');
 if(action==='submit'&&v.phase!=='draft'||action==='approve'&&v.phase!=='pending_approval'||action==='void'&&!['draft','pending_approval'].includes(v.phase)||monetary&&(v.phase!=='approved_sample'||BigInt(value)>BigInt(v.sample_remaining_minor)))fail('INVALID_REHEARSAL_TRANSITION');
 const event={id:'fe_'+randomUUID(),rehearsal_id:id,request_id:input.request_id,action,actor,amount_minor:value,created_at:now,...flags};
 w.commercial_v2_finance_events=[...events(w),event];
 return {created:true,rehearsal:state(w,current)};
}
export function financeRehearsalCSV(w,id){
 const r=financeRehearsal(w,id);
 const columns=['sample_number','rehearsal_id','run_id','action','event_id','actor','amount_minor','currency','scale','timestamp','nonpayable'];
 const rows=[[r.number,r.id,r.snapshot.run_id,'original_snapshot','',r.created_by,r.original_minor,r.snapshot.invoice_currency,r.snapshot.invoice_scale,r.created_at,true],...r.events.map(e=>[r.number,r.id,r.snapshot.run_id,e.action,e.id,e.actor,e.amount_minor,r.snapshot.invoice_currency,r.snapshot.invoice_scale,e.created_at,true])];
 return [columns.join(','),...rows.map(row=>row.map(csvCell).join(','))].join('\r\n')+'\r\n';
}
