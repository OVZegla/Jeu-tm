import fs from 'node:fs'; import vm from 'node:vm';
const code = ['00-math.js','30-track.js'].map(f=>fs.readFileSync('src/js/'+f,'utf8')).join('\n') + '\n;globalThis.T={TRACK,TERRAIN,PLAZA};';
const ctx = {console}; vm.createContext(ctx); const t0=Date.now(); vm.runInContext(code, ctx); console.log('gen ms', Date.now()-t0);
const {TRACK,TERRAIN} = ctx.T;
let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9,hmin=1e9,hmax=-1e9,gmax=0;
for(let k=0;k<TRACK.N;k++){x0=Math.min(x0,TRACK.xs[k]);x1=Math.max(x1,TRACK.xs[k]);z0=Math.min(z0,TRACK.zs[k]);z1=Math.max(z1,TRACK.zs[k]);hmin=Math.min(hmin,TRACK.ys[k]);hmax=Math.max(hmax,TRACK.ys[k]);const g=Math.abs(TRACK.ys[(k+1)%TRACK.N]-TRACK.ys[k])/2;gmax=Math.max(gmax,g);}
console.log('N',TRACK.N,'len',TRACK.length,'bbox',x0.toFixed(0),x1.toFixed(0),z0.toFixed(0),z1.toFixed(0),'h',hmin.toFixed(1),hmax.toFixed(1),'maxgrade',gmax.toFixed(3));
// min separation between non-neighbour samples
let minsep=1e9, at=null;
for(let a=0;a<TRACK.N;a+=1)for(let b=a+40;b<TRACK.N;b+=1){ if(TRACK.N-b+a<40)continue; const d=Math.hypot(TRACK.xs[a]-TRACK.xs[b],TRACK.zs[a]-TRACK.zs[b]); if(d<minsep){minsep=d;at=[a,b];}}
console.log('min separation', minsep.toFixed(1), at, 'dh', at && (TRACK.ys[at[0]]-TRACK.ys[at[1]]).toFixed(1));
let maxc=0; for(let k=0;k<TRACK.N;k++) maxc=Math.max(maxc,Math.abs(TRACK.curv[k])); console.log('min radius', (1/maxc).toFixed(1));
const W=800,H=800, s=Math.min(W/(x1-x0+60),H/(z1-z0+60));
const X=x=>(x-x0+30)*s, Z=z=>H-(z-z0+30)*s;
let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#223"/>`;
for(let j=0;j<TERRAIN.nz;j+=2)for(let i=0;i<TERRAIN.nx;i+=2){const x=TERRAIN.x0+i*TERRAIN.cell,z=TERRAIN.z0+j*TERRAIN.cell; if(x<x0-30||x>x1+30||z<z0-30||z>z1+30)continue; const h=TERRAIN.H[j*TERRAIN.nx+i]; const c=Math.round(Math.max(0,Math.min(255,100+h*2))); svg+=`<rect x="${X(x)}" y="${Z(z)}" width="${TERRAIN.cell*2*s+1}" height="${TERRAIN.cell*2*s+1}" fill="rgb(${c/2},${c},${c/2})"/>`;}
let d='';for(let k=0;k<TRACK.N;k++)d+=(k?'L':'M')+X(TRACK.xs[k]).toFixed(1)+' '+Z(TRACK.zs[k]).toFixed(1);
svg+=`<path d="${d}Z" stroke="#fc0" stroke-width="${7*s}" fill="none"/>`;
for(let k=0;k<TRACK.N;k+=50)svg+=`<text x="${X(TRACK.xs[k])}" y="${Z(TRACK.zs[k])}" fill="white" font-size="11">${k}:${TRACK.ys[k].toFixed(0)}</text>`;
svg+=`<circle cx="${X(0)}" cy="${Z(0)}" r="5" fill="red"/></svg>`;
fs.writeFileSync(process.argv[2]||'/tmp/track.svg',svg);
