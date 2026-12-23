// Drags the sun over N frames and captures the picture at chosen frames, to look for pops in the terrain shadows.
// Usage: node sundrag.mjs <index.html> <outdir> [scene] [az|el|sunset] [frames] [deg per frame]
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';import fs from 'fs';
const [,,file,out,scene='default',axis='az',N='24',step='2']=process.argv;fs.mkdirSync(out,{recursive:true});
const setup={default:'0',lowsun:"__mesa.set('sun.el',5);__mesa.set('sun.az',250)"}[scene];
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:640,height:400}});const errs=[];
p.on('console',m=>{if(/error|warning/.test(m.type())&&!/ReadPixels|ERR_FAILED/.test(m.text()))errs.push(m.text().slice(0,300))});p.on('pageerror',e=>errs.push('PAGEERR '+e.message));
await p.addInitScript(()=>{try{localStorage.clear()}catch(e){}});await p.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
const tmp=`/tmp/_d${process.pid}.html`;fs.writeFileSync(tmp,fs.readFileSync(file,'utf8').replace('window.__mesa={','window.__get=n=>eval(n);window.__mesa={'));
await p.goto('file://'+tmp);await p.waitForFunction(()=>window.__mesa,null,{timeout:60000});
await p.evaluate(setup);await p.evaluate(()=>{__mesa.select(-1);__mesa.setQ(0);document.body.classList.add('noui')});
await p.waitForFunction(()=>{const i=__mesa.info();return i.bakeOK&&i.shadowMap},null,{timeout:180000});
// clouds off: they would hide the terrain's own shadow; frames stepped by hand, so each is one upkeep tick + one live frame
const r=await p.evaluate(async({N,step,axis})=>{const S=__mesa.S();S.sky.cloudCover=0;const cv=document.querySelector('#view'),shots=[],diffs=[];let prev=null;
  const c=document.createElement('canvas');c.width=640;c.height=400;const x=c.getContext('2d',{willReadFrequently:true});
  for(let i=0;i<N+16;i++){await new Promise(r=>requestAnimationFrame(r));__get('scale=1');__get("typeof pace!=='undefined'?pace.fix=1:liveCeil=1");
    if(i>=2&&i<N+2){if(axis==='az')S.sun.az+=step;else S.sun.el=Math.max(-20,S.sun.el-step);}
    __mesa.markDirty();await new Promise(r=>requestAnimationFrame(r));
    x.drawImage(cv,0,0,640,400);const d=x.getImageData(0,0,640,400).data;let s=0;if(prev){for(let q=0;q<d.length;q+=4)s+=Math.abs(d[q+1]-prev[q+1]);diffs.push(+(s/256000).toFixed(2))}prev=d;
    shots.push(c.toDataURL('image/jpeg',.9))}
  return {shots,diffs,on:__mesa.info().shadowMap}},{N:+N,step:+step,axis});
r.shots.forEach((u,i)=>fs.writeFileSync(`${out}/f${String(i).padStart(2,'0')}.jpg`,Buffer.from(u.split(',')[1],'base64')));
await p.waitForFunction(()=>document.querySelector('#ringt').textContent==='Ready',null,{timeout:300000}).catch(()=>errs.push('never Ready'));
await p.screenshot({path:`${out}/settled.png`});
console.log(JSON.stringify({diffs:r.diffs,errs:[...new Set(errs)]}));fs.rmSync(tmp,{force:true});await b.close();
