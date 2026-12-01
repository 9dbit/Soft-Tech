import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {createDevelopmentServer} from '../development/server.mjs';
const server=createDevelopmentServer({env:{NODE_ENV:'test',CORE_ENVIRONMENT:'development',XDPLAY_DEVELOPMENT_ONLY:'true'}});
server.listen(0,'127.0.0.1');await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
const out='qa-artifacts/xdplay-v2';
await mkdir(out,{recursive:true});
let browser;
const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(process.env.GITHUB_SHA&&process.env.GITHUB_SHA!==sourceCommit)throw Error('QA source commit mismatch');
const proof={schema_version:1,scope:'local_browser_qa',passed:false,viewports:[],five_game_display_contracts:false,pages:['commercial','identity','policies','reconciliation','display_lab'],source_commit:sourceCommit,source_tree_dirty:Boolean(execFileSync('git',['status','--porcelain','--untracked-files=normal'],{encoding:'utf8'}).trim())};
async function login(page){
 await page.goto(origin);
 await page.locator('[data-login-role="owner"]').click();
 await page.locator('#app-shell:not([hidden])').waitFor();
}
async function route(page,id){
 await page.locator('#workspace-nav [data-route="'+id+'"]').click();
 await page.waitForFunction(r=>location.hash==='#'+r,id);
}
async function submit(page,selector,endpoint){
 const response=page.waitForResponse(r=>r.url().endsWith(endpoint)&&r.request().method()==='POST');
 await page.locator(selector+' button[type=submit]').click();
 const r=await response;assert.ok(r.ok(),endpoint+': '+r.status()+' '+await r.text());
 return r.json();
}
async function overflow(page,label){
 const size=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
 assert.ok(size.scroll<=size.width+6,label+' horizontal overflow '+JSON.stringify(size));
}
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
 for(const [name,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
  const page=await browser.newPage({viewport});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await login(page);
  await route(page,'commercial');
  await page.locator('#commercial-currency-form').waitFor();
  await submit(page,'#commercial-currency-form','/api/commercial-v2/currencies');
  await page.locator('#commercial-simulator-form').waitFor();
  const sim=await submit(page,'#commercial-simulator-form','/api/commercial-v2/simulate');
  assert.equal(sim.fee_minor,'20000');
  await page.waitForFunction(()=>document.getElementById('commercial-simulator-result')?.textContent.includes('SAMPLE FEE:'));
  await overflow(page,name+' commercial');
  await page.screenshot({path:out+'/'+name+'-commercial.png',fullPage:true});
  await route(page,'displayLab');
  await page.locator('#display-lab-status[data-state="ready"]').waitFor();
  assert.equal(await page.locator('[data-game-id]').count(),5);
  assert.equal(await page.locator('[data-amount="balance"]').first().innerText(),'Rp 1.000.000');
  await page.locator('#display-lab-form [name="balance"]').fill('9007199254740993');
  await page.locator('#display-lab-form button[type=submit]').click();
  assert.equal(await page.locator('[data-amount="balance"]').first().innerText(),'Rp 900.719.925.474.099.300');
  await page.locator('#display-lab-form [name="stake"]').fill('1.5');
  await page.locator('#display-lab-form button[type=submit]').click();
  await page.locator('#display-lab-status[data-state="error"]').waitFor();
  assert.equal(await page.locator('[data-game-id]').count(),0);
  await page.locator('#display-lab-form [name="stake"]').fill('1000');
  await page.locator('#display-lab-form [name="balance"]').fill('10000');
  await page.locator('#display-lab-form button[type=submit]').click();
  await page.locator('#display-lab-status[data-state="ready"]').waitFor();
  await page.locator('#display-lab-form [name="snapshot"]').selectOption('op_dev_alpha|1');
  await page.waitForFunction(()=>document.querySelector('[data-amount="balance"]')?.textContent==='TC 10.000');
  await overflow(page,name+' display lab');
  await page.screenshot({path:out+'/'+name+'-display-lab.png',fullPage:true});
  await route(page,'identityV2');
  await page.locator('#v2-profile-form').waitFor();
  await submit(page,'#v2-profile-form','/api/commercial-v2/operator-profiles');
  await page.getByText('test-alpha.invalid',{exact:true}).waitFor();
  const p=await submit(page,'#v2-player-form','/api/commercial-v2/players/resolve');
  await page.getByText(p.player.player_id,{exact:true}).waitFor();
  await submit(page,'#v2-display-form','/api/commercial-v2/display');
  await page.waitForFunction(()=>document.getElementById('v2-display-result')?.textContent.includes('Original:'));
  await overflow(page,name+' identity');
  await page.screenshot({path:out+'/'+name+'-identity.png',fullPage:true});
  await route(page,'policyV2');
  await page.locator('#v2-policy-draft').waitFor();
  await submit(page,'#v2-policy-draft','/api/commercial-v2/policies');
  await page.locator('td').filter({hasText:'Global default'}).waitFor();
  await page.locator('#role-switch').selectOption('approver');
  await page.locator('.v2-policy-approve').waitFor();
  await submit(page,'.v2-policy-approve','/api/commercial-v2/policies/approve');
  await page.getByText('Simulated approved',{exact:true}).waitFor();
  const result=await submit(page,'#v2-policy-simulate','/api/commercial-v2/policies/simulate');
  assert.equal(result.fee_minor,'20000');
  await page.waitForFunction(()=>document.getElementById('policy-sim-result')?.textContent.includes('Commercial invoice eligible: NO'));
  await overflow(page,name+' policies');
  await page.screenshot({path:out+'/'+name+'-policies.png',fullPage:true});
  await page.locator('#role-switch').selectOption('owner');
  await route(page,'usageV2');
  await page.locator('#v2-usage-run').waitFor();
  assert.match(await page.locator('#protected-evidence-boundary').innerText(),/isolated local Core QA engine/);
  const run=await submit(page,'#v2-usage-run','/api/commercial-v2/usage-runs');
  assert.equal(run.run.result.status,'attention');
  assert.equal(run.run.result.matched_count,1);
  assert.equal(run.run.commercial_invoice_eligible,false);
  await page.getByText('Latest run · attention',{exact:true}).waitFor();
  for(const code of ['MISSING_RECEIPT','DUPLICATE_RECEIPT','AMOUNT_MISMATCH','CURRENCY_MISMATCH','PENDING_EVIDENCE','UNEXPECTED_RECEIPT'])await page.getByText(code,{exact:true}).waitFor();
  await overflow(page,name+' reconciliation');
  await page.screenshot({path:out+'/'+name+'-reconciliation.png',fullPage:true});
  await route(page,'analyticsV2');
  await page.locator('#analytics-v2-status').getByText('8 synthetic transaction records',{exact:false}).waitFor();
  await page.locator('#analytics-v2-form [name="status"]').selectOption('matched');
  await page.locator('#analytics-v2-form button[type=submit]').click();
  await page.waitForFunction(()=>document.getElementById('analytics-v2-status')?.textContent.startsWith('1 synthetic transaction'));
  await page.locator('[data-analytics-detail]').click();
  await page.waitForFunction(()=>document.getElementById('analytics-v2-proof')?.textContent.includes('net_eligible_minor'));
  await page.waitForFunction(()=>document.getElementById('analytics-v2-invoice-status')?.textContent.includes('Invoice preview unavailable'));
  await overflow(page,name+' analytics');
  await page.screenshot({path:out+'/'+name+'-analytics.png',fullPage:true});
  await route(page,'usageV2');
  await page.reload();
  await page.getByText('Latest run · attention',{exact:true}).waitFor();
  await page.locator('#role-switch').selectOption('auditor');
  await page.getByText('Read-only role.',{exact:true}).waitFor();
  assert.equal(await page.locator('#v2-usage-run').count(),0);
  await page.getByText('Latest run · attention',{exact:true}).waitFor();
  assert.deepEqual(errors,[],name+' browser errors');
  proof.viewports.push(name);
  await page.close();
 }
 proof.passed=true;proof.five_game_display_contracts=true;
 await writeFile(out+'/browser-proof.json',JSON.stringify(proof,null,2)+'\n');
 console.log('PASS: desktop and mobile browser interactions, synthetic profile, identity, policy approval, currency, billing simulator and synthetic reconciliation.');
}finally{
 await browser?.close();
 server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
