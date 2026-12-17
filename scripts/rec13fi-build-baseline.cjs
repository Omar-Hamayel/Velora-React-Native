// Reproduce the completed REC13B-W presentation in THIS isolated checkout only, restore our edits in finally.
// Backups contain public presentation source; no account, setting or secret file is read or changed.
const fs=require('node:fs');const path=require('node:path');const cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const baseline='b894df1775478dbabced3006817a1917795edc5c';
const files=['src/v3/display.ts','src/v3/plan.ts','src/localization/presentation.ts',
 'src/screens/RecommendationsV3Screen.tsx','src/home/RecommendationsSummary.tsx'];
const backup=path.join(root,'.qa/rec13fi/baseline-build-backup');fs.mkdirSync(backup,{recursive:true});
const saved=new Map(files.map(f=>[f,fs.readFileSync(path.join(root,f))]));
for(const [f,bytes] of saved){const p=path.join(backup,f);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,bytes);}
try {
 for(const f of files)fs.writeFileSync(path.join(root,f),cp.execFileSync('git',['show',`${baseline}:${f}`],{cwd:root}));
 for(const platform of ['web','android']){
  const out=platform==='web'?'baseline-app':'baseline-android';
  const r=cp.spawnSync(process.execPath,[path.join(root,'node_modules/expo/bin/cli'),'export','--platform',platform,'--output-dir',`.qa/rec13fi/${out}`],
   {cwd:root,stdio:'inherit',env:{...process.env,CI:'1',EXPO_OFFLINE:'1',EXPO_PUBLIC_API_BASE_URL:'http://127.0.0.1:18797',EXPO_PUBLIC_ALLOW_LOCAL_HTTP:'true'}});
  if(r.status!==0)throw Error(`Baseline ${platform} export failed ${r.status}`);
 }
} finally {for(const [f,bytes] of saved)fs.writeFileSync(path.join(root,f),bytes);}
