import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fail,sha,random} from './security.mjs';
import {identityTestEnabled,referenceTestWalletURL} from './identity-v2-test.mjs';
import {roundRational} from '../sdk/currency-display.mjs';
import {canonicalEvidence,evidenceDigest,publicEvidenceKey,evidenceKeyId,signEvidence,verifyEvidence} from '../sdk/evidence-signature.mjs';
const PURPOSE='XDPLAY_SYNTHETIC_OPERATOR_V1',REPORT='XDPLAY_SYNTHETIC_REPORT_V1';
const LIMIT=500,DAY=86400000;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(x);
const integer=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,24})$/.test(x);
const ts=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(o,keys)=>{if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail(422,'INVALID_FIELDS');};
const models=['gross_usage','net_consumption','fixed_usage'];
const statusMap={intent:'pending',reserved:'pending',settled:'completed',voided:'reversed',rejected:'rejected'};
const rowFields=['kind','reference','session_id','currency','scale','gross_minor','returns_minor','state'];
function validateRow(r){
 exact(r,rowFields);
 if(!['access','round'].includes(r.kind)||!id(r.reference)||!id(r.session_id)||typeof r.currency!=='string'||!/^[A-Z][A-Z0-9]{1,11}$/.test(r.currency)||!Number.isInteger(r.scale)||r.scale<0||r.scale>8||!integer(r.gross_minor)||!integer(r.returns_minor)||!['completed','pending','rejected','reversed'].includes(r.state))fail(422,'INVALID_EVIDENCE_ROW');
 if(r.kind==='access'&&(r.gross_minor!=='0'||r.returns_minor!=='0'||r.state!=='completed'))fail(422,'INVALID_ACCESS_EVIDENCE');
}
export function evidenceTestEnabled(env){
 if(env.CORE_V2_EVIDENCE_TEST_ONLY===undefined||env.CORE_V2_EVIDENCE_TEST_ONLY==='false')return false;
 if(env.CORE_V2_EVIDENCE_TEST_ONLY!=='true'||!identityTestEnabled(env))throw Error('V2 evidence requires explicit local sandbox identity test');
 return true;
}
export class ProtectedEvidenceRehearsal{
 constructor(core){
  if(!evidenceTestEnabled(core.env)||!core.identityRehearsal||core.deploymentIdentity.environment!=='sandbox')throw Error('V2 evidence local test boundary');
  this.core=core;
  core.transaction(()=>core.db.exec(readFileSync(new URL('./evidence-v2-test.sql',import.meta.url),'utf8')));
 }
 op(operatorId,gameId){
  const op=this.core.operator(operatorId);this.core.identityRehearsal.validateOperator(op);
  if(gameId!==undefined&&!JSON.parse(op.games_json).includes(gameId))fail(403,'GAME_NOT_ALLOWED');
  return op;
 }
 // Local-only scoped transport credential provisioning. No live operator
 // or staff API, no modification to existing launch/wallet credentials.
 issueReferenceCredential(operatorId,requested,{replaceKeyId=null}={}){
  const c=this.core,op=this.op(operatorId);
  c.ensureOperatorEnabled(op);
  if(!referenceTestWalletURL(c.env)||op.wallet_mode!=='seamless')fail(403,'REFERENCE_OPERATOR_REQUIRED');
  if(!Array.isArray(requested)||!requested.length||requested.length>2||new Set(requested).size!==requested.length||requested.some(s=>!['evidence:read','evidence:write'].includes(s)))fail(422,'INVALID_EVIDENCE_SCOPES');
  const scopes=[...requested].sort();
  return c.transaction(()=>{
   if(replaceKeyId!==null){
    const old=c.get('SELECT k.* FROM api_keys k JOIN v2_test_evidence_transport_keys t ON t.key_id=k.id AND t.operator_id=k.operator_id WHERE k.id=? AND k.operator_id=? AND k.revoked_at IS NULL',replaceKeyId,operatorId);
    if(!old)fail(404,'EVIDENCE_CREDENTIAL_NOT_FOUND');
    if(JSON.stringify(scopes)!==old.scopes_json)fail(422,'ROTATION_SCOPE_MISMATCH');
    c.run('UPDATE api_keys SET revoked_at=? WHERE id=?',c.clock(),replaceKeyId);
   }
   const keyId='st_'+random(18),secret=random(40),now=c.clock();
   c.run('INSERT INTO api_keys VALUES(?,?,?,?,?,?)',keyId,operatorId,c.vault.seal(secret),JSON.stringify(scopes),null,now);
   c.run('INSERT INTO api_key_protocol VALUES(?,2)',keyId);
   c.run('INSERT INTO v2_test_evidence_transport_keys VALUES(?,?,?)',keyId,operatorId,now);
   c.audit('local_reference_test',replaceKeyId?'v2.test.evidence_credential_rotated':'v2.test.evidence_credential_issued',operatorId,{key_id:keyId,scopes,previous_key_id:replaceKeyId});
   return {key_id:keyId,secret,scopes,protocol_version:2,environment:'sandbox',audience:c.deploymentIdentity.deployment_id};
  });
 }
 revokeReferenceCredential(operatorId,keyId){
  const c=this.core,op=this.op(operatorId);
  if(!referenceTestWalletURL(c.env)||op.wallet_mode!=='seamless')fail(403,'REFERENCE_OPERATOR_REQUIRED');
  return c.transaction(()=>{
   const old=c.get('SELECT k.* FROM api_keys k JOIN v2_test_evidence_transport_keys t ON t.key_id=k.id AND t.operator_id=k.operator_id WHERE k.id=? AND k.operator_id=?',keyId,operatorId);
   if(!old)fail(404,'EVIDENCE_CREDENTIAL_NOT_FOUND');
   if(old.revoked_at===null){
    c.run('UPDATE api_keys SET revoked_at=? WHERE id=?',c.clock(),keyId);
    c.audit('local_reference_test','v2.test.evidence_credential_revoked',operatorId,{key_id:keyId});
   }
   return {key_id:keyId,revoked:true};
  });
 }
 // Trusted local setup only. Private keys are never stored or accepted by an API.
 registerKey(operatorId,role,publicKey){
  const c=this.core;this.op(operatorId);
  if(!['operator','provider_report'].includes(role))fail(422,'INVALID_KEY_ROLE');
  if(publicKey?.type==='private'||typeof publicKey==='string'&&!publicKey.startsWith('-----BEGIN PUBLIC KEY-----'))fail(422,'PUBLIC_KEY_REQUIRED');
  const k=publicEvidenceKey(publicKey),keyId=evidenceKeyId(k),pem=k.export({type:'spki',format:'pem'});
  return c.transaction(()=>{
   const old=c.get('SELECT * FROM v2_test_evidence_keys WHERE key_id=?',keyId);
   if(old){if(old.operator_id!==operatorId||old.role!==role)fail(409,'KEY_SCOPE_CONFLICT');return keyId;}
   c.run('INSERT INTO v2_test_evidence_keys VALUES(?,?,?,?,?)',keyId,operatorId,role,pem,c.clock());return keyId;
  });
 }
 key(operatorId,keyId,role,{historical=false}={}){
  const c=this.core,k=c.get('SELECT * FROM v2_test_evidence_keys WHERE key_id=? AND operator_id=? AND role=?',keyId,operatorId,role);
  if(!k||!historical&&c.get('SELECT 1 FROM v2_test_evidence_key_revocations WHERE key_id=?',keyId))fail(403,'UNTRUSTED_EVIDENCE_KEY');
  return k;
 }
 revokeKey(operatorId,keyId){
  const c=this.core;this.op(operatorId);
  const k=c.get('SELECT * FROM v2_test_evidence_keys WHERE key_id=? AND operator_id=?',keyId,operatorId);
  if(!k)fail(404,'KEY_NOT_FOUND');
  c.transaction(()=>c.run('INSERT OR IGNORE INTO v2_test_evidence_key_revocations VALUES(?,?)',keyId,c.clock()));
 }
 // Only nonredeemable hypothetical fees, not finance approval or live tariffs.
 savePolicy(operatorId,input){
  exact(input,['game_scope','expected_version','effective_at','model','fee_bps','fixed_minor','rate_n','rate_d','rounding']);
  const c=this.core;this.op(operatorId,input.game_scope==='*'?undefined:input.game_scope);
  if(!models.includes(input.model)||!Number.isInteger(input.fee_bps)||input.fee_bps<0||input.fee_bps>10000||!integer(input.fixed_minor)||!integer(input.rate_n)||!integer(input.rate_d)||BigInt(input.rate_n)===0n||BigInt(input.rate_d)===0n||!['HALF_UP','HALF_EVEN','DOWN'].includes(input.rounding)||!ts(input.effective_at)||input.effective_at<c.clock()||!Number.isSafeInteger(input.expected_version)||input.expected_version<0)fail(422,'INVALID_TEST_POLICY');
  return c.transaction(()=>{
   const old=c.get('SELECT * FROM v2_test_commercial_policies WHERE operator_id=? AND game_scope=? ORDER BY version DESC LIMIT 1',operatorId,input.game_scope);
   if((old?.version??0)!==input.expected_version)fail(409,'STALE_VERSION');
   if(old&&input.effective_at<old.effective_at)fail(422,'INVALID_EFFECTIVE_DATE');
   const {expected_version,...cfg}=input,p={...cfg,id:'bp_'+randomUUID(),operator_id:operatorId,version:expected_version+1,invoice_currency:'TESTFEE',invoice_scale:0,synthetic_only:true,commercial_invoice_eligible:false};
   c.run('INSERT INTO v2_test_commercial_policies VALUES(?,?,?,?,?,?)',p.id,operatorId,p.game_scope,p.version,p.effective_at,canonicalEvidence(p));
   return p;
  });
 }
 // Called inside existing launch transaction. All sessions of enrolled test
 // operators pin exactly one policy, never consult a future tariff on usage.
 pinSession(operatorId,gameId,sessionId,at){
  const c=this.core;this.op(operatorId,gameId);
  const p=c.get("SELECT * FROM v2_test_commercial_policies WHERE operator_id=? AND game_scope IN('*',?) AND effective_at<=? ORDER BY CASE WHEN game_scope=? THEN 1 ELSE 0 END DESC,effective_at DESC,version DESC LIMIT 1",operatorId,gameId,at,gameId);
  if(!p)fail(409,'V2_TEST_POLICY_REQUIRED');
  c.run('INSERT INTO v2_test_commercial_session_policy VALUES(?,?,?)',sessionId,operatorId,p.id);
  return {billing_policy_id:p.id,billing_policy_version:p.version};
 }
 bounds(start,end,now){
  if(!ts(start)||!ts(end)||!ts(now)||end<=start||end>now||end-start>31*DAY)fail(422,'INVALID_CLOSED_PERIOD');
 }
 // Statement envelope carries complete source rows for a closed interval.
 // A valid signature authenticates the test signer, not commercial eligibility.
 ingest(envelope){
  exact(envelope,['payload','signature']);const p=envelope.payload,c=this.core,now=c.clock();
  exact(p,['version','environment','deployment_id','operator_id','game_id','key_id','nonce','issued_at','period_start','period_end','complete','synthetic_only','rows']);
  if(p.version!==1||p.environment!=='sandbox'||p.deployment_id!==c.deploymentIdentity.deployment_id||p.complete!==true||p.synthetic_only!==true||!id(p.nonce)||p.nonce.length<16||!Array.isArray(p.rows)||p.rows.length>LIMIT)fail(422,'INVALID_TEST_STATEMENT');
  // Suspension stops new submissions (including HTTP retries) and credential
  // issuance. Historical reports and credential revocation remain available.
  c.ensureOperatorEnabled(this.op(p.operator_id,p.game_id));this.bounds(p.period_start,p.period_end,now);
  if(!ts(p.issued_at)||p.issued_at<p.period_end||p.issued_at>now+300000)fail(422,'INVALID_STATEMENT_TIME');
  for(const r of p.rows)validateRow(r);
  const k=this.key(p.operator_id,p.key_id,'operator',{historical:true});
  if(!verifyEvidence(PURPOSE,p,envelope.signature,k.public_pem))fail(403,'INVALID_STATEMENT_SIGNATURE');
  const statementId=evidenceDigest(p);
  return c.transaction(()=>{
   const existing=c.get('SELECT * FROM v2_test_signed_statements WHERE id=?',statementId);
   if(existing)return {statement_id:existing.id,replayed:true,synthetic_only:true,commercial_invoice_eligible:false};
   this.key(p.operator_id,p.key_id,'operator');
   if(Math.abs(now-p.issued_at)>300000||p.issued_at<k.registered_at)fail(422,'STALE_STATEMENT');
   if(c.get('SELECT 1 FROM v2_test_signed_statements WHERE key_id=? AND nonce=?',p.key_id,p.nonce))fail(409,'STATEMENT_NONCE_REPLAY');
   if(c.get('SELECT 1 FROM v2_test_signed_statements WHERE operator_id=? AND game_id=? AND period_start<? AND period_end>?',p.operator_id,p.game_id,p.period_end,p.period_start))fail(409,'STATEMENT_PERIOD_OVERLAP');
   c.run('INSERT INTO v2_test_signed_statements VALUES(?,?,?,?,?,?,?,?,?,?)',statementId,p.operator_id,p.game_id,p.key_id,p.nonce,p.period_start,p.period_end,canonicalEvidence(p),envelope.signature,now);
   return {statement_id:statementId,replayed:false,synthetic_only:true,commercial_invoice_eligible:false};
  });
 }
 statement(operatorId,statementId){
  this.op(operatorId);
  const s=this.core.get('SELECT * FROM v2_test_signed_statements WHERE id=? AND operator_id=?',statementId,operatorId);
  if(!s)fail(404,'STATEMENT_NOT_FOUND');return s;
 }
 // Read authoritative LOCAL test access/round sources; no wallet writes,
 // no new gameplay and no acceptance of caller-supplied provider amounts.
 sourceRows(p){
  const c=this.core,issues=[],rows=[],op=this.op(p.operator_id,p.game_id);
  const accesses=c.all('SELECT a.*,s.currency,s.scale FROM v2_test_access_evidence a JOIN sessions s ON s.id=a.session_id WHERE a.operator_id=? AND a.game_id=? AND a.redeemed_at>=? AND a.redeemed_at<? ORDER BY a.redeemed_at,a.session_id LIMIT 501',p.operator_id,p.game_id,p.period_start,p.period_end);
  const missing=c.all('SELECT s.id FROM sessions s JOIN v2_test_commercial_session_policy v ON v.session_id=s.id LEFT JOIN v2_test_access_evidence a ON a.session_id=s.id WHERE s.operator_id=? AND s.game_id=? AND s.redeem_request IS NOT NULL AND a.session_id IS NULL AND s.created_at<? LIMIT 501',p.operator_id,p.game_id,p.period_end);
  for(const m of missing)issues.push({reference:m.id,code:'MISSING_PROVIDER_ACCESS'});
  const rounds=c.all('SELECT r.* FROM rounds r WHERE r.operator_id=? AND r.game_id=? AND r.created_at>=? AND r.created_at<? ORDER BY r.created_at,r.id LIMIT 501',p.operator_id,p.game_id,p.period_start,p.period_end);
  if(accesses.length+rounds.length>LIMIT||missing.length>LIMIT){issues.push({reference:null,code:'INCOMPLETE_PROVIDER_SCOPE'});return {rows,issues,complete:false};}
  for(const a of accesses)rows.push({kind:'access',reference:a.session_id,session_id:a.session_id,currency:a.currency,scale:a.scale,gross_minor:'0',returns_minor:'0',state:'completed'});
  for(const r of rounds){
   const row={kind:'round',reference:r.id,session_id:r.session_id,currency:r.currency,scale:r.scale,gross_minor:r.stake_minor,returns_minor:r.status==='settled'?r.payout_minor:r.status==='voided'?r.stake_minor:'0',state:statusMap[r.status]};
   try{validateRow(row);}catch{issues.push({reference:r.id,code:'INVALID_PROVIDER_ROW'});continue;}
   // A settlement after the closed period is not a completed event in that
   // statement. Fail closed rather than silently rewriting a past snapshot.
   if(!['intent','reserved'].includes(r.status)&&(!ts(r.finished_at)||r.finished_at>=p.period_end))issues.push({reference:r.id,code:'LATE_SETTLEMENT'});
   const journal=c.all('SELECT * FROM ledger WHERE round_id=?',r.id);
   const expected=r.status==='settled'?[['debit','-'+r.stake_minor],['credit',r.payout_minor]]:r.status==='voided'?[['debit','-'+r.stake_minor],['reversal',r.stake_minor]]:r.status==='reserved'?[['debit','-'+r.stake_minor]]:[];
   if(journal.length!==expected.length||expected.some(([kind,amount])=>journal.filter(j=>j.kind===kind&&j.amount_minor===amount&&j.operator_id===r.operator_id&&j.session_id===r.session_id&&j.player_id===r.player_id&&j.game_id===r.game_id&&j.currency===r.currency&&j.scale===r.scale).length!==1))issues.push({reference:r.id,code:'PROVIDER_LEDGER_MISMATCH'});
   if(op.wallet_mode==='seamless'){
    const ops=c.all('SELECT * FROM wallet_ops WHERE operator_id=? AND round_id=?',r.operator_id,r.id);
    const wanted=expected.map(([action,amount])=>[action,action==='debit'?amount.slice(1):amount]);
    let valid=ops.length===wanted.length;
    for(const [action,amount] of wanted){
     const proof=ops.find(x=>x.action===action);
     if(!proof||proof.status!=='ok'||proof.id!==r.id+':'+action){valid=false;continue;}
     try{
      const payload=JSON.parse(proof.payload_json),receipt=JSON.parse(proof.response_json);
      if(sha(proof.payload_json)!==proof.payload_hash||payload.transaction_id!==proof.id||payload.round_id!==r.id||payload.game_id!==r.game_id||payload.session_id!==r.session_id||payload.amount_minor!==amount||payload.player_ref!==c.get('SELECT player_ref FROM players WHERE id=?',r.player_id)?.player_ref||receipt.status!=='applied'||receipt.transaction_id!==proof.id||receipt.amount_minor!==amount||receipt.currency!==r.currency||receipt.scale!==r.scale)valid=false;
     }catch{valid=false;}
    }
    if(!valid)issues.push({reference:r.id,code:'PROVIDER_RECEIPT_MISMATCH'});
   }
   rows.push(row);
  }
  return {rows,issues,complete:missing.length<=LIMIT};
 }
 snapshot(operatorId,row){
  const c=this.core;
  const v=c.get('SELECT v.identity_id,v.currency_version,cv.config_json,p.config_json AS policy_json,s.currency,s.scale,s.game_id FROM v2_test_session_snapshots v JOIN sessions s ON s.id=v.session_id JOIN v2_test_currency_versions cv ON cv.operator_id=v.operator_id AND cv.version=v.currency_version JOIN v2_test_commercial_session_policy sp ON sp.session_id=v.session_id JOIN v2_test_commercial_policies p ON p.id=sp.policy_id AND p.operator_id=v.operator_id WHERE v.session_id=? AND v.operator_id=?',row.session_id,operatorId);
  if(!v||v.currency!==row.currency||v.scale!==row.scale)return null;
  return {identity_id:v.identity_id,currency_version:v.currency_version,currency_config:JSON.parse(v.config_json),policy:JSON.parse(v.policy_json),game_id:v.game_id};
 }
 buildCheck(s){
  const c=this.core,p=JSON.parse(s.payload_json),now=c.clock(),key=this.key(s.operator_id,s.key_id,'operator',{historical:true});
  if(evidenceDigest(p)!==s.id||!verifyEvidence(PURPOSE,p,s.signature,key.public_pem))fail(409,'STORED_EVIDENCE_INTEGRITY');
  const source=this.sourceRows(p),issues=[...source.issues],results=[],totals=new Map(),a=new Map(),b=new Map();
  const rowKey=r=>r.kind+':'+r.reference;
  for(const [rows,map] of [[source.rows,a],[p.rows,b]])for(const r of rows){const k=rowKey(r),arr=map.get(k)||[];arr.push(r);map.set(k,arr);}
  let candidates=0;
  for(const k of new Set([...a.keys(),...b.keys()])){
   const left=a.get(k)||[],right=b.get(k)||[],u=left[0],r=right[0],codes=[];
   if(left.length>1)codes.push('DUPLICATE_PROVIDER');
   if(right.length>1)codes.push('DUPLICATE_OPERATOR');
   if(!u)codes.push('UNEXPECTED_OPERATOR_ROW');
   if(!r)codes.push('MISSING_OPERATOR_ROW');
   if(u&&r){
    if(u.session_id!==r.session_id)codes.push('SESSION_MISMATCH');
    if(u.currency!==r.currency||u.scale!==r.scale)codes.push('CURRENCY_MISMATCH');
    if(u.gross_minor!==r.gross_minor||u.returns_minor!==r.returns_minor)codes.push('AMOUNT_MISMATCH');
    if(u.state!==r.state)codes.push('STATE_MISMATCH');
    if(u.state==='pending'||r.state==='pending')codes.push('PENDING_EVIDENCE');
   }
   const snap=u?this.snapshot(p.operator_id,u):null;
   if(u&&(!snap||snap.game_id!==p.game_id))codes.push('SNAPSHOT_MISSING');
   if(u&&BigInt(u.returns_minor)>BigInt(u.gross_minor))codes.push('NEGATIVE_NET_REQUIRES_ADJUSTMENT');
   if(u)for(const i of source.issues)if(i.reference===u.reference)codes.push(i.code);
   const unique=[...new Set(codes)];
   for(const code of unique)if(!issues.some(i=>i.reference===(u??r).reference&&i.code===code))issues.push({reference:(u??r).reference,code});
   const status=unique.length?'attention':u.state==='completed'?'matched':'excluded';
   let usageId=null;
   if(status==='matched'&&source.complete){
    const existing=c.get('SELECT * FROM v2_test_usage_journal WHERE operator_id=? AND event_kind=? AND transaction_ref=?',p.operator_id,u.kind,u.reference);
    const policy=snap.policy,net=BigInt(u.gross_minor)-BigInt(u.returns_minor);
    const selected=policy.model==='fixed_usage'?u.kind==='access':u.kind==='round';
    const basis=policy.model==='net_consumption'?net:BigInt(u.gross_minor);
    const fee=selected?(policy.model==='fixed_usage'?BigInt(policy.fixed_minor):roundRational(basis*BigInt(policy.rate_n)*BigInt(policy.fee_bps),BigInt(policy.rate_d)*10000n,policy.rounding)):0n;
    const payload={...u,operator_id:p.operator_id,game_id:p.game_id,identity_id:snap.identity_id,currency_version:snap.currency_version,currency_snapshot:snap.currency_config,policy_snapshot:policy,statement_id:s.id,net_minor:String(net),reference_valuation_minor:String(roundRational(BigInt(u.gross_minor)*BigInt(policy.rate_n),BigInt(policy.rate_d),policy.rounding)),reference_currency:'TESTFEE',fee_minor:String(fee),fee_currency:'TESTFEE',selected_for_simulation:selected,synthetic_only:true,commercial_invoice_eligible:false};
    if(existing){
     if(existing.record_json!==canonicalEvidence(payload)){issues.push({reference:u.reference,code:'IMMUTABLE_USAGE_CONFLICT'});results.push({reference:k,status:'attention',codes:['IMMUTABLE_USAGE_CONFLICT']});continue;}
     usageId=existing.usage_id;
    }else{
     usageId='xu_'+randomUUID();
     c.run('INSERT INTO v2_test_usage_journal VALUES(?,?,?,?,?,?,?,?,?,?)',usageId,p.operator_id,p.game_id,u.session_id,u.kind,u.reference,snap.currency_version,policy.id,canonicalEvidence(payload),now);
    }
    if(selected){candidates++;const t=totals.get(policy.id)||{policy_id:policy.id,count:0,fee:0n};t.count++;t.fee+=fee;totals.set(policy.id,t);}
   }
   results.push({reference:k,usage_id:usageId,status,codes:unique});
  }
  const open=c.get("SELECT COUNT(*) n FROM v2_test_dispute_events d WHERE d.statement_id=? AND d.event='opened' AND NOT EXISTS(SELECT 1 FROM v2_test_dispute_events e WHERE e.dispute_id=d.dispute_id AND e.event='resolved')",s.id).n;
  const complete=source.complete,matched=results.filter(r=>r.status==='matched').length;
  // Even an otherwise matched statement with an open dispute, incomplete
  // coverage or any mismatch cannot enter the simulated finance candidate set.
  const clean=complete&&!issues.length&&!open;
  const report={id:'check_'+randomUUID(),statement_id:s.id,operator_id:s.operator_id,game_id:s.game_id,checked_at:now,period_start:p.period_start,period_end:p.period_end,complete,status:!complete?'incomplete':open?'disputed':issues.length?'attention':results.length?'matched':'no_activity',matched_count:matched,issues,results,open_disputes:open,simulation_candidate_count:clean?candidates:0,simulated_fee_by_policy:clean?[...totals.values()].map(t=>({policy_id:t.policy_id,count:t.count,fee_minor:String(t.fee),currency:'TESTFEE'})):[],synthetic_only:true,commercial_invoice_eligible:false};
  c.run('INSERT INTO v2_test_evidence_checks VALUES(?,?,?,?,?)',report.id,s.id,s.operator_id,now,canonicalEvidence(report));
  return report;
 }
 reconcile(operatorId,statementId){const c=this.core;return c.transaction(()=>this.buildCheck(this.statement(operatorId,statementId)));}
 dispute(operatorId,statementId,{dispute_id=null,event,reason_code,actor}){
  const c=this.core;this.statement(operatorId,statementId);
  if(!['opened','resolved'].includes(event)||!['AMOUNT','SCOPE','SOURCE','OTHER'].includes(reason_code)||actor!==(event==='opened'?'test_auditor':'test_approver'))fail(422,'INVALID_DISPUTE_EVENT');
  return c.transaction(()=>{
   const d=dispute_id??'dispute_'+randomUUID();
   if(!id(d))fail(422,'INVALID_DISPUTE_ID');
   const old=c.get("SELECT * FROM v2_test_dispute_events WHERE dispute_id=? AND event='opened'",d);
   if(event==='opened'&&old||event==='resolved'&&(!old||old.operator_id!==operatorId||old.statement_id!==statementId||c.get("SELECT 1 FROM v2_test_dispute_events WHERE dispute_id=? AND event='resolved'",d)))fail(409,'DISPUTE_STATE_CONFLICT');
   c.run('INSERT INTO v2_test_dispute_events VALUES(?,?,?,?,?,?,?,?)','de_'+randomUUID(),d,statementId,operatorId,event,reason_code,actor,c.clock());
   return {dispute_id:d,event,synthetic_only:true};
  });
 }
 // Durable hourly slot dedupe. The isolated local worker calls this method;
 // hosted scheduling and cross-service admission remain unqualified.
 runDue(operatorId){
  const c=this.core;this.op(operatorId);
  const slot=Math.floor(c.clock()/3600000);
  return c.transaction(()=>{
   const statements=c.all('SELECT * FROM v2_test_signed_statements WHERE operator_id=? ORDER BY id LIMIT 501',operatorId);
   if(statements.length>LIMIT)fail(409,'INCOMPLETE_SCHEDULE_SCOPE');
   const reports=[];
   for(const s of statements){
    if(c.get('SELECT 1 FROM v2_test_schedule_runs WHERE statement_id=? AND slot=?',s.id,slot))continue;
    const r=this.buildCheck(s);
    c.run('INSERT INTO v2_test_schedule_runs VALUES(?,?,?)',s.id,slot,r.id);reports.push(r);
   }
   return reports;
  });
 }
 signedReport(operatorId,checkId,keyId,privateKey){
  const c=this.core;this.op(operatorId);
  const k=this.key(operatorId,keyId,'provider_report'),row=c.get('SELECT * FROM v2_test_evidence_checks WHERE id=? AND operator_id=?',checkId,operatorId);
  if(!row)fail(404,'CHECK_NOT_FOUND');
  if(privateKey?.type!=='private'||evidenceKeyId(privateKey)!==k.key_id)fail(403,'REPORT_KEY_MISMATCH');
  const payload={version:1,environment:'sandbox',deployment_id:c.deploymentIdentity.deployment_id,operator_id:operatorId,key_id:keyId,report:JSON.parse(row.result_json),synthetic_only:true,commercial_invoice_eligible:false};
  return {payload,signature:signEvidence(REPORT,payload,privateKey)};
 }
}
