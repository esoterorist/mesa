// Shared test bench: loads a build of Mesa in headless Chrome, takes over its frame loop, and renders exact, repeatable pictures.
// One page serves many scenes, so shaders compile once. Used by cloudlab.mjs and doctor.mjs.
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';import {createRequire} from 'module';import fs from 'fs';import path from 'path';import os from 'os';
export const sharp=createRequire('/opt/npm-tools/')('sharp');
const IGN=/ReadPixels|ERR_FAILED|GPU stall/;
export async function launch(){return chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})}
export async function open(file,{browser,w=480,h=300,edit,skyOnly}={}){
  const own=!browser;browser=browser||await launch();const p=await browser.newPage({viewport:{width:w,height:h}});p.errs=[];
  p.on('console',m=>{if(/error|warning/.test(m.type())&&!IGN.test(m.text()))p.errs.push(m.text().slice(0,400))});p.on('pageerror',e=>p.errs.push('PAGEERR '+e.message));
  await p.addInitScript(()=>{try{localStorage.clear()}catch(e){}
    /* the page's frame loop, under our control: __loop.on = run as usual; off = frames happen only through __loop.step() */
    const R=window.requestAnimationFrame.bind(window),L=window.__loop={on:true,q:[],t:0,step(n=1,dt=16.7){for(;n>0;n--){const q=L.q;L.q=[];L.t=Math.max(L.t+dt,performance.now());for(const f of q)f(L.t)}},resume(){L.on=true;const q=L.q;L.q=[];q.forEach(f=>window.requestAnimationFrame(f))}};
    window.requestAnimationFrame=f=>L.on?R(t=>{if(L.on){L.t=t;f(t)}else L.q.push(f)}):(L.q.push(f),0)});
  await p.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
  let src=fs.readFileSync(file,'utf8');if(edit)src=edit(src);
  const n='window.__mesa={bench';if(!src.includes(n))throw new Error('no test hook in '+file);
  src=src.replace(n,'window.__get=n=>eval(n);'+n);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mesalab-')),tmp=path.join(dir,'index.html');fs.writeFileSync(tmp,src);
  await p.goto('file://'+tmp,{waitUntil:'commit',timeout:240000});await p.waitForFunction(()=>window.__mesa||document.querySelector('#err')?.style.display==='grid',null,{timeout:300000});
  const bad=await p.evaluate(()=>window.__mesa?null:document.querySelector('#errpre')?.textContent||'did not start');if(bad)throw new Error('start-up failed: '+bad.slice(0,1500));
  await p.evaluate(PAGE);
  p.run=s=>p.evaluate(s=>{const r=__get(s);return r===undefined||typeof r==='function'?null:r},s);
  // lets the page run until height cache, shadows, cloud maps and bounce light are all up to date, then holds it still
  p.maps=async()=>{await p.evaluate(()=>{if(!__loop.on)__loop.resume()});
    await p.waitForFunction(()=>__get(`boot.main()&&(!!rj||!booting)&&(off(P_BAKE)||S.render.bake===false||bakeOK&&shadowReady()&&giReady()&&!cm.job&&(typeof cloudReady!=='function'||cloudReady()))`),null,{timeout:400000,polling:50});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>{__loop.on=false;setTimeout(r,60)}))))};
  // sets a scene from the default state: code = statements that may use S, terrainH, cam(x,y,z,yaw,pitch,fov), obj(type,x,z,s,mat,color)
  p.scene=async code=>{if(!skyOnly)await p.evaluate(()=>{if(!__loop.on)__loop.resume()});await p.run(`{const D=defaultState();for(const k of Object.keys(S))if(!(k in D))delete S[k];Object.assign(S,D);seedScene();S.render.quality=0;S.sel=-1;
      const cam=(x,y,z,yaw,pitch,fov=55)=>{const g=y<0?0:Math.max(terrainH(x,z),S.water.on?S.water.level:-1e9);S.cam.pos=[x,g+Math.abs(y),z];S.cam.yaw=yaw;S.cam.pitch=pitch;S.cam.fov=fov};
      const obj=(type,x,z,s,mat,color)=>S.objects.push({uid:Math.floor(9e5+Math.random()*1e5),type,pos:[x,Math.max(terrainH(x,z),S.water.on?S.water.level:-1e9)+s*.92,z],size:[s,s,s],rot:20,mat,color,mode:0,blend:8});
      ${code||''};S.sel=-1;changed();0}`);await p.maps()};
  // o: {w,h,spp,live,seed,tile:[x,y,W,H]} -> {w,h,hdr:Float32Array (rgba, bottom row first), png:Buffer, ms}
  p.shot=async(o={})=>{const r=await p.evaluate(o=>__lab.shot(o),{w,h,spp:8,...o});
    const f=Buffer.from(r.hdr,'base64'),hdr=new Float32Array(f.buffer.slice(f.byteOffset,f.byteOffset+f.length)),ldr=Buffer.from(r.ldr,'base64');
    return {w:r.w,h:r.h,ms:r.ms,hdr,ldr,png:()=>sharp(ldr,{raw:{width:r.w,height:r.h,channels:4}}).flip().removeAlpha().png().toBuffer()}};
  // n frames of the app's own moving renderer (checkerboard + history), with `code` run before each ($k = frame index); returns the last `keep`
  p.motion=async(n,code,{keep=1,scale=.6}={})=>{const R=await p.evaluate(([n,c,k,s])=>__lab.motion(n,c,k,s),[n,code,keep,scale]);return R.map(r=>{const b=Buffer.from(r.ldr,'base64');return {w:r.w,h:r.h,ldr:b,png:()=>sharp(b,{raw:{width:r.w,height:r.h,channels:4}}).flip().removeAlpha().png().toBuffer()}})};
  p.done=async()=>{await p.close().catch(()=>0);fs.rmSync(dir,{recursive:true,force:true});if(own)await browser.close()};
  if(!skyOnly)await p.maps();else await p.evaluate(()=>{__loop.on=false});return p}
// Sky-only bench: skips every program but a small one that draws sky + fog + clouds (no land), so a shader edit is on screen in seconds.
export async function openSky(file,o={}){
  const p=await open(file,{...o,skyOnly:true,edit:s=>{const a=s;
    s=s.replace('startBuilds();\nconst boot=','const boot=').replace('function pollPrograms(){','function pollPrograms(){return;').replace(/function idleBuild\(now\)\{/,'function idleBuild(now){return;');
    s=s.replace('#if defined(PICK)\nvoid main(){',`#if defined(SKYTEST)
void main(){ZERO=min(uFrame,0);gIgnore=-1;vec2 FC=gl_FragCoord.xy+uTileOff;gSeed=(uint(FC.x+64.)*1973u+uint(FC.y+64.)*9277u+uint(uFrame)*26699u)|1u;rnd();rnd();
  vec2 uv=(2.*(floor(FC)+(HQ?ldSample(0):vec2(0.5)))-uRes)/uRes.y;vec3 ro=uCamPos,rd=normalize(uCamMat*vec3(uv*tan(uFov*0.5),1.));
  vec3 col=sky(rd,true);
#ifdef CIRRUS
  {vec4 ci=cirrus(ro,rd,1e9);col=mix(col,ci.rgb,ci.a);}
#endif
  vec4 fg=fogParams(ro,rd,1e9,HQ);vec4 cl=clouds(ro,rd,rd.y<-0.02&&ro.y<uCloudHeight?0.:1e9);if(rd.y>0.)col=mix(col,cl.rgb,cl.a)*fg.w+fg.xyz;else col=(col*fg.w+fg.xyz)*(1.-cl.a)+cl.rgb*cl.a;
  if(!(col.x==col.x&&col.y==col.y&&col.z==col.z))col=vec3(-1.);fragColor=vec4(mix(texelFetch(uPrev,ivec2(gl_FragCoord.xy),0).rgb,min(col,vec3(40.)),uBlend),cl.a);}
#elif defined(PICK)
void main(){`);
    if(s===a||!s.includes('SKYTEST'))throw new Error('sky bench: the hooks in index.html moved');return s}});
  await p.run(`(window.__sky=[prog('sky test live',[sceneSrc('LIVE LITE SKYTEST')],{vital:true}),prog('sky test',[sceneSrc('REFINE LITE SKYTEST')],{vital:true})],window.__skyErr='',0)`);
  p.build=()=>p.run(`(()=>{const t=performance.now();for(const P of [...__sky,...P_CMAP,P_DISP,...(typeof P_CNOISE!=='undefined'?[P_CNOISE].flat():[])]){if(!need(P))return P.what+' failed';P.used=true}booting=false;__skyOn=true;return Math.round(performance.now()-t)})()`);
  const r=await p.build();if(typeof r==='string')throw new Error(r+' '+p.errs.join(' '));p.compileMs=r;p.sky=true;
  /* cloud maps only: run their upkeep by hand until nothing changes */
  p.maps=()=>p.run(`{if(typeof updateCloudNoise==='function')for(let i=0;i<400&&!cloudReady();i++)updateCloudNoise(1e9);for(let i=0;i<40;i++){updateCloudMap();if(!cm.job&&(cm.ok||S.render.cloudShadows===false||S.sky.cloudCover<=.01||derived().dir[1]<=0))break}0}`);
  await p.maps();return p}
const PAGE=`window.__lab=__get(\`(()=>{const b64=a=>{const u=new Uint8Array(a.buffer);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
  let A=null,B=null,D=null;
  const pass=(T,P,w,h,q,b,x)=>{if(!window.__skyOn)return scenePass(T,P,w,h,q,b,x);const G=__sky[q];gl.bindFramebuffer(gl.FRAMEBUFFER,T.f);gl.viewport(0,0,w,h);gl.useProgram(G.prog);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,P.t);gl.uniform1i(U(G,'uPrev'),0);setUniforms(G,{res:[w,h],quality:q,blend:b,frame:frameNo++,...x});gl.drawArrays(gl.TRIANGLES,0,3)};const size=(w,h)=>{if(A&&A.w===w&&A.h===h)return;for(const t of [A,B,D])freeTarget(t);A=makeTarget(w,h);B=makeTarget(w,h);D=makeTarget(w,h,[gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE],gl.NEAREST)};
  return {shot({w,h,spp,live,seed=1000,tile,conv=0,dn=0,nohist=false}){size(w,h);frameNo=seed;const t0=performance.now();let T=A,P=B;
      const x={hideSel:true,conv};if(tile){x.tileOff=[tile[0],tile[1]];x.res=[tile[2],tile[3]]}
      if(live){pass(T,P,w,h,0,1,x);[T,P]=[P,T];pass(T,P,w,h,0,1,nohist?x:{...x,hist:{cam:JSON.parse(JSON.stringify(S.cam)),w,h}})}
      else for(let i=0;i<spp;i++){[T,P]=[P,T];pass(T,P,w,h,1,1/(i+1),{...x,sample:i})}
      const hdr=new Float32Array(w*h*4);gl.bindFramebuffer(gl.FRAMEBUFFER,T.f);gl.readPixels(0,0,w,h,gl.RGBA,gl.FLOAT,hdr);const ms=performance.now()-t0;
      dispDenoise=dn;displayPass(T,D.f,w,h,1,1);const ldr=new Uint8Array(w*h*4);gl.bindFramebuffer(gl.FRAMEBUFFER,D.f);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,ldr);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      return {w,h,ms,hdr:b64(hdr),ldr:b64(ldr)}},
    motion(n,code,keep,s){const out=[],go=eval('($k)=>{'+(code||'')+'}');liveHist=null;gpuT.off=true;gpuT.ok=false;
      for(let k=0;k<n;k++){go(k);repack();markDirty();/* our clock runs ahead of the real one: without this the app thinks the view came to rest */lastChange=Math.max(lastChange,__loop.t);scale=s;if(typeof pace!=='undefined')pace.fix=s;else liveCeil=s;__loop.step(1);
        if(k>=n-keep){const w=W,h=H,ldr=new Uint8Array(w*h*4);size(w,h);displayPass(acc[1-cur],D.f,w,h,dispScale[0],dispScale[1]);gl.bindFramebuffer(gl.FRAMEBUFFER,D.f);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,ldr);gl.bindFramebuffer(gl.FRAMEBUFFER,null);out.push({w,h,ldr:b64(ldr)})}}
      return out}}})()\`)`;
