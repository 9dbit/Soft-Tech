import {randomUUID} from 'node:crypto';
import {getSampleCurrency,simulateSample} from './commercial-v2.mjs';
const fail=code=>{throw Error(code);};
const keys=(x,allowed)=>{if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!allowed.includes(k))||allowed.some(k=>!Object.hasOwn(x,k)))fail('INVALID_FIELDS');};
const minor=x=>{if(typeof x!=='string'||!/^(0|[1-9][0-9]{0,23})$/.test(x))fail('INVALID_AMOUNT');return x;};
const time=x=>{if(!Number.isSafeInteger(x)||x<0)fail('INVALID_EFFECTIVE_DATE');return x;};
export const samplePolicies=w=>Array.isArray(w.commercial_v2_policies)?w.commercial_v2_policies:[];
export const sampleApprovals=w=>Array.isArray(w.commercial_v2_approvals)?w.commercial_v2_approvals:[];
function operator(w,id){const o=w.operators.find(x=>x.id===id&&x.environment==='development');if(!o)fail('OPERATOR_NOT_FOUND');return o;}
function scope(w,operatorId,gameId){
 if(operatorId===null){if(gameId!==null)fail('INVALID_POLICY_SCOPE');return;}
 const op=operator(w,operatorId);
 if(gameId!==null&&!op.games.includes(gameId))fail('GAME_NOT_ALLOWED');
}
function scopeKey(p){return JSON.stringify([p.operator_id,p.game_id]);}
export function draftPolicy(w,input,actor,now){
 keys(input,['operator_id','game_id','expected_version','model','fee_bps','fixed_invoice_minor','effective_at']);
 scope(w,input.operator_id,input.game_id);
 if(!['owner'].includes(actor))fail('DEVELOPMENT_PERMISSION_DENIED');
 if(!['gross_usage','net_consumption','purchase_revenue','fixed_usage'].includes(input.model))fail('INVALID_BILLING_MODEL');
 if(!Number.isInteger(input.fee_bps)||input.fee_bps<0||input.fee_bps>10000)fail('INVALID_FEE_BPS');
 minor(input.fixed_invoice_minor);time(now);const effectiveAt=input.effective_at===null?now:time(input.effective_at);
 const all=samplePolicies(w),mine=all.filter(p=>scopeKey(p)===scopeKey(input)),previous=mine.at(-1);
 if(input.expected_version!==(previous?.version??0))fail('STALE_VERSION');
 if(effectiveAt<now||previous&&effectiveAt<previous.effective_at)fail('INVALID_EFFECTIVE_DATE');
 if(mine.length>=30||all.length>=300)fail('DEVELOPMENT_LIMIT');
 const p={...input,effective_at:effectiveAt,policy_id:'bp_'+randomUUID(),version:(previous?.version??0)+1,created_at:now,created_by:actor,synthetic_only:true,commercial_invoice_eligible:false};
 delete p.expected_version;
 w.commercial_v2_policies=[...all,p];
 return p;
}
export function approvePolicy(w,id,actor,now){
 if(actor!=='approver')fail('DEVELOPMENT_PERMISSION_DENIED');
 const p=samplePolicies(w).find(x=>x.policy_id===id);
 if(!p)fail('POLICY_NOT_FOUND');
 const all=sampleApprovals(w);
 if(all.some(x=>x.policy_id===id))fail('POLICY_ALREADY_APPROVED');
 time(now);if(now<p.created_at)fail('INVALID_EFFECTIVE_DATE');
 // Role-switch rehearsal only. This is not real independent-person approval.
 const approval={policy_id:id,approved_at:now,approved_by:actor,synthetic_only:true};
 w.commercial_v2_approvals=[...all,approval];return approval;
}
export function resolvePolicy(w,operatorId,gameId,at){
 scope(w,operatorId,gameId);if(operatorId===null||gameId===null)fail('INVALID_POLICY_SCOPE');
 time(at);
 const approvals=new Map(sampleApprovals(w).map(x=>[x.policy_id,x]));
 const rank=p=>p.operator_id===operatorId&&p.game_id===gameId?3:p.operator_id===operatorId&&p.game_id===null?2:p.operator_id===null&&p.game_id===null?1:0;
 const matches=samplePolicies(w).filter(p=>rank(p)&&p.effective_at<=at&&approvals.has(p.policy_id)&&approvals.get(p.policy_id).approved_at<=at);
 matches.sort((a,b)=>rank(b)-rank(a)||b.effective_at-a.effective_at||b.version-a.version);
 if(!matches.length)fail('APPROVED_POLICY_REQUIRED');
 return structuredClone(matches[0]);
}
export function simulatePolicy(w,input,now){
 keys(input,['operator_id','game_id','currency_version','gross_minor','returns_minor','purchase_invoice_minor','access_count']);
 const selected=resolvePolicy(w,input.operator_id,input.game_id,now);
 getSampleCurrency(w,input.operator_id,input.currency_version);
 const {game_id,...basis}=input;
 const result=simulateSample(w,{...basis,model:selected.model,fee_bps:selected.fee_bps,fixed_invoice_minor:selected.fixed_invoice_minor});
 return {...result,game_id,policy_snapshot:selected,policy_version:selected.version,policy_id:selected.policy_id,simulation_at:now,commercial_invoice_eligible:false};
}
