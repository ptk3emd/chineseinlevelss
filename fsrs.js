/* FSRS-6 memory equations (default 21 parameters), with Anki-style minute steps.
 https://open-spaced-repetition.github.io/ts-fsrs/guide/model/fsrs-6
 No historical ratings are invented on migration; existing due dates stay intact. */
(function(root){
'use strict';
const W=[.212,1.2931,2.3065,8.2956,6.4133,.8334,3.0194,.001,1.8722,.1666,.796,1.4835,.0614,.2629,1.6483,.6014,1.8729,.5425,.0912,.0658,.1542];
const DAY=86400000,clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),factor=Math.pow(.9,-1/W[20])-1;
const d0=g=>W[4]-Math.exp(W[5]*(g-1))+1;
function norm(c){
 const reps=Math.max(0,Number(c.reps)||0),state=['new','learning','relearning','review'].includes(c.state)?c.state:reps?'review':'new';
 const ease=clamp(Number(c.ease)||2.5,1.3,3.2),ivl=Math.max(0,Number(c.ivl)||0);
 return {...c,state:state==='new'&&reps?'review':state,reps,lapses:Math.max(0,Number(c.lapses)||0),ease,ivl,step:Math.max(0,c.step|0),s:reps?clamp(Number(c.s)||ivl||1,.001,36500):0,d:reps?clamp(Number(c.d)||11-ease*3,1,10):0};
}
function R(s,t){return Math.pow(1+factor*Math.max(0,t)/Math.max(.001,s),-W[20])}
function interval(s,ret=.9){return clamp(Math.round(s/factor*(Math.pow(clamp(ret,.7,.97),-1/W[20])-1)),1,36500)}
function memory(c,g,now){
 if(!c.reps||!c.s)return [W[g-1],clamp(d0(g),1,10)];
 const s=c.s,d=c.d,t=Math.max(0,Math.floor((now-(Number(c.last)||now))/DAY)),r=R(s,t);
 let ns;
 if(t===0){let inc=Math.pow(s,-W[19])*Math.exp(W[17]*(g-3+W[18]));ns=s*(g===1?inc:Math.max(1,inc))}
 else if(g===1)ns=Math.min(W[11]*Math.pow(d,-W[12])*(Math.pow(s+1,W[13])-1)*Math.exp(W[14]*(1-r)),s*Math.exp(-W[17]*W[18]));
 else ns=s*(1+Math.exp(W[8])*(11-d)*Math.pow(s,-W[9])*(Math.exp(W[10]*(1-r))-1)*(g===2?W[15]:1)*(g===4?W[16]:1));
 return [clamp(ns,.001,36500),clamp(W[7]*d0(4)+(1-W[7])*(d-W[6]*(g-3)*(10-d)/9),1,10)]
}
function schedule(raw,g,now=Date.now(),ret=.9,leech=8){
 const c=norm(raw);if(![1,2,3,4].includes(g))throw Error('Invalid rating');
 const [s,d]=memory(c,g,now);let {state,step,lapses}=c,ivl=interval(s,ret),ms=ivl*DAY;
 if(state==='review'&&g===1){lapses++;state='relearning';step=0;ms=10*60000}
 else if(state!=='review'){
  const steps=state==='relearning'?[10]:[1,10],learning=state==='relearning'?'relearning':'learning';
  if(g===1){state=learning;step=0;ms=steps[0]*60000}
  else if(g===2){state=learning;step=Math.min(step,steps.length-1);ms=Math.round(step===0&&steps.length>1?(steps[0]+steps[1])/2:step===0?steps[0]*1.5:steps[step])*60000}
  else if(g===3&&step+1<steps.length){state=learning;step++;ms=steps[step]*60000}
  else {state='review';step=0}
 }
 // Ordered review intervals including rounding; minute steps remain separate.
 if(state==='review'&&g>=3){const [hs]=memory(c,2,now);ivl=Math.max(ivl,interval(hs,ret)+1);if(g===4){const [gs]=memory(c,3,now);ivl=Math.max(ivl,interval(gs,ret)+1,interval(hs,ret)+2)}ivl=Math.min(36500,ivl);ms=ivl*DAY}
 return {...c,fsrsVersion:6,state,step,s,d,ivl,last:now,due:now+ms,reps:c.reps+1,lapses,suspended:!!c.suspended||(lapses>c.lapses&&lapses>=leech)};
}
root.HSKFSRS={norm,schedule,retrievability:R,interval};
if(typeof module!=='undefined')module.exports=root.HSKFSRS;
})(typeof window!=='undefined'?window:globalThis);
