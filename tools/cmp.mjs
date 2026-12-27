import {open,sharp} from './lab.mjs';import fs from 'fs';
/* the app's own finished picture (as on screen), simulated time budget: n samples, then finishStep; v20 = its 64-sample picture */
const [,,file,tag,nmax]=process.argv;fs.mkdirSync('out',{recursive:true});
const SC={default:'',water:"S.sky.fogDensity=.1;S.sun.el=20;obj('sphere',-1130,620,14,2,'#f2f3f5');obj('cube',-1085,625,11,4,'#d0342c');cam(-1190,9,735,.67,-.06)",
objects:"obj('cube',-26,120,9,4,'#d0342c');obj('sphere',0,118,9,3,'#ffc25a');obj('cylinder',24,120,8,0,'#a39a8c');obj('sphere',-4,146,5,1,'#ece8e2');obj('sphere',14,150,5,7,'#cfe8ff');obj('tree',48,112,12,9,'#4f7d32');S.sun.el=28;S.sun.az=250;cam(0,22,205,0,-.16)",
clouds:"S.sun.el=42;S.sky.cloudVol=true;S.sky.cloudCover=.55;S.sky.fogDensity=.1;cam(0,420,700,0,-.42)",sunset:"S.sun.el=3;S.sun.az=235;S.sky.shafts=.8;cam(-1190,14,735,.67,.02)"};
const p=await open(file,{w:640,h:400});
for(const k of (process.argv[5]||Object.keys(SC).join()).split(',')){await p.scene(SC[k]);
 await p.run(`{S.render.quality=1;W=0;resize();changed();if(typeof QUAL[1].lim!=='undefined'){QUAL[1].lim=1e9;QUAL[1].max=${+nmax||8}}0}`);
 await p.evaluate(()=>{__loop.resume()});
 await p.waitForFunction(()=>__get(`typeof viewDone==='function'?viewDone():accN>=maxSamples()&&refineScale>=1`),null,{timeout:500000,polling:100});
 const png=await p.evaluate(()=>{const c=document.querySelector('canvas');__get(`typeof showStill==='function'?showStill():displayPass(acc[cur],null,W,H,1,1)`);return c.toDataURL('image/png')});
 fs.writeFileSync(`out/${tag}-${k}.png`,Buffer.from(png.split(',')[1],'base64'));console.log(tag,k)}
console.log('errs',p.errs.slice(0,5));await p.done();process.exit(0);
