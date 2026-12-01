import {randomUUID} from 'node:crypto';
import {getSampleCurrency} from './commercial-v2.mjs';
import {samplePlayers} from './workspace-v2.mjs';
import {resolvePolicy} from './policy-v2.mjs';
import {reconcileSyntheticBatch} from '../sdk/reconciliation.mjs';
const fail=code=>{throw Error(code);};
export const sampleUsageRuns=w=>Array.isArray(w.commercial_v2_usage_runs)?w.commercial_v2_usage_runs:[];
const scenarios=['matched','missing','duplicate','amount','currency','pending','reversed','unexpected','mixed'];
export function runSampleUsage(w,input,now){
 if(!input||Array.isArray(input)||typeof input!=='object'||Object.keys(input).some(k=>!['request_id','operator_id','game_id','currency_version','scenario','player_id'].includes(k))||['request_id','operator_id','game_id','currency_version','scenario'].some(k=>!Object.hasOwn(input,k)))fail('INVALID_FIELDS');
 if(typeof input.request_id!=='string'||!/^test_[a-f0-9-]{36}$/.test(input.request_id))fail('INVALID_REQUEST_ID');
 if(!scenarios.includes(input.scenario))fail('INVALID_SCENARIO');
 const op=w.operators.find(o=>o.id===input.operator_id&&o.environment==='development');
 if(!op)fail('OPERATOR_NOT_FOUND');
 if(!op.games.includes(input.game_id))fail('GAME_NOT_ALLOWED');
 const player=input.player_id===undefined?null:samplePlayers(w).find(p=>p.operator_id===op.id&&p.player_id===input.player_id&&p.synthetic_only===true);
 if(input.player_id!==undefined&&!player)fail('PLAYER_NOT_FOUND');
 if(!Number.isSafeInteger(input.currency_version)||input.currency_version<1||!Number.isSafeInteger(now)||now<0)fail('INVALID_VERSION');
 const previous=sampleUsageRuns(w).find(r=>r.request_id===input.request_id);
 if(previous){
  if(['operator_id','game_id','currency_version','scenario','player_id'].some(k=>previous[k]!==input[k]))fail('IDEMPOTENCY_CONFLICT');
  return previous;
 }
 if(sampleUsageRuns(w).length>=50)fail('DEVELOPMENT_LIMIT');
 const config=getSampleCurrency(w,op.id,input.currency_version);
 let policy=null;
 try{policy=resolvePolicy(w,op.id,input.game_id,now);}catch(e){if(e.message!=='APPROVED_POLICY_REQUIRED')throw e;}
 const runId='test_'+randomUUID();
 const provider=[],receipts=[];
 const fixture=(n,scenario)=>{
  const common={reference:runId+'_'+n,operator_id:op.id,game_id:input.game_id,session_id:'test_session_'+randomUUID(),currency:config.transaction.code,scale:config.transaction.scale,gross_minor:'1000',returns_minor:'200',state:'completed',synthetic_only:true};
  const p={...common,id:'test_usage_'+randomUUID()},r={...common,id:'test_receipt_'+randomUUID()};
  if(scenario==='pending'){p.state='pending';r.state='pending';}
  if(scenario==='reversed'){p.state='reversed';r.state='reversed';p.returns_minor='1000';r.returns_minor='1000';}
  if(scenario==='amount')r.gross_minor='1001';
  if(scenario==='currency')r.currency=p.currency==='TESTALT'?'TESTOTHER':'TESTALT';
  if(scenario!=='unexpected')provider.push(p);
  if(scenario!=='missing')receipts.push(r);
  if(scenario==='duplicate')receipts.push({...r,id:'test_receipt_'+randomUUID()});
 };
 const selected=input.scenario==='mixed'?scenarios.filter(s=>s!=='mixed'):[input.scenario];
 selected.forEach((s,i)=>fixture(i,s));
 const result=reconcileSyntheticBatch({operator_id:op.id,game_id:input.game_id,usage:provider,receipts});
 const record={...input,run_id:runId,created_at:now,currency_snapshot:structuredClone(config),policy_snapshot:policy,player_snapshot:player?{player_id:player.player_id,fingerprint:player.fingerprint}:null,provider,operator_fixture_receipts:receipts,result,synthetic_only:true,commercial_invoice_eligible:false,production_enabled:false};
 w.commercial_v2_usage_runs=[...sampleUsageRuns(w),record];
 return record;
}
