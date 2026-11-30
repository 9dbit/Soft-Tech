// Local reference QA worker. Never loaded by a hosted server or production.
import {referenceTestWalletURL} from './identity-v2-test.mjs';
export function startReferenceReconciliationWorker(core,{operatorIds,pollMs=1000}={}){
 if(!referenceTestWalletURL(core.env)||!core.evidenceRehearsal||core.deploymentIdentity.environment!=='sandbox')throw Error('LOCAL_REFERENCE_WORKER_REQUIRED');
 if(!Array.isArray(operatorIds)||!operatorIds.length||operatorIds.length>20||new Set(operatorIds).size!==operatorIds.length||!Number.isSafeInteger(pollMs)||pollMs<20||pollMs>60000)throw Error('INVALID_WORKER_CONFIG');
 const ids=[...operatorIds];
 for(const id of ids)if(core.evidenceRehearsal.op(id).wallet_mode!=='seamless')throw Error('REFERENCE_OPERATOR_REQUIRED');
 let timer=null,stopped=false,polls=0,lastSlot=null,lastResults=[],failures=0;
 const poll=()=>{
  if(stopped)return;
  polls++;lastSlot=Math.floor(core.clock()/3600000);
  lastResults=ids.map(operator_id=>{
   try{
    const reports=core.evidenceRehearsal.runDue(operator_id);
    return {operator_id,status:'ok',checks_created:reports.length};
   }catch{
    failures++;return {operator_id,status:'error',code:'RECONCILIATION_TICK_FAILED'};
   }
  });
  // Durable (statement, hour) claims are written in the same transaction as
  // checks. A retry cannot produce duplicate scheduled checks for that slot.
  timer=setTimeout(poll,pollMs);
 };
 timer=setTimeout(poll,0);
 return {
  stop(){stopped=true;clearTimeout(timer);},
  status(){return {running:!stopped,polls,last_slot:lastSlot,failures,operators:structuredClone(lastResults),synthetic_only:true,commercial_invoice_eligible:false};}
 };
}
