import {engineScores,engineNames,range,choose} from './stats.mjs';
export const BASE='engine-11', RANDOM_EXPECTED=0.8, MIN_HISTORY=50, INITIAL_HOLDOUT=104, FUTURE_HOLDOUT=52, ALPHA=.01;
const blends=[
 {id:'rank-all',label:'전체 순위 혼합',weights:[1,1,1,1,1,1,1,1,1,1,1,1]},
 {id:'rank-frequency',label:'빈도 중심 혼합',weights:[2,0,1,2,0,0,0,1,0,0,1,2]},
 {id:'rank-recent',label:'최근 흐름 혼합',weights:[0,2,2,1,0,1,2,0,0,0,2,1]},
 {id:'rank-diverse',label:'장단기 균형 혼합',weights:[1,0,1,1,2,0,1,1,1,1,1,1]}
];
export const MODELS=[...engineNames.map((label,i)=>({id:'engine-'+i,label,engine:i})),...blends];
const known=id=>MODELS.some(m=>m.id===id);
export function modelLabel(id){return MODELS.find(m=>m.id===id)?.label||id;}
export function modelRankings(history){
 const scores=engineScores(history),orders=engineNames.map((_,k)=>range.slice().sort((a,b)=>scores[b-1][k]-scores[a-1][k]||a-b));
 const ranks=orders.map(order=>{const by=Array(46);order.forEach((n,i)=>by[n]=44-i);return by});
 return Object.fromEntries(MODELS.map(m=>[m.id,m.engine!==undefined?orders[m.engine]:range.slice().sort((a,b)=>m.weights.reduce((p,w,k)=>p+w*(ranks[k][b]-ranks[k][a]),0)||a-b)]));
}
export function modelNumbers(history,id=BASE){
 if(!known(id))throw Error('Unknown statistical model: '+id);
 return modelRankings(history)[id].slice(0,6).sort((a,b)=>a-b);
}
function randomNumbers(round){
 let state=(Math.imul(round,6197)+19)>>>0;const a=range.slice();
 for(let i=a.length-1;i>0;i--){state=(Math.imul(state,1664525)+1013904223)>>>0;const j=Math.floor(state/4294967296*(i+1));[a[i],a[j]]=[a[j],a[i]];}
 return a.slice(0,6);
}
export function evaluateHistory(draws){
 const values=[];
 for(let i=MIN_HISTORY;i<draws.length;i++){
  const rankings=modelRankings(draws.slice(0,i)),actual=new Set(draws[i].numbers);
  const matches=Object.fromEntries(MODELS.map(m=>[m.id,rankings[m.id].slice(0,6).filter(n=>actual.has(n)).length]));
  values.push({round:draws[i].round,matches,random:randomNumbers(draws[i].round).filter(n=>actual.has(n)).length});
 }
 return values;
}
const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
const round3=n=>n===null?null:Math.round(n*1000)/1000;
const subset=(rows,from,through)=>rows.filter(r=>r.round>=from&&r.round<=through);
const challenger=(rows,incumbent)=>MODELS.filter(m=>m.id!==incumbent).map(m=>({id:m.id,mean:mean(rows.map(r=>r.matches[m.id]))??-1})).sort((a,b)=>b.mean-a.mean||a.id.localeCompare(b.id))[0].id;
function binomialTail(wins,losses){
 const n=wins+losses;if(!n)return 1;let p=2**(-n),tail=0;
 for(let k=0;k<=n;k++){if(k>=wins)tail+=p;p=p*(n-k)/(k+1);}return Math.min(1,tail);
}
export function randomTail(n,total){
 const single=Array.from({length:7},(_,k)=>choose(6,k)*choose(39,6-k)/choose(45,6));let dist=[1];
 for(let i=0;i<n;i++){const next=Array(dist.length+6).fill(0);for(let j=0;j<dist.length;j++)for(let k=0;k<=6;k++)next[j+k]+=dist[j]*single[k];dist=next;}
 return Math.min(1,dist.slice(Math.max(0,total)).reduce((a,b)=>a+b,0));
}
export function evaluateGate(rows,incumbent,candidate){
 if(!rows.length||!known(incumbent)||!known(candidate)||incumbent===candidate)throw Error('Invalid validation gate');
 const c=rows.map(r=>r.matches[candidate]),a=rows.map(r=>r.matches[incumbent]),delta=c.map((x,i)=>x-a[i]),wins=delta.filter(d=>d>0).length,losses=delta.filter(d=>d<0).length;
 const pairedP=binomialTail(wins,losses),randomP=randomTail(rows.length,c.reduce((x,y)=>x+y,0));
 const adopted=rows.length>=FUTURE_HOLDOUT&&mean(delta)>=.05&&pairedP<=ALPHA&&randomP<=ALPHA;
 return {from:rows[0].round,through:rows.at(-1).round,n:rows.length,incumbent,candidate,incumbentMean:round3(mean(a)),candidateMean:round3(mean(c)),delta:round3(mean(delta)),wins,losses,ties:rows.length-wins-losses,pairedP,randomP,adopted,reason:adopted?'passed':'not-passed'};
}
export function reviewModels(draws,previous=null,now=Date.now()){
 const latest=draws.at(-1)?.round;
 if(!Number.isInteger(latest)||draws.length<MIN_HISTORY+INITIAL_HOLDOUT+1)throw Error('Not enough chronological results');
 if(previous!==null&&(!known(previous.active)||!known(previous.nextGate?.candidate)||previous.active===previous.nextGate.candidate||previous.nextGate.through-previous.nextGate.from+1!==FUTURE_HOLDOUT||!Array.isArray(previous.decisions)||previous.through>latest||previous.schema!==1))throw Error('Invalid saved model state');
 if(previous?.through===latest)return previous;
 const rows=evaluateHistory(draws);
 let active=previous?.active??BASE,decisions=previous?.decisions?.slice()??[],gate=previous?.nextGate;
 if(!previous){
  const from=latest-INITIAL_HOLDOUT+1,train=rows.filter(r=>r.round<from),test=subset(rows,from,latest);
  const candidate=challenger(train,active),decision=evaluateGate(test,active,candidate);
  decisions.push({...decision,kind:'historical-holdout',trainingThrough:from-1});
  if(decision.adopted)active=candidate;
  gate={candidate:challenger(rows,active),selectedThrough:latest,from:latest+1,through:latest+FUTURE_HOLDOUT};
 }
 while(gate.through<=latest){
  const test=subset(rows,gate.from,gate.through);if(test.length!==FUTURE_HOLDOUT)throw Error('Validation rounds missing');
  const decision=evaluateGate(test,active,gate.candidate);decisions.push({...decision,kind:'prospective-holdout',trainingThrough:gate.selectedThrough});
  if(decision.adopted)active=gate.candidate;
  const train=rows.filter(r=>r.round<=gate.through);gate={candidate:challenger(train,active),selectedThrough:gate.through,from:gate.through+1,through:gate.through+FUTURE_HOLDOUT};
 }
 const recent=rows.slice(-52),partial=subset(rows,gate.from,latest);
 const report={from:rows[0].round,through:latest,n:rows.length,randomMean:round3(mean(rows.map(r=>r.random))),randomExpected:RANDOM_EXPECTED,
  scores:MODELS.map(m=>({id:m.id,label:m.label,mean:round3(mean(rows.map(r=>r.matches[m.id]))),recentMean:round3(mean(recent.map(r=>r.matches[m.id])))})),
  progress:{n:partial.length,required:FUTURE_HOLDOUT,incumbentMean:round3(mean(partial.map(r=>r.matches[active]))),candidateMean:round3(mean(partial.map(r=>r.matches[gate.candidate])))}};
 return {schema:1,through:latest,reviewedAt:new Date(now).toISOString(),active,nextGate:gate,decisions,report};
}
