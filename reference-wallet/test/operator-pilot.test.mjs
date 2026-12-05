import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createWalletServer} from '../server.mjs';
const random=()=>randomBytes(40).toString('hex');
test('sandbox opening and callbacks survive restart; public test controls stay disabled',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'wetube-wallet-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const operator_id='op_pilot',player_ref='qa-pilot';
 const env={WALLET_DB_PATH:join(dir,'wallet.sqlite'),WALLET_ENVIRONMENT:'sandbox',WALLET_DEPLOYMENT_ID:'wetube-staging',WALLET_CORE_AUDIENCE:'core-staging',WALLET_ADMIN_TOKEN:random(),WALLET_MASTER_KEY:random(),WALLET_TEST_CONTROL_ENABLED:'false',WALLET_PILOT_OPERATOR_ID:operator_id,WALLET_PILOT_CALLBACK_SECRET:random(),WALLET_PILOT_CURRENCY:'VCOIN',WALLET_PILOT_SCALE:'0',WALLET_PILOT_PLAYER_REF:player_ref,WALLET_PILOT_OPENING_MINOR:'1000'};
 const {wallet}=createWalletServer({env});const op=wallet.operator(operator_id);
 try{
  assert.throws(()=>wallet.seed({operator_id,player_ref,amount_minor:'2000'}),/TEST_CONTROL_DISABLED/);
  assert.throws(()=>wallet.setFault({}),/TEST_CONTROL_DISABLED/);
  const p={operator_id,player_ref,game_id:'uno-luck',session_id:'ss_one',round_id:'rd_one',amount_minor:'10',currency:'VCOIN',scale:0,transaction_id:'rd_one:debit'};
  wallet.perform(op,'debit',p);wallet.perform(op,'debit',p);
  wallet.perform(op,'credit',{...p,amount_minor:'0',transaction_id:'rd_one:credit'});
 }finally{wallet.close();}
 const restarted=createWalletServer({env});
 try{const report=restarted.wallet.report(operator_id);assert.equal(report.accounts[0].balance_minor,'990');assert.equal(report.transactions.length,2);assert.ok(report.transactions.every(r=>r.session_id==='ss_one'&&r.game_id==='uno-luck'));assert.equal(report.reconciliation.status,'matched');}finally{restarted.wallet.close();}
 assert.throws(()=>createWalletServer({env:{...env,WALLET_PILOT_OPENING_MINOR:'2000'}}),/SEED_CONFLICT/);
 assert.throws(()=>createWalletServer({env:{...env,WALLET_DB_PATH:join(dir,'other.sqlite'),WALLET_ENVIRONMENT:'production'}}),/ISOLATED_SANDBOX_REQUIRED/);
});
