// The fixed v17 test scenes. Usage: node scenes.mjs <index.html> <outdir> [scene,scene,...|all] [still|live|both] [render JSON]
// Writes <outdir>/<scene>-still.png and/or -live.png (live frame at a fixed 0.6 scale, camera drifting) + prints errors and bench().
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';import fs from 'fs';
const [,,file,out,which='all',mode='both',rj='{}']=process.argv;fs.mkdirSync(out,{recursive:true});
const obj=(type,x,z,s,mat,color,extra='')=>`(()=>{const S=__mesa.S();const g=Math.max(__mesa.terrainH(${x},${z}),S.water.on?S.water.level:-1e9);S.objects.push({uid:Math.floor(9e5+Math.random()*1e5),type:'${type}',pos:[${x},g+${s}*.92,${z}],size:[${s},${s},${s}],rot:20,mat:${mat},color:'${color}',mode:0,blend:8${extra}});__mesa.repack()})()`;
const cam=(x,y,z,yaw,pitch,fov=55)=>`(()=>{const c=__mesa.S().cam;const g=__mesa.terrainH(${x},${z});c.pos=[${x},Math.max(g,__mesa.S().water.level)+${y},${z}];c.yaw=${yaw};c.pitch=${pitch};c.fov=${fov};__mesa.markDirty()})()`;
export const SC={
 default:'0',
 lowsun:"__mesa.set('sun.el',5);__mesa.set('sun.az',250)",
 // row of objects close up on the ground: contact, penumbra, colour bleed, materials
 objects:[obj('cube',-26,120,9,4,'#d0342c'),obj('sphere',0,118,9,3,'#ffc25a'),obj('cylinder',24,120,8,0,'#a39a8c'),obj('sphere',-4,146,5,1,'#ece8e2'),obj('tree',48,112,12,9,'#4f7d32'),"__mesa.set('sun.el',28);__mesa.set('sun.az',250)",cam(0,22,205,0,-.16)].join(';'),
 // low over water with mountains and objects to reflect
 water:["__mesa.set('sky.fogDensity',.1)","__mesa.set('sun.el',20)",obj('sphere',-1130,620,14,2,'#f2f3f5'),obj('cube',-1085,625,11,4,'#d0342c'),obj('tree',-1165,600,14,9,'#4f7d32'),cam(-1190,9,735,.67,-.06)].join(';'),
 // high view, broken cloud: cloud shadows on the land
 clouds:["__mesa.set('sun.el',42)","__mesa.set('sky.cloudVol',true)","__mesa.set('sky.cloudCover',.55)","__mesa.set('sky.fogDensity',.1)",cam(0,420,700,0,-.42)].join(';'),
 night:["__mesa.set('sun.el',-14)",obj('sphere',0,118,9,3,'#ffc25a'),cam(0,20,190,0,-.12)].join(';'),
};
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
for(const n of which==='all'?Object.keys(SC):which.split(',')){
  const p=await b.newPage({viewport:{width:640,height:400}});const errs=[];
  p.on('console',m=>{if(/error|warning/.test(m.type())&&!/ReadPixels|ERR_FAILED/.test(m.text()))errs.push(m.text().slice(0,300))});p.on('pageerror',e=>errs.push('PAGEERR '+e.message));
  await p.addInitScript(()=>{try{localStorage.clear()}catch(e){};window.__stop=false});await p.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
  const src=fs.readFileSync(file,'utf8').replace('window.__mesa={','window.__get=n=>eval(n);window.__mesa={');const tmp=`/tmp/_t${process.pid}.html`;fs.writeFileSync(tmp,src);
  let r={scene:n};try{await p.goto('file://'+tmp);await p.waitForFunction(()=>window.__mesa,null,{timeout:240000});
    await p.evaluate(`Object.assign(__mesa.S().render,${rj})`);await p.evaluate(SC[n]);await p.evaluate(()=>{__mesa.select(-1);__mesa.setQ(0);document.body.classList.add('noui')});
    await p.waitForFunction(()=>{const i=__mesa.info();return i.bakeOK&&i.shadowMap},null,{timeout:180000});
    if(mode!=='live'){await p.evaluate(()=>__mesa.markDirty());await p.waitForFunction(()=>document.querySelector('#ringt').textContent==='Ready',null,{timeout:300000});await p.screenshot({path:`${out}/${n}-still.png`})}
    if(mode!=='still'){ // steady drift with the live scale pinned, so before/after live frames compare
      await p.evaluate(()=>new Promise(res=>{let k=0;const go=()=>{__get('scale=.6');__get("typeof pace!=='undefined'?pace.fix=.6:liveCeil=.6");__mesa.S().cam.pos[0]+=.15;__mesa.markDirty();if(++k<14)requestAnimationFrame(go);else res()};go()}));await p.screenshot({path:`${out}/${n}-live.png`})}
    r.bench=await p.evaluate(()=>__mesa.bench?__mesa.bench(6):null)}catch(e){r.fail=e.message.slice(0,300)}
  r.errs=[...new Set(errs)];console.log(JSON.stringify(r));fs.rmSync(tmp,{force:true});await p.close()}
await b.close();
