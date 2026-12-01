// Local synthetic S3-compatible storage over real authenticated TLS.
// Never connects to Railway, R2, a real account or a public network.
import {execFileSync} from 'node:child_process';
import {randomUUID,randomBytes,timingSafeEqual} from 'node:crypto';
import {readFile,mkdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {request as httpsRequest} from 'node:https';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {startDiskS3Fixture} from './backup-disk-s3.mjs';
import {signS3,putEncryptedObjectFile,readEncryptedObjectFile} from '../../lib/backup-s3.mjs';
const roles=['provider','operator'];
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
function tlsFetcher(endpoint,ca){
 return async(url,opts)=>{
  if(new URL(url).origin!==endpoint||opts.redirect!=='manual')throw Error('QA_TLS_ORIGIN_DENIED');
  return new Promise((resolve,reject)=>{
   const req=httpsRequest(url,{method:opts.method,headers:opts.headers,ca,rejectUnauthorized:true,signal:opts.signal},res=>{
    const headers=new Headers();
    for(const [key,value] of Object.entries(res.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(', '):String(value));
    const status=res.statusCode;
    if(status===204||status===304){res.resume();resolve(new Response(null,{status,headers}));return;}
    resolve(new Response(Readable.toWeb(res),{status,headers}));
   });
   req.on('error',reject);
   if(opts.body===undefined)req.end();
   else if(Buffer.isBuffer(opts.body)||typeof opts.body==='string')req.end(opts.body);
   else pipeline(opts.body,req).catch(reject);
  });
 };
}
export async function startReferenceOffsiteFixture(dir){
 await mkdir(dir,{recursive:true,mode:0o700});
 const certPath=join(dir,'fixture-cert.pem'),keyPath=join(dir,'fixture-key.pem');
 // Ephemeral self-signed certificate with exact loopback IP SAN. Trust only
 // this certificate in this test client; never disable certificate checks.
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-sha256','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',keyPath,'-out',certPath],{stdio:'ignore'});
 const ca=await readFile(certPath),key=await readFile(keyPath);
 const prefix='xdplay-v2-qa/'+randomUUID()+'/';
 const secrets=Object.fromEntries(roles.map(role=>[role,{accessKeyId:'qa-'+role+'-'+randomUUID(),secretAccessKey:randomBytes(32).toString('hex')}]));
 let endpoint,denied=0,authenticated=0;
 const authorize=(req,url,objectKey)=>{
  const role=roles.find(r=>objectKey===prefix+r+'.stbk');
  const credential=role&&secrets[role];
  if(!credential||url.pathname!=='/stream-test/'+objectKey||url.search||!['GET','PUT'].includes(req.method)){denied++;return false;}
  const date=req.headers['x-amz-date'],digest=req.headers['x-amz-content-sha256'];
  if(typeof date!=='string'||!/^\d{8}T\d{6}Z$/.test(date)||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest)){denied++;return false;}
  try{
   const iso=date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6,8)+'T'+date.slice(9,11)+':'+date.slice(11,13)+':'+date.slice(13,15)+'Z';
   const timestamp=new Date(iso);
   if(Math.abs(Date.now()-timestamp.getTime())>300000)throw Error('QA_STALE_STORAGE_REQUEST');
   const expected=signS3({method:req.method,endpoint,bucket:'stream-test',key:objectKey,region:'qa',...credential,payloadSha256:digest,now:timestamp});
   const valid=equal(req.headers.authorization,expected.headers.Authorization)&&req.headers.host===new URL(endpoint).host;
   if(valid){authenticated++;return true;}
  }catch{}
  denied++;return false;
 };
 const store=await startDiskS3Fixture(join(dir,'remote-objects'),{tls:{key,cert:ca,minVersion:'TLSv1.2'},authorize});
 endpoint=store.endpoint;
 const fetcher=tlsFetcher(endpoint,ca);
 const options=(role,credentialRole=role)=>({endpoint,bucket:'stream-test',region:'qa',key:prefix+role+'.stbk',...secrets[credentialRole],fetcher});
 return {
  endpoint,prefix,
  upload(role,source){return putEncryptedObjectFile({...options(role),source});},
  download(role,destination){return readEncryptedObjectFile({...options(role),destination});},
  wrongScope(role,destination){return readEncryptedObjectFile({...options(role,role==='provider'?'operator':'provider'),destination});},
  untrustedTLS(role,destination){return readEncryptedObjectFile({...options(role),fetcher:tlsFetcher(endpoint,undefined),destination});},
  stats(){return {...store.stats,authenticated,denied};},
  async assertEncrypted(role,marker){
   const data=await readFile(store.objects.get(prefix+role+'.stbk').path);
   if(data.subarray(0,6).toString()!=='STBK02'||data.includes(Buffer.from(marker)))throw Error('QA_REMOTE_NOT_ENCRYPTED');
  },
  async close(){await store.close();await rm(dir,{recursive:true,force:true});}
 };
}
