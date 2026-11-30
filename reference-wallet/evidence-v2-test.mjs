// Independent reference operator source. Qualification tests only.
// No reads of provider database and no production API.
import {createHash,randomUUID} from 'node:crypto';
import {evidenceKeyId,signEvidence} from '../provider-dashboard/sdk/evidence-signature.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const PURPOSE='XDPLAY_SYNTHETIC_OPERATOR_V1',LIMIT=500,DAY=86400000;
const ident=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(x);
const amount=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,24})$/.test(x);
const check=(ok,code)=>{if(!ok)throw Error(code);};
export class ReferenceEvidenceSource{
 constructor(wallet){
  const e=wallet.env;
  check(e.NODE_ENV==='test'&&e.WALLET_V2_REFERENCE_TEST_ONLY==='true'&&e.WALLET_ENVIRONMENT==='sandbox'&&wallet.identity.environment==='sandbox'&&!Object.keys(e).some(k=>k.startsWith('RAILWAY_')&&e[k]),'LOCAL_REFERENCE_TEST_REQUIRED');
  this.wallet=wallet;
  wallet.db.exec([
   'CREATE TABLE IF NOT EXISTS v2_ref_test_access(operator_id TEXT NOT NULL REFERENCES operators(id),session_id TEXT NOT NULL,player_ref TEXT NOT NULL,game_id TEXT NOT NULL,redeemed_at INTEGER NOT NULL,PRIMARY KEY(operator_id,session_id));',
   "CREATE TRIGGER IF NOT EXISTS v2_ref_access_no_update BEFORE UPDATE ON v2_ref_test_access BEGIN SELECT RAISE(ABORT,'immutable access'); END;",
   "CREATE TRIGGER IF NOT EXISTS v2_ref_access_no_delete BEFORE DELETE ON v2_ref_test_access BEGIN SELECT RAISE(ABORT,'immutable access'); END;",
   "CREATE TRIGGER IF NOT EXISTS v2_ref_access_no_replace BEFORE INSERT ON v2_ref_test_access WHEN EXISTS(SELECT 1 FROM v2_ref_test_access WHERE operator_id=NEW.operator_id AND session_id=NEW.session_id) BEGIN SELECT RAISE(ABORT,'immutable access'); END;"
  ].join('\n'));
 }
 op(operatorId){
  const o=this.wallet.operator(operatorId);
  check(/^op_v2test_ref[a-z0-9]{1,36}$/.test(operatorId)&&o.currency==='VCOIN'&&o.protocol_version===2,'SYNTHETIC_REFERENCE_OPERATOR_REQUIRED');
  return o;
 }
 observeAccess({operator_id,session_id,player_ref,game_id}){
  const w=this.wallet;this.op(operator_id);
  check(ident(session_id)&&session_id.startsWith('ss_')&&/^TEST-P[0-9]{6}$/.test(player_ref)&&ident(game_id),'INVALID_SYNTHETIC_ACCESS');
  check(!!w.get('SELECT 1 FROM accounts WHERE operator_id=? AND player_ref=?',operator_id,player_ref),'REFERENCE_ACCOUNT_REQUIRED');
  return w.transaction(()=>{
   const old=w.get('SELECT * FROM v2_ref_test_access WHERE operator_id=? AND session_id=?',operator_id,session_id);
   if(old){check(old.player_ref===player_ref&&old.game_id===game_id,'ACCESS_CONFLICT');return old;}
   w.run('INSERT INTO v2_ref_test_access VALUES(?,?,?,?,?)',operator_id,session_id,player_ref,game_id,w.clock());
   return w.get('SELECT * FROM v2_ref_test_access WHERE operator_id=? AND session_id=?',operator_id,session_id);
  });
 }
 statement({operator_id,game_id,period_start,period_end,privateKey,publicKey}){
  const w=this.wallet,op=this.op(operator_id),now=w.clock();
  check(ident(game_id)&&Number.isSafeInteger(period_start)&&Number.isSafeInteger(period_end)&&period_start>=0&&period_start<period_end&&period_end<=now&&period_end-period_start<=31*DAY,'INVALID_CLOSED_PERIOD');
  check(evidenceKeyId(publicKey)===evidenceKeyId(privateKey),'SIGNING_KEY_MISMATCH');
  return w.transaction(()=>{
   const scope=w.all('SELECT * FROM v2_ref_test_access WHERE operator_id=? ORDER BY session_id LIMIT 501',operator_id);
   const tx=w.all('SELECT * FROM transactions WHERE operator_id=? ORDER BY created_at,id LIMIT 501',operator_id);
   check(scope.length+tx.length<=LIMIT,'INCOMPLETE_REFERENCE_SCOPE');
   check(scope.every(a=>a.redeemed_at>=period_start&&a.redeemed_at<period_end),'REFERENCE_PERIOD_NOT_COMPLETE');
   check(tx.every(a=>a.created_at>=period_start&&a.created_at<period_end),'REFERENCE_PERIOD_NOT_COMPLETE');
   check(w.reconcile(operator_id).status==='matched','REFERENCE_BALANCE_MISMATCH');
   const rows=scope.filter(a=>a.game_id===game_id).map(a=>({kind:'access',reference:a.session_id,session_id:a.session_id,currency:op.currency,scale:op.scale,gross_minor:'0',returns_minor:'0',state:'completed'}));
   const byRound=new Map();
   for(const t of tx){
    const receipt=JSON.parse(t.receipt_json),action=t.action;
    check(['debit','credit','reversal'].includes(action)&&ident(t.round_id)&&receipt.transaction_id===t.id&&receipt.status===t.status&&receipt.currency===op.currency&&receipt.scale===op.scale&&amount(receipt.amount_minor)&&amount(receipt.balance_minor)&&['applied','rejected'].includes(t.status),'REFERENCE_RECEIPT_MISMATCH');
    const matches=scope.filter(a=>a.player_ref===t.player_ref&&hash(JSON.stringify({action,player:t.player_ref,round:t.round_id,session:a.session_id,game:a.game_id,amount_minor:receipt.amount_minor,original:action==='reversal'?t.round_id+':debit':null}))===t.payload_hash);
    check(matches.length===1,'REFERENCE_SESSION_UNPROVEN');
    const a=matches[0];
    const ledger=w.all('SELECT * FROM ledger WHERE operator_id=? AND transaction_id=?',operator_id,t.id);
    if(t.status==='applied')check(ledger.length===1&&ledger[0].kind===action&&ledger[0].player_ref===t.player_ref&&ledger[0].amount_minor===String(action==='debit'?-BigInt(receipt.amount_minor):BigInt(receipt.amount_minor))&&ledger[0].balance_minor===receipt.balance_minor,'REFERENCE_LEDGER_MISMATCH');
    else check(ledger.length===0,'REJECTED_RECEIPT_HAS_LEDGER');
    const list=byRound.get(t.round_id)||[];list.push({t,receipt,a});byRound.set(t.round_id,list);
   }
   for(const [round,list] of byRound){
    const debit=list.find(x=>x.t.action==='debit'),credit=list.find(x=>x.t.action==='credit'),reversal=list.find(x=>x.t.action==='reversal');
    check(!!debit&&list.every(x=>x.a.session_id===debit.a.session_id)&&!(credit&&reversal),'REFERENCE_ROUND_CONFLICT');
    check(list.every(x=>x.t.id===round+':'+x.t.action),'REFERENCE_TRANSACTION_REF_MISMATCH');
    let state='pending',returned='0';
    if(debit.t.status==='rejected'){check(list.length===1,'REJECTED_ROUND_CONFLICT');state='rejected';}
    else if(credit){check(credit.t.status==='applied','REFERENCE_CLOSE_UNPROVEN');state='completed';returned=credit.receipt.amount_minor;}
    else if(reversal){check(reversal.t.status==='applied'&&reversal.receipt.amount_minor===debit.receipt.amount_minor,'REFERENCE_REVERSAL_MISMATCH');state='reversed';returned=reversal.receipt.amount_minor;}
    if(debit.a.game_id===game_id)rows.push({kind:'round',reference:round,session_id:debit.a.session_id,currency:op.currency,scale:op.scale,gross_minor:debit.receipt.amount_minor,returns_minor:returned,state});
   }
   const payload={version:1,environment:'sandbox',deployment_id:w.identity.core_audience,operator_id,game_id,key_id:evidenceKeyId(publicKey),nonce:randomUUID(),issued_at:now,period_start,period_end,complete:true,synthetic_only:true,rows};
   return {payload,signature:signEvidence(PURPOSE,payload,privateKey)};
  });
 }
}
