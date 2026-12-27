/* CPU stand-in against the GPU picking program: same ids over a grid of rays */
import {open} from './lab.mjs';
const p=await open(process.argv[2],{w:320,h:200});
await p.run(`{const T=['sphere','cube','cylinder','torus','pyramid','rock','blob','tree'];S.objects=[];S.sel=-1;for(let i=0;i<8;i++){const x=(i%4-1.5)*34,z=40-45*(i>>2);S.objects.push({uid:900+i,type:T[i],pos:[x,terrainH(x,z)+14,z],size:T[i]==='torus'?[11,4,0]:[10,13,8],rot:i*25,mat:0,color:'#c08040',mode:0,blend:6})}S.cam.pos=[0,terrainH(0,150)+60,170];S.cam.yaw=0;S.cam.pitch=-.3;repack();0}`);
const r=await p.run(`{need(P_PICK);let n=0,same=0,bad={},hit=0;for(let y=-.95;y<1;y+=.06)for(let x=-.95;x<1;x+=.04){const g=pick([x,y]).id,c=cpuPick([x,y]).id;n++;if(g>0)hit++;if(g===c)same++;else bad[g+'>'+c]=(bad[g+'>'+c]||0)+1}JSON.stringify({n,hit,same,bad})}`);
console.log(r,p.errs);await p.done();process.exit(0)
