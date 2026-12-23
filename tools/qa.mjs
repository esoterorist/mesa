// Functional sweep of Mesa in one headless page. Fails loudly (exit code 1) on any console error or warning, page error,
// GL error, black/NaN picture, lost work or a wait that never ends.
// Usage: node tools/qa.mjs <index.html> [outdir] [only: regexp of step names]      (software GL: 5-10 minutes)
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';import fs from 'fs';import path from 'path';
const [,,file,out='/tmp/mesa-qa',only='']=process.argv;fs.mkdirSync(out,{recursive:true});const RX=new RegExp(only);
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const tmp=path.join(out,`_qa${process.pid}.html`),fails=[];let nOK=0;
const SRC=fs.readFileSync(file,'utf8').replace('window.__mesa={','window.__get=n=>eval(n);window.__mesa={');fs.writeFileSync(tmp,SRC);
const IGN=/ReadPixels|ERR_FAILED|GPU stall/;
async function newPage({w=512,h=320,init='',mobile=false}={}){
  const ctx=await b.newContext({viewport:{width:w,height:h},hasTouch:mobile,isMobile:mobile}),p=await ctx.newPage();p.errs=[];
  p.on('console',m=>{if(/error|warning/.test(m.type())&&!IGN.test(m.text()))p.errs.push(m.text().slice(0,300))});p.on('pageerror',e=>p.errs.push('PAGEERR '+e.message+' '+(e.stack||'').split('\n')[1]));
  if(init)await p.addInitScript(init);await p.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
  await p.goto('file://'+tmp,{timeout:240000,waitUntil:'commit'});await p.waitForFunction(()=>window.__mesa,null,{timeout:240000});
  p.ev=s=>p.evaluate(s=>{const r=__get(s);return r===undefined||typeof r==='function'?null:r},s);
  p.frames=n=>p.evaluate(n=>new Promise(r=>{const f=()=>--n<=0?r():requestAnimationFrame(f);requestAnimationFrame(f)}),n);
  p.maps=()=>p.waitForFunction(()=>{const i=__mesa.info();return (!i.bakeAvailable||i.bakeOK&&i.shadowMap&&__get('shadowReady()')&&__get('giReady()')&&!__get('cm.job'))},null,{timeout:240000});
  p.ready=async()=>{await p.waitForFunction(()=>document.querySelector('#ringt').textContent==='Ready',null,{timeout:400000,polling:200})};
  // statistics of the picture as rendered (HDR, before display): share of NaN/exactly black pixels, mean brightness
  p.stats=()=>p.ev(`(()=>{const T=acc[(accN>0||strip>0)?cur:1-cur],w=Math.round(W*dispScale[0]),h=Math.round(H*dispScale[1]);if(!extF)return {bad:0,mean:1};const a=new Float32Array(w*h*4);gl.bindFramebuffer(gl.FRAMEBUFFER,T.f);gl.readPixels(0,0,w,h,gl.RGBA,gl.FLOAT,a);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    let bad=0,m=0;for(let i=0;i<a.length;i+=4){const s=a[i]+a[i+1]+a[i+2];if(!(s>0))bad++;else m+=s/3}return {bad:bad/(w*h),mean:m/(w*h)}})()`);
  return p}
async function step(p,name,fn,{pic=true}={}){if(only&&!RX.test(name))return;const t=Date.now();let e='';p.errs.length=0;
  try{const r=await fn();if(typeof r==='string')e=r;await p.frames(3);if(pic&&!e){const s=await p.stats();if(s.bad>.002)e=`black/NaN pixels ${(s.bad*100).toFixed(2)} %`;else if(!(s.mean>1e-4&&s.mean<30))e='mean brightness '+s.mean}}catch(x){e='THROW '+x.message.slice(0,300)}
  const g=await p.ev('gl.getError()').catch(()=>-1);if(g)e+=` | glError ${g}`;if(p.errs.length)e+=' | '+[...new Set(p.errs)].slice(0,3).join(' || ');
  if(e){fails.push(name+': '+e);console.log('FAIL',name,e);await p.screenshot({path:`${out}/fail-${name.replace(/\W+/g,'_')}.png`}).catch(()=>0)}else{nOK++;console.log('ok  ',name,((Date.now()-t)/1000).toFixed(1)+'s')}}
const live=(p,n,code='')=>p.evaluate(([n,c])=>new Promise(r=>{let k=0;const f=()=>{__get(`{${c.replaceAll('$k',k)}};markDirty()`);if(++k<n)requestAnimationFrame(f);else r()};f()}),[n,code]);
const eq=(a,b2,m)=>a===b2?undefined:`${m}: ${a} instead of ${b2}`;

let p=await newPage();
await step(p,'boot',async()=>{await p.maps();await p.ev('__mesa.setQ(0)');await p.ready()});
/* objects */
for(const t of ['mountain','rock','sphere','cube','cylinder','pyramid','torus','tree','blob','light'])await step(p,'create '+t,async()=>{const n=await p.ev('S.objects.length');await p.click(`[data-make=${t}]`);await live(p,2);return eq(await p.ev('S.objects.length'),n+1,'objects')});
await step(p,'every material, live and refined',async()=>{for(let m=0;m<10;m++){await p.ev(`(()=>{const o=S.objects.find(o=>o.type==='sphere');o.mat=${m};S.sel=o.uid;changed()})()`);await live(p,2);await p.frames(2);const s=await p.stats();if(s.bad>.002)return 'material '+m+' black '+s.bad}});
await step(p,'pick + drag an object',async()=>{
  const q=await p.ev(`(()=>{const o=S.objects.find(o=>o.type==='sphere');S.objects=[o];o.pos=[0,terrainH(0,60)+12,60];o.size=[14,14,14];S.sel=-1;S.cam.pos=[0,o.pos[1]+12,150];S.cam.yaw=0;S.cam.pitch=-.1;changed();return project(o.pos)})()`);
  await p.maps();await p.mouse.move(q[0],q[1]);await p.mouse.down();for(let i=1;i<6;i++){await p.mouse.move(q[0]+i*8,q[1]);await p.frames(1)}await p.mouse.up();
  return await p.ev('selected()&&selected().type')!=='sphere'?'not selected':Math.abs(await p.ev('selected().pos[0]'))>2?undefined:'did not move'});
await step(p,'duplicate, delete, undo, redo',async()=>{const n=()=>p.ev('S.objects.length'),a=await n();await p.keyboard.press('Control+d');const c=await n();await p.keyboard.press('Delete');const d=await n();await p.keyboard.press('Control+z');const e=await n();await p.keyboard.press('Control+Shift+z');const f=await n();return eq([a+1,a,a+1,a].join(),[c,d,e,f].join(),'counts')});
await step(p,'carve, blend, 16 objects',async()=>{await p.ev(`(()=>{const T=['sphere','cube','cylinder','torus','pyramid','rock','blob','tree'];S.objects=[];for(let i=0;i<16;i++){const x=(i%8-3.5)*22,z=60-30*(i>>3);S.objects.push({uid:900+i,type:T[i%8],pos:[x,terrainH(x,z)+7,z],size:T[i%8]==='torus'?[9,3,0]:[8,8,8],rot:i*20,mat:i%10,color:'#c08040',mode:i%3,blend:6})}changed()})()`);await live(p,4);await p.ready()});
await step(p,'lava and lamps at night',async()=>{await p.ev(`S.sun.el=-14;S.objects.forEach((o,i)=>{o.mode=0;o.mat=i%2?6:7});for(let i=0;i<4;i++)S.objects.push({uid:950+i,type:'light',pos:[i*20-30,terrainH(i*20-30,80)+6,80],lift:6,color:'#ffb066',intensity:4,range:120,size:1});changed()`);await p.maps();await live(p,4);await p.ready()});
/* labs, presets */
await step(p,'five labs',async()=>{await p.ev("Object.assign(S,defaultState(),{cam:S.cam});changed()");for(const l of ['sky','terrain','object','render','help']){await p.click(`[data-lab=${l}]`);await p.frames(3)}});
for(const [k,n] of [['TERRAIN',await p.ev('TERRAIN_PRESETS.length')],['SKY',await p.ev('SKY_PRESETS.length')]])for(let i=0;i<n;i++)await step(p,`${k} preset ${await p.ev(`${k}_PRESETS[${i}].n`)}`,async()=>{
  await p.ev(`${k==='SKY'?'applySky':'applyTerrain'}(${k}_PRESETS[${i}]);S.cam.pos[1]=groundY(S.cam.pos[0],S.cam.pos[2])+60;changed()`);await live(p,3);await p.maps();await live(p,3);await p.ready()});
await step(p,'thumbnails',async()=>{await p.ev("openLab('sky');openLab('terrain')");await p.waitForFunction(()=>!__get('thumbQueue.length')&&!document.querySelectorAll('#pbody canvas.loading').length,null,{timeout:200000});await p.ev('closeLab()')});
/* light */
await step(p,'sun drag across the sky and below the horizon',async()=>{await p.ev("Object.assign(S,defaultState());changed()");await p.maps();await live(p,60,'S.sun.el=60-$k*1.5;S.sun.az+=3;changed()');await p.maps();return await p.ev('S.sun.el')<-20?undefined:'sun?'});
await step(p,'sun back up',async()=>{await live(p,20,'S.sun.el=-10+$k*2;changed()');await p.maps();await p.ready()});
await step(p,'fly 2 km while the sun moves',async()=>{await live(p,80,'S.cam.pos[0]+=25;S.cam.pos[1]=groundY(S.cam.pos[0],S.cam.pos[2])+40;S.sun.az+=.5;changed()');await p.maps();await p.ready()});
/* land */
await step(p,'brush stroke + undo',async()=>{await p.ev("S.cam.pos=[0,140,300];S.cam.yaw=0;S.cam.pitch=-.4;changed()");await p.maps();const h0=await p.ev('terrainH(0,0)');for(const m of ['raise','lower','smooth','flatten','erode'])await p.ev(`__mesa.brushAt('${m}',0,0,6)`);await p.ev("__mesa.brushAt('raise',0,0,12);S.brush.mode='off'");const h1=await p.ev('terrainH(0,0)');await live(p,2);for(let i=0;i<6;i++)await p.keyboard.press('Control+z');await p.maps();const h2=await p.ev('terrainH(0,0)');return h1-h0<1?'no change':Math.abs(h2-h0)>.01?`undo left ${h2-h0}`:undefined});
await step(p,'GPU erosion + undo',async()=>{await p.ev('startErosion()');await p.frames(12);await p.ev('finishErosion()');await p.maps();await p.keyboard.press('Control+z');await p.maps();return await p.ev('hmap.some(v=>Math.abs(v)>.06)')?'land not restored':undefined});
/* switches: on -> off -> on, moving and still */
for(const k of ['objShadows','cloudShadows','bounce','liveRefl','prepass','denoise','bake','shadowMap','adaptive','repro','sharpen'])await step(p,'switch '+k,async()=>{for(const v of [false,true]){await p.ev(`S.render.${k}=${v};changed()`);await live(p,4);if(v||!/bake|shadowMap/.test(k))await p.maps();await live(p,2);await p.frames(3)}await p.ready()});
for(const q of [1,2,0])await step(p,'quality '+q,async()=>{await p.ev(`__mesa.setQ(${q})`);await live(p,3);await p.frames(8)});
await step(p,'resize',async()=>{for(const s of [[700,300],[300,500],[512,320]]){await p.setViewportSize({width:s[0],height:s[1]});await live(p,4);await p.frames(3)}return eq(await p.ev('W+"x"+H'),'512x320','size')});
await step(p,'memory dots',async()=>{await p.ev("saveDot('cams',0);saveDot('moods',0)");await p.waitForFunction(()=>{const d=__mesa.S().dots;return d.cams[0].img&&d.moods[0].img},null,{timeout:60000});await p.ev("S.cam.pos[0]+=100;S.sun.az+=90;changed();recallDot('cams',0);recallDot('moods',0)");await p.waitForFunction(()=>!__get('camAnim'),null,{timeout:60000});return Math.abs(await p.ev('S.cam.pos[0]-S.dots.cams[0].cam.pos[0]'))>.5?'camera not recalled':undefined});
/* tiled renders against the refined viewport: brightness per 32 px block, and the tile seam */
const render=async(name,setup,{cmp=true,wait=true,samples=16,w=512,h=320}={})=>step(p,'render '+name,async()=>{await p.ev(setup+';changed()');if(wait){await p.maps();await p.ready()}
  let ref=null;if(cmp)ref='data:image/png;base64,'+(await (await p.locator('#view')).screenshot({path:`${out}/view-${name.replace(/\W+/g,'_')}.png`,style:'body>*:not(#view){visibility:hidden!important}'})).toString('base64');
  if(!wait)await live(p,3,'S.cam.pos[0]+=3');
  await p.ev(`(window.__mesaLast=null,__mesa.render.start({size:'custom',w:${w},h:${h},samples:${samples},fmt:'png'}),0)`);const t=Date.now();await p.waitForFunction(()=>__mesa.render.state()===null||__mesa.render.state().state!=='wait',null,{timeout:60000});const tw=(Date.now()-t)/1000;
  await p.waitForFunction(()=>__mesa.render.state()===null&&__mesa.render.last(),null,{timeout:400000});
  const r=await p.evaluate(async([ref])=>{const l=__mesa.render.last();const rd=async s=>{const i=await createImageBitmap(s);const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,i.width,i.height)};
    const A=await rd(l.blob),url=await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(l.blob)});let worst=0,mean=0,n=0,black=0;for(let q=0;q<A.data.length;q+=4)if(A.data[q]+A.data[q+1]+A.data[q+2]===0)black++;
    if(ref){const B=await rd(await (await fetch(ref)).blob());for(let by=0;by+32<=A.height;by+=32)for(let bx=0;bx+32<=A.width;bx+=32){let a=0,c=0;for(let y=0;y<32;y++)for(let x=0;x<32;x++){const q=((by+y)*A.width+bx+x)*4;a+=A.data[q+1];c+=B.data[q+1]}const d=(a-c)/1024;worst=Math.max(worst,Math.abs(d));mean+=d;n++}}
    let s=0,s0=0;for(let y=0;y<A.height;y++){const g=x=>A.data[(y*A.width+x)*4+1];s+=g(256)-g(255);s0+=Math.abs((g(255)-g(254)+g(257)-g(256))/2)}return {url,worst,mean:mean/Math.max(n,1),seam:Math.abs(s)/A.height,black:black/(A.width*A.height)}},[ref]);
  fs.writeFileSync(`${out}/render-${name.replace(/\W+/g,'_')}.png`,Buffer.from(r.url.split(',')[1],'base64'));await p.ev('closeModal()');
  console.log('      ',name,`wait ${tw.toFixed(1)} s, block diff worst ${r.worst.toFixed(1)} mean ${r.mean.toFixed(2)}, seam step ${r.seam.toFixed(2)}`);
  if(r.black>.002)return 'black '+r.black;if(tw>7.5)return 'waited '+tw+' s for the maps';if(cmp&&(r.worst>8||Math.abs(r.mean)>1.5))return 'differs from the viewport';if(r.seam>2)return 'tile seam '+r.seam});
const base="Object.assign(S,defaultState());S.render.quality=0;W=0;resize()";
await render('plain',base);
await render('lamp and object',base+";S.sun.el=-6;S.objects=[{uid:1,type:'sphere',pos:[0,terrainH(0,120)+9,120],size:[10,10,10],rot:0,mat:3,color:'#ffc25a',mode:0,blend:8},{uid:2,type:'light',pos:[25,terrainH(25,130)+9,130],lift:9,color:'#ffb066',intensity:4,range:150,size:1.5}];S.cam.pos=[0,terrainH(0,190)+22,190];S.cam.pitch=-.12");
await render('depth of field',base+';S.cam.aperture=4;S.cam.focus=120');
await render('started mid move',base,{cmp:false,wait:false});
for(const [n,c] of [['clouds off','S.sky.cloudCover=0'],['water off','S.water.on=false'],['sun below horizon','S.sun.el=-1.9'],['moon','S.sun.el=-20'],['bake off','S.render.bake=false'],['bounce off','S.render.bounce=false'],['shadow map off','S.render.shadowMap=false'],['volume clouds','S.sky.cloudVol=true']])await render(n,base+';'+c,{cmp:false,wait:false,samples:4,w:128,h:80});
await step(p,'cancel a render',async()=>{await p.ev("(__mesa.render.start({size:'custom',w:512,h:320,samples:64}),0)");await p.frames(4);await p.keyboard.press('Escape');await p.frames(3);return await p.ev('!!rj')?'still running':undefined});
/* files */
const old={mesa:1,scene:{v:1,sun:{az:200,el:20,intensity:3,color:'#ffe9d0',size:.6},sky:{zenith:'#2a5cb8',horizon:'#e9d6c2',cloudCover:.4,cloudSize:1,cloudHeight:950,cloudSoft:.3,cloudDark:.3,haze:.8,fogDensity:.3,fogHeight:40,fogColor:'#cdd6e2',shafts:.7,stars:0},terrain:{height:200,size:300,rough:.5,oct:8,erode:.9,ridge:0,terrace:0,seed:[3,7],low:'#4f6b2f',rock:'#6e5d4c',rock2:'#a08c74',snow:'#f4f6fa',snowLine:.5,grass:.9,trees:.6,leaf:'#335522',treeSize:9},water:{on:true,level:-30,color:'#1d4b5e',waves:1,clarity:.5},objects:[{uid:5,type:'tree',pos:[0,60,100],size:[12,16,12],rot:0,mat:9,color:'#4f7d32',mode:0,blend:8}],cam:{pos:[0,90,260],yaw:0,pitch:-.08,fov:55,aperture:0,focus:500},render:{quality:1,exposure:1,prepass:true,denoise:true}},hmap:''};
await step(p,'open a v13 scene file',async()=>{await p.ev(base);await p.setInputFiles('input[accept*=json]',{name:'old.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(old))});await p.waitForFunction(()=>__mesa.S().objects.length===1,null,{timeout:20000});await p.maps();await p.ev('__mesa.setQ(0)');await live(p,3);await p.ready();return await p.ev('S.render.bounce===true&&S.render.liveRefl===true&&giReady()')?undefined:'new switches missing'});
await step(p,'random worlds',async()=>{for(let i=0;i<4;i++){await p.ev("$('#dice').click()");await live(p,3);await p.maps();await p.frames(4);const s=await p.stats();if(s.bad>.002)return 'black '+s.bad}});
await p.context().close();
/* other starts */
const other=async(name,opt,fn)=>{if(only&&!RX.test(name))return;let q;try{q=await newPage(opt)}catch(e){fails.push(name+': '+e.message.slice(0,200));console.log('FAIL',name,e.message.slice(0,200));return}const boot=[...q.errs];await step(q,name,async()=>{q.errs.push(...boot);await fn(q)});await q.context().close()};
await other('autosaved v14 scene',{init:`localStorage.setItem('mesa.scene',${JSON.stringify(JSON.stringify({...old.scene,uidN:20}))})`},async q=>{await q.maps();await live(q,3);await q.frames(6);if(await q.ev('S.objects.length')!==1)throw new Error('scene not restored')});
await other('mobile viewport',{w:390,h:780,mobile:true},async q=>{await q.maps();await live(q,3);await q.frames(6);await q.screenshot({path:out+'/mobile.png'})});
await b.close();fs.rmSync(tmp,{force:true});
/* compile-only fallbacks need other sources: LITE refining program, no float targets, no timer/linear filtering */
for(const [name,ed] of [['fallback: lite refining program',s=>s.replace("[sceneSrc('REFINE BAKED')","['#version 300 es\\n#error test\\n'").replace("[sceneSrc('REFINE')","['#version 300 es\\n#error test\\n'")],['fallback: no float targets',s=>s.replace("gl.getExtension('EXT_color_buffer_float')","null")],['fallback: no float filtering',s=>s.replace("gl.getExtension('OES_texture_float_linear')","null")]]){
  if(only&&!RX.test(name))continue;const b2=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
  const s2=ed(SRC),q=await b2.newPage({viewport:{width:320,height:200}}),er=[];if(s2===SRC){fails.push(name+': edit did not apply');await b2.close();continue}fs.writeFileSync(tmp,s2);
  q.on('console',m=>{if(/error|warning/.test(m.type())&&!IGN.test(m.text())&&!/trying lite|trying a simpler version|cache unavailable|unavailable/.test(m.text()))er.push(m.text().slice(0,200))});q.on('pageerror',e=>er.push('PAGEERR '+e.message));await q.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
  let e='';try{await q.goto('file://'+tmp,{waitUntil:'commit',timeout:240000});await q.waitForFunction(()=>window.__mesa,null,{timeout:240000});await q.evaluate(()=>__mesa.setQ(0));await q.waitForFunction(()=>document.querySelector('#ringt').textContent==='Ready',null,{timeout:400000,polling:300});await q.evaluate(()=>{__mesa.set('sun.el',30)});await q.waitForTimeout(1500);
    const g=await q.evaluate(()=>__get('gl.getError()'));if(g)e='glError '+g;await q.screenshot({path:`${out}/${name.replace(/\W+/g,'_')}.png`})}catch(x){e='THROW '+x.message.slice(0,200)}
  if(er.length)e+=' | '+[...new Set(er)].slice(0,4).join(' || ');if(e){fails.push(name+': '+e);console.log('FAIL',name,e)}else{nOK++;console.log('ok  ',name)}await b2.close();fs.rmSync(tmp,{force:true})}
console.log(`\n${nOK} passed, ${fails.length} failed`);fails.forEach(f=>console.log(' -',f));process.exit(fails.length?1:0);
