// Test-only servers for exported REAL App.tsx bundles and fictional engine-derived mobile DTOs.
// Binds loopback only. No database, production endpoint, real account, native health or credential access.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
const root=path.resolve(import.meta.dirname,'..');
const input=process.argv[2];if(!input)throw Error('Pass the REC13FI mobile-render-fixtures.json path');
const fixtures=JSON.parse(await fs.readFile(input,'utf8'));
const evidence=path.join(root,'.qa/rec13fi/browser-evidence');await fs.mkdir(evidence,{recursive:true});
const languages={baseline:'en',integrated:'en'};const timing=[];const requests=[];
const user={userId:'rec13fi-fictional-no-database',fullName:'Fictional Profile',email:'fictional@example.invalid',gender:'male'};
function bootstrap(phase,lang){
 return `<script>localStorage.setItem('velora.language.v1',${JSON.stringify(lang)});localStorage.setItem('velora_session',JSON.stringify({token:'rec13fi-fictional-session-not-a-JWT',rememberMe:true,user:${JSON.stringify(user)}}));
 const phase=${JSON.stringify(phase)},lang=${JSON.stringify(lang)};let mounted=null;let sent=false;const start=performance.now();
 const tick=setInterval(()=>{const home=document.querySelector('[data-testid="home-category-grid"]');if(home&&mounted===null)mounted=performance.now();
 if(home&&!document.querySelector('[data-testid="launch-splash"]')&&!sent){sent=true;clearInterval(tick);const paints=performance.getEntriesByType('paint');
 const value={phase,lang,document_ms:performance.now(),home_data_ready_ms:mounted,visible_home_ms:performance.now(),bootstrap_ms:start,
 fcp_ms:paints.find(p=>p.name==='first-contentful-paint')?.startTime??null,script_resources:performance.getEntriesByType('resource').filter(r=>r.initiatorType==='script').map(r=>({bytes:r.transferSize,duration_ms:r.duration})),
 viewport:{width:innerWidth,height:innerHeight},fixture:true};navigator.sendBeacon('/__timing',JSON.stringify(value));}},20);
 window.addEventListener('error',e=>navigator.sendBeacon('/__pageerror',JSON.stringify({phase,lang,message:String(e.message)})));
 </script>`;
}
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css','.json':'application/json','.mp4':'video/mp4','.png':'image/png','.jpg':'image/jpeg','.ttf':'font/ttf','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
function json(res,value,status=200){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));}
async function body(req){let text='';for await(const part of req){text+=part;if(text.length>100000)throw Error('Fixture body too large');}return text?JSON.parse(text):{};}
const servers=[];
for(const [phase,port,folder] of [['baseline',18795,'baseline-app'],['integrated',18796,'integrated-app']]){
 const dir=path.join(root,'.qa/rec13fi',folder);
 const server=http.createServer(async(req,res)=>{try{
  const u=new URL(req.url,'http://127.0.0.1:'+port);
  if(u.pathname==='/__timing'&&req.method==='POST'){timing.push(await body(req));await fs.writeFile(path.join(evidence,'startup-samples.json'),JSON.stringify(timing,null,2));return json(res,{ok:true});}
  if(u.pathname==='/__pageerror'&&req.method==='POST'){requests.push({kind:'pageerror',...await body(req)});await fs.writeFile(path.join(evidence,'requests.json'),JSON.stringify(requests,null,2));return json(res,{ok:true});}
  let p=path.resolve(dir,'.'+decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname));
  if(!p.startsWith(dir+path.sep))return json(res,{error:'outside export'},403);
  let data=await fs.readFile(p);const type=types[path.extname(p)]??'application/octet-stream';
  if(p.endsWith('index.html')){const lang=u.searchParams.get('lang')==='ar'?'ar':'en';languages[phase]=lang;data=Buffer.from(data.toString().replace('<head>','<head>'+bootstrap(phase,lang)));}
  const headers={'Content-Type':type,'Cache-Control':'no-store'};
  const match=/bytes=(\d+)-(\d*)/.exec(req.headers.range??'');
  if(match){const start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),data.length-1):data.length-1;res.writeHead(206,{...headers,'Content-Range':`bytes ${start}-${end}/${data.length}`,'Accept-Ranges':'bytes','Content-Length':end-start+1});return res.end(data.subarray(start,end+1));}
  if(/text|javascript|json/.test(type)&&req.headers['accept-encoding']?.includes('gzip')){data=gzipSync(data);headers['Content-Encoding']='gzip';}
  res.writeHead(200,{...headers,'Content-Length':data.length});res.end(data);
 }catch(e){json(res,{error:'fixture static request failed'},404);}});
 server.listen(port,'127.0.0.1');servers.push(server);
}
const api=http.createServer(async(req,res)=>{try{
 const origin=req.headers.origin??'';const phase=origin.includes(':18795')?'baseline':'integrated';
 if(!['http://127.0.0.1:18795','http://127.0.0.1:18796'].includes(origin))return json(res,{error:'fixture origin required'},403);
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.setHeader('Access-Control-Allow-Methods','GET,PATCH,OPTIONS');
 if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
 const u=new URL(req.url,'http://127.0.0.1:18797');const p=u.pathname.toLowerCase();const lang=languages[phase];const f=fixtures.data[phase][lang];
 requests.push({phase,lang,method:req.method,path:u.pathname});await fs.writeFile(path.join(evidence,'requests.json'),JSON.stringify(requests,null,2));
 if(p==='/api/user/user/preferences'){if(req.method==='PATCH'){await body(req);return json(res,{preferredLanguage:lang});}return json(res,{preferredLanguage:lang});}
 if(req.method!=='GET')return json(res,{error:'fixture rejects record writes'},405);
 if(p==='/api/user/onboarding/status')return json(res,{requiresProfileCompletion:false,nextStep:'Complete'});
 if(p==='/api/v3/recommendations')return json(res,f.recommendations);
 if(p==='/api/v3/plans')return json(res,f.plans);
 if(p==='/api/v3/recommendations/feedback')return json(res,f.feedback);
 if(p==='/api/v3/education')return json(res,{categories:{}});
 if(p==='/api/ai/recommendations/context')return json(res,{weatherConsent:false,weatherAvailable:false,timeOfDay:'morning',timeZoneId:'Asia/Hebron'});
 if(p.includes('overview')||p.includes('dashboard'))return json(res,{today:'2026-12-16',connections:[],dailyTotals:[],steps:[],activity:[],sleep:[],latestDetailed:[],bloodPressure:null,unpairedBloodPressure:false,lastSuccessfulSync:null,verifications:[],sources:[],recommendationUse:{allowed:false,blockedReason:null,metrics:[]}});
 if(/reminder|labresult|bloodpressurereading|medication/.test(p))return json(res,[]);
 return json(res,{error:'No matching fictional fixture'},404);
 }catch(e){json(res,{error:'fixture API request failed'},500);}});
api.listen(18797,'127.0.0.1');servers.push(api);
console.log('REC13FI fictional fixture servers: baseline 18795, integrated 18796, API 18797; no database');
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{for(const s of servers)s.close();process.exit(0);});
