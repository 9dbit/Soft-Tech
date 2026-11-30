import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fail} from './security.mjs';
import {normalizeDisplayConfig} from '../sdk/currency-display.mjs';

export function identityTestEnabled(env){
 if(env.CORE_V2_IDENTITY_TEST_ONLY===undefined||env.CORE_V2_IDENTITY_TEST_ONLY==='false')return false;
 if(env.CORE_V2_IDENTITY_TEST_ONLY!=='true'||env.NODE_ENV!=='test'||env.CORE_ENVIRONMENT!=='sandbox'||Object.keys(env).some(k=>k.startsWith('RAILWAY_')&&env[k]))throw Error('V2 identity is restricted to explicit local sandbox tests');
 return true;
}

export function referenceTestWalletURL(env){
 if(env.CORE_V2_REFERENCE_TEST_ONLY===undefined||env.CORE_V2_REFERENCE_TEST_ONLY==='false')return null;
 if(env.CORE_V2_REFERENCE_TEST_ONLY!=='true'||env.CORE_V2_EVIDENCE_TEST_ONLY!=='true'||!identityTestEnabled(env))throw Error('V2 reference operator requires explicit local sandbox evidence test');
 let url;
 try{url=new URL(env.CORE_V2_REFERENCE_WALLET_URL);}catch{throw Error('Explicit loopback reference wallet required');}
 if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.username||url.password||url.search||url.hash||url.pathname!=='/wallet'||env.CORE_ALLOWED_WALLET_ORIGINS!==url.origin)throw Error('Exact loopback reference wallet and allowlist required');
 return url.href;
}

export class IdentityRehearsal {
 constructor(core){
  if(!identityTestEnabled(core.env)||core.deploymentIdentity.environment!=='sandbox')throw Error('V2 identity test boundary');
  this.core=core;
  core.transaction(()=>core.db.exec(readFileSync(new URL('./identity-v2-test.sql',import.meta.url),'utf8')));
 }
 allowed(op){
  const base=/^op_v2test_[a-z0-9]{1,40}$/.test(op.id)&&op.internal===1&&op.environment==='sandbox'&&op.currency==='VCOIN'&&op.wallet_protocol_version===2;
  if(!base)return false;
  if(op.wallet_mode==='sandbox')return true;
  const url=referenceTestWalletURL(this.core.env);
  return !!url&&/^op_v2test_ref[a-z0-9]{1,36}$/.test(op.id)&&op.wallet_mode==='seamless'&&op.wallet_url===url;
 }
 validateOperator(op){
  if(!this.allowed(op))fail(403,'V2_SYNTHETIC_OPERATOR_REQUIRED');
 }
 validateReference(ref){
  if(typeof ref!=='string'||!/^TEST-P[0-9]{6}$/.test(ref))fail(422,'V2_SYNTHETIC_PLAYER_REQUIRED');
 }
 // Internal test helper only. Never routed through public staff/operator APIs.
 saveDisplay(operatorId,input){
  const c=this.core,op=c.operator(operatorId);this.validateOperator(op);
  if(!input||!Number.isSafeInteger(input.expected_version)||input.expected_version<0)fail(422,'INVALID_VERSION');
  if(Object.keys(input).some(k=>!['expected_version','transaction','display','locale','rounding'].includes(k)))fail(422,'INVALID_FIELDS');
  let config;try{config=normalizeDisplayConfig(input);}catch(e){fail(422,e.message);}
  if(config.transaction.code!==op.currency||config.transaction.scale!==op.scale)fail(422,'SESSION_CURRENCY_MISMATCH');
  return c.transaction(()=>{
   const previous=c.get('SELECT version,effective_at FROM v2_test_currency_versions WHERE operator_id=? ORDER BY version DESC LIMIT 1',op.id);
   if((previous?.version??0)!==input.expected_version)fail(409,'STALE_VERSION');
   const now=c.clock();
   if(!Number.isSafeInteger(now)||now<0||previous&&now<previous.effective_at)fail(422,'INVALID_EFFECTIVE_DATE');
   const version=input.expected_version+1;
   c.run('INSERT INTO v2_test_currency_versions VALUES(?,?,?,?)',op.id,version,JSON.stringify(config),now);
   return {version,...config};
  });
 }
 // Must run inside the existing launch transaction, after creating the legacy
 // player/session. This creates no new wallet, balance or ledger entry.
 capture(op,playerRef,sessionId){
  this.validateOperator(op);this.validateReference(playerRef);
  const c=this.core;
  const currency=c.get('SELECT * FROM v2_test_currency_versions WHERE operator_id=? ORDER BY version DESC LIMIT 1',op.id);
  if(!currency)fail(409,'V2_CURRENCY_CONFIG_REQUIRED');
  const cfg=JSON.parse(currency.config_json);
  if(cfg.transaction.code!==op.currency||cfg.transaction.scale!==op.scale)fail(409,'SESSION_CURRENCY_MISMATCH');
  const old=c.all('SELECT id,created_at FROM players WHERE operator_id=? AND player_ref=? ORDER BY created_at,id',op.id,playerRef);
  if(!old.length)fail(409,'V2_LEGACY_PLAYER_REQUIRED');
  const existing=c.all('SELECT DISTINCT a.identity_id FROM v2_test_identity_aliases a JOIN players p ON p.id=a.legacy_player_id WHERE a.operator_id=? AND p.operator_id=? AND p.player_ref=?',op.id,op.id,playerRef);
  if(existing.length>1)fail(409,'V2_IDENTITY_CONFLICT');
  const identity=existing[0]?.identity_id??'xp_'+randomUUID();
  if(!existing.length)c.run('INSERT INTO v2_test_identities VALUES(?,?,?,?,?)',identity,op.id,'xf_'+randomUUID(),'sandbox',old[0].created_at);
  for(const row of old)c.run('INSERT OR IGNORE INTO v2_test_identity_aliases VALUES(?,?,?)',row.id,op.id,identity);
  c.run('INSERT INTO v2_test_session_snapshots VALUES(?,?,?,?)',sessionId,op.id,identity,currency.version);
  return this.view(sessionId,op.id);
 }
 // Run inside the existing redemption transaction after the original session
 // has become active. A repeated redemption returns the original evidence.
 meterAccess(sessionId,operatorId){
  const c=this.core;
  const row=c.get('SELECT v.*,s.game_id,s.status,s.redeem_request FROM v2_test_session_snapshots v JOIN sessions s ON s.id=v.session_id WHERE v.session_id=? AND v.operator_id=?',sessionId,operatorId);
  if(!row)return null;
  if(row.status!=='active'||!row.redeem_request)fail(409,'V2_ACCESS_NOT_REDEEMED');
  let old=c.get('SELECT * FROM v2_test_access_evidence WHERE session_id=? AND operator_id=?',sessionId,operatorId);
  if(!old){
   const usageId='xu_'+randomUUID();
   c.run('INSERT INTO v2_test_access_evidence VALUES(?,?,?,?,?,?,?)',sessionId,usageId,operatorId,row.identity_id,row.game_id,row.currency_version,c.clock());
   old=c.get('SELECT * FROM v2_test_access_evidence WHERE session_id=? AND operator_id=?',sessionId,operatorId);
  }
  return {usage_id:old.usage_id,session_id:old.session_id,operator_id:old.operator_id,xdplay_player_id:old.identity_id,game_id:old.game_id,currency_version:old.currency_version,redeemed_at:old.redeemed_at,synthetic_only:true,commercial_invoice_eligible:false};
 }
 // Compare the existing protected local session source with the independent
 // access journal. No new launch, wallet operation or financial evidence.
 reconcileAccess(operatorId){
  const c=this.core,op=c.operator(operatorId);this.validateOperator(op);
  return c.transaction(()=>{
   const snapshots=c.all('SELECT v.session_id,v.operator_id,v.identity_id,v.currency_version,s.game_id,s.redeem_request,s.created_at,s.expires_at,a.usage_id,a.operator_id AS evidence_operator,a.identity_id AS evidence_identity,a.game_id AS evidence_game,a.currency_version AS evidence_currency_version,a.redeemed_at FROM v2_test_session_snapshots v JOIN sessions s ON s.id=v.session_id LEFT JOIN v2_test_access_evidence a ON a.session_id=v.session_id WHERE v.operator_id=? ORDER BY v.session_id LIMIT 1001',operatorId);
   const complete=snapshots.length<=1000,rows=snapshots.slice(0,1000),issues=[];
   let matched=0,unredeemed=0;
   for(const r of rows){
    if(!r.redeem_request){unredeemed++;if(r.usage_id)issues.push({session_id:r.session_id,code:'UNEXPECTED_ACCESS'});continue;}
    if(!r.usage_id){issues.push({session_id:r.session_id,code:'MISSING_ACCESS'});continue;}
    if(r.evidence_operator!==r.operator_id||r.evidence_identity!==r.identity_id||r.evidence_game!==r.game_id||r.evidence_currency_version!==r.currency_version||r.redeemed_at<r.created_at||r.redeemed_at>r.expires_at){issues.push({session_id:r.session_id,code:'ACCESS_MISMATCH'});continue;}
    matched++;
   }
   if(!complete)issues.push({code:'INCOMPLETE_SCOPE'});
   const result={id:'check_'+randomUUID(),operator_id:op.id,checked_at:c.clock(),complete,checked_sessions:rows.length,matched_accesses:matched,unredeemed_sessions:unredeemed,status:!complete?'incomplete':issues.length?'attention':rows.length?'matched':'no_activity',issues,synthetic_only:true,commercial_invoice_eligible:false};
   c.run('INSERT INTO v2_test_access_checks VALUES(?,?,?,?)',result.id,op.id,result.checked_at,JSON.stringify(result));
   return result;
  });
 }
 view(sessionId,operatorId){
  const row=this.core.get('SELECT i.id,i.fingerprint,v.version,v.config_json FROM v2_test_session_snapshots s JOIN v2_test_identities i ON i.id=s.identity_id AND i.operator_id=s.operator_id JOIN v2_test_currency_versions v ON v.version=s.currency_version AND v.operator_id=s.operator_id WHERE s.session_id=? AND s.operator_id=?',sessionId,operatorId);
  if(!row)return {};
  return {xdplay_player_id:row.id,player_fingerprint:row.fingerprint,currency_display:{version:row.version,...JSON.parse(row.config_json)},v2_synthetic_only:true};
 }
}
