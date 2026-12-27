/* behaviour after opening: add things at once, move, preset, play, render image, quality levels; reports errors and that every view ends */
import {open} from './lab.mjs';import fs from 'fs';
const p=await open(process.argv[2],{w:240,h:150});await p.evaluate(()=>__loop.resume());
const T=async(n,f,max=240000)=>{const t=Date.now();await f();await new Promise(r=>setTimeout(r,200));let ok=true;await p.waitForFunction(()=>__get('viewDone()&&!rj'),null,{timeout:max,polling:50}).catch(()=>ok=false);console.log(n,ok?'done':'STUCK',((Date.now()-t)/1000).toFixed(1)+'s',JSON.stringify(await p.evaluate(()=>{const i=__mesa.info();return {n:i.samples,took:Math.round(i.refineMs),res:i.refineScale,scale:+i.scale.toFixed(2)}})),p.errs.splice(0).join(' | ').slice(0,300))};
await T('first',()=>{});
await T('add gold torus+light',()=>p.run(`{S.objects.push({uid:9e5+1,type:'torus',pos:[0,terrainH(0,150)+8,150],size:[8,8,8],rot:0,mat:3,color:'#ffc25a',mode:0,blend:8});changed();0}`));
await T('move cam',()=>p.run(`S.cam.yaw+=.4;changed();0`));
await T('sun',()=>p.run(`S.sun.el=9;changed();0`));
await T('stars+dof',()=>p.run(`S.sun.el=-14;S.sky.stars=1;S.cam.aperture=1.5;S.cam.focus=200;changed();0`));
await T('terrain change',()=>p.run(`S.sun.el=30;S.cam.aperture=0;S.terrain.height*=1.2;changed();0`));
await T('draft',()=>p.run(`S.render.quality=0;W=0;resize();changed();0`));await T('best',()=>p.run(`S.render.quality=2;W=0;resize();changed();0`));
await T('play 2s',async()=>{await p.run('setPlay(true);0');await new Promise(r=>setTimeout(r,2000));await p.run('setPlay(false);0')});
await T('render image',async()=>{await p.evaluate(()=>__mesa.render.start({size:'custom',w:420,h:300,samples:8,fmt:'png'}));await p.waitForFunction(()=>!__mesa.render.state(),null,{timeout:200000}).catch(()=>console.log('render STUCK'));const px=await p.evaluate(()=>{const c=document.querySelector('#mbox img,#mbox canvas');return c?c.src?.slice(0,40):null});console.log('img',px);
 const b=await p.evaluate(async()=>{const c=document.querySelector('#mbox img');if(!c)return null;const r=await fetch(c.src).then(r=>r.blob());return await new Promise(k=>{const f=new FileReader();f.onload=()=>k(f.result.split(',')[1]);f.readAsDataURL(r)})});if(b)fs.writeFileSync('out/render.png',Buffer.from(b,'base64'))});
await T('open lab thumbs',()=>p.evaluate(()=>__mesa.openLab('sky')));await new Promise(r=>setTimeout(r,25000));console.log('thumbs left',await p.run('thumbQueue.length'));
fs.writeFileSync('out/lab.png',await p.screenshot());console.log('errs',p.errs);await p.done();process.exit(0);
