import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fail} from './security.mjs';
import {normalizeDisplayConfig} from '../sdk/currency-display.mjs';

// Separate from the deliberately loopback-only identity/evidence rehearsals.
// This opt-in adds metadata to authenticated, nonredeemable operator sandbox
// sessions. It neither owns balances nor grants commercial/production admission.
export function operatorV2Enabled(env){
 if(env.CORE_OPERATOR_V2_ENABLED===undefined||env.CORE_OPERATOR_V2_ENABLED==='false')return false;
 if(env.CORE_OPERATOR_V2_ENABLED!=='true'||env.CORE_ENVIRONMENT!=='sandbox')throw Error('Operator V2 requires an explicitly identified sandbox');
 if(['CORE_V2_IDENTITY_TEST_ONLY','CORE_V2_EVIDENCE_TEST_ONLY','CORE_V2_REFERENCE_TEST_ONLY'].some(k=>env[k]==='true'))throw Error('Operator V2 cannot share the local rehearsal mode');
 return true;
}
const defaults=op=>({transaction:{code:op.currency,scale:op.scale},display:{code:op.currency,scale:op.scale,symbol:op.currency,rate:{numerator:'1',denominator:'1'}},locale:'en-US',rounding:'DOWN'});
export class OperatorIdentity {
 constructor(core){
  if(!operatorV2Enabled(core.env)||core.deploymentIdentity.environment!=='sandbox')throw Error('Operator V2 sandbox identity mismatch');
  this.core=core;
  core.transaction(()=>core.db.exec(readFileSync(new URL('./operator-identity.sql',import.meta.url),'utf8')));
 }
 allowed(op){return op.environment==='sandbox'&&op.wallet_protocol_version===2;}
 validate(op){if(!this.allowed(op))fail(403,'OPERATOR_V2_PROTOCOL_REQUIRED');this.core.ensureOperatorEnabled(op);}
 // Called inside operator creation/update transaction. Old versions and session
 // pins are immutable, including after a new display setting becomes effective.
 save(op,input,actor,{initial=false}={}){
  this.validate(op);const c=this.core;
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['expected_version','transaction','display','locale','rounding'].includes(k)))fail(422,'INVALID_DISPLAY_CONFIG');
  const expected=input.expected_version??(initial?0:undefined);
  if(!Number.isSafeInteger(expected)||expected<0)fail(422,'INVALID_VERSION');
  let config;try{config=normalizeDisplayConfig(input);}catch(e){fail(422,e.message);}
  if(config.transaction.code!==op.currency||config.transaction.scale!==op.scale)fail(422,'SESSION_CURRENCY_MISMATCH');
  const previous=c.get('SELECT version,effective_at FROM operator_v2_currency_versions WHERE operator_id=? ORDER BY version DESC LIMIT 1',op.id);
  if((previous?.version??0)!==expected)fail(409,'STALE_VERSION');
  const now=c.clock();if(!Number.isSafeInteger(now)||now<0||previous&&now<previous.effective_at)fail(422,'INVALID_EFFECTIVE_DATE');
  const version=expected+1;
  c.run('INSERT INTO operator_v2_currency_versions VALUES(?,?,?,?,?)',op.id,version,JSON.stringify(config),now,actor);
  c.audit(actor,'operator.currency_display_version_created',op.id,{version,transaction:config.transaction,display:config.display.code});
  return {version,...config};
 }
 initialize(op,input,actor){if(!this.allowed(op)){if(input!==undefined)fail(403,'OPERATOR_V2_PROTOCOL_REQUIRED');return;}return this.save(op,input??defaults(op),actor,{initial:true});}
 current(operatorId){const row=this.core.get('SELECT * FROM operator_v2_currency_versions WHERE operator_id=? ORDER BY version DESC LIMIT 1',operatorId);return row?{version:row.version,...JSON.parse(row.config_json)}:null;}
 // Runs in the launch transaction after the existing legacy player/session.
 // The alias is additive: existing wallet and ledger IDs are never rewritten.
 capture(op,playerRef,sessionId){
  this.validate(op);const c=this.core;
  let version=this.current(op.id);
  if(!version)version=this.initialize(op,undefined,'system:operator-v2-migration');
  if(version.transaction.code!==op.currency||version.transaction.scale!==op.scale)fail(409,'SESSION_CURRENCY_MISMATCH');
  let identity=c.get('SELECT * FROM operator_v2_identities WHERE operator_id=? AND player_ref=?',op.id,playerRef);
  if(!identity){
   identity={id:'xp_'+randomUUID(),fingerprint:'xf_'+randomUUID()};
   c.run('INSERT INTO operator_v2_identities VALUES(?,?,?,?,?,?)',identity.id,op.id,playerRef,identity.fingerprint,'sandbox',c.clock());
  }
  for(const legacy of c.all('SELECT id FROM players WHERE operator_id=? AND player_ref=?',op.id,playerRef)){
   const alias=c.get('SELECT identity_id FROM operator_v2_identity_aliases WHERE legacy_player_id=?',legacy.id);
   if(alias&&alias.identity_id!==identity.id)fail(409,'OPERATOR_IDENTITY_CONFLICT');
   c.run('INSERT OR IGNORE INTO operator_v2_identity_aliases VALUES(?,?,?)',legacy.id,op.id,identity.id);
  }
  c.run('INSERT INTO operator_v2_session_snapshots VALUES(?,?,?,?)',sessionId,op.id,identity.id,version.version);
  return this.view(sessionId,op.id);
 }
 view(sessionId,operatorId){
  const row=this.core.get('SELECT i.id,i.fingerprint,v.version,v.config_json FROM operator_v2_session_snapshots s JOIN operator_v2_identities i ON i.id=s.identity_id AND i.operator_id=s.operator_id JOIN operator_v2_currency_versions v ON v.version=s.currency_version AND v.operator_id=s.operator_id WHERE s.session_id=? AND s.operator_id=?',sessionId,operatorId);
  if(!row)return {};
  return {xdplay_player_id:row.id,player_fingerprint:row.fingerprint,currency_display:{version:row.version,...JSON.parse(row.config_json)},v2_session_kind:'operator-sandbox',v2_synthetic_only:false,commercial_invoice_eligible:false};
 }
}
