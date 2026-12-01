import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spec} from '../lib/docs.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('canonical XDPLAY package and container metadata, brand asset paths and UI labels',()=>{
 for(const [path,name] of [['../../package.json','xdplay-portal'],['../package.json','xdplay-provider-core'],['../../reference-wallet/package.json','xdplay-reference-wallet']])assert.equal(JSON.parse(read(path)).name,name);
 for(const path of ['../public/index.html','../../src/app/layout.tsx','../../src/components/portal.tsx','../../src/components/v4-playground.tsx']){
 const value=read(path);assert.match(value,/XDPLAY/);assert.doesNotMatch(value,/\bSoft Tech\b/i);
 }
 assert.match(read('../../src/data/games.ts'),/\/assets\/xdplay-logo\.svg/);
 assert.match(read('../../public/assets/xdplay-logo.svg'),/<svg/);
 for(const path of ['../Dockerfile','../development/Dockerfile','../../reference-wallet/Dockerfile','../../qualification/Dockerfile'])assert.match(read(path),/LABEL org\.opencontainers\.image\.vendor="XDPLAY"/);
});
test('branding retains existing authentication wire contract and release safeguards',()=>{
 const s=spec();
 assert.match(s.info.title,/XDPLAY/);
 assert.equal(s.components.securitySchemes.OperatorKey.name,'X-SoftTech-Key');
 assert.match(JSON.stringify(s['x-signing']),/softtech\.v2/);
 assert.equal(s['x-wallet-callback'].signature_domain,'softtech.wallet.v2');
 assert.match(read('../server.mjs'),/app:'soft-tech-provider-core'/);
 assert.match(read('../../reference-wallet/server.mjs'),/service:'softtech-reference-wallet'/);
 assert.match(read('../development/operator-handoff-readiness.mjs'),/manual_activation_available:false/);
 assert.match(read('../development/operator-handoff-readiness.mjs'),/production_enabled:false/);
});