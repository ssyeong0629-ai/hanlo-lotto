import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {parseDraws} from './stats.mjs';
import {reviewModels,modelNumbers} from './model-review.mjs';
import {validateTicket,scoreTicket} from './ticket.mjs';
export const SOURCE='https://www.dhlottery.co.kr/selectMainInfo.do';
const WEEK=604800000, ANCHOR=Date.UTC(2026,11,26);
const dateFor=r=>new Date(ANCHOR+(r-1256)*WEEK).toISOString().slice(0,10).replaceAll('-','');
const dateTime=(r,hour,minute=0)=>ANCHOR+(r-1256)*WEEK+(hour-9)*3600000+minute*60000;
const same=(a,b)=>a.numbers.join(',')===b.numbers.join(',')&&a.bonus===b.bonus;
export function normalize(payload,now){
 const source=payload?.data?.result?.pstLtEpstInfo?.lt645;
 if(!Array.isArray(source)||source.length<1)throw Error('공식 응답에 로또 결과가 없습니다.');
 const seen=new Set();
 return source.map(row=>{
  const round=row.ltEpsd;if(!Number.isSafeInteger(round)||round<1||seen.has(round)||String(row.ltRflYmd)!==dateFor(round)||now<dateTime(round,20))throw Error('공식 회차·추첨 날짜가 올바르지 않습니다.');
  seen.add(round);const values=Array.from({length:6},(_,i)=>row['tm'+(i+1)+'WnNo']);
  if(values.some(n=>!Number.isInteger(n))||!Number.isInteger(row.bnsWnNo))throw Error('공식 번호 형식 오류');
  const numbers=validateTicket(values),bonus=row.bnsWnNo;scoreTicket(numbers,{numbers,bonus});
  const prizes={};for(let rank=1;rank<=5;rank++){const amount=row['rnk'+rank+'WnAmt'];if(Number.isSafeInteger(amount)&&amount>=0)prizes[rank]=amount;}
  return {round,numbers,bonus,prizes};
 }).sort((a,b)=>a.round-b.round);
}
export function updateData(csv,archive,status,payload,now,previousModel=null){
 const original=parseDraws(csv),last=original.at(-1)?.round;if(!last||!Array.isArray(archive))throw Error('기존 자료 형식 오류');
 const rows=normalize(payload,now),newest=rows.at(-1).round,expected=1256+Math.floor((now-dateTime(1256,21,30))/WEEK);
 if(newest<Math.max(last,expected))throw Error('공식 최신 결과가 아직 갱신되지 않았습니다. 기존 자료를 보존합니다.');
 if(!rows.some(r=>r.round===last))throw Error('공식 최근 자료와 기존 마지막 회차가 겹치지 않습니다. 수동 대조가 필요합니다.');
 for(const r of rows){if(r.round<=last&&!same(r,original[r.round-1]))throw Error('기존 당첨 결과와 공식 결과 불일치: '+r.round);}
 const appended=rows.filter(r=>r.round>last);
 for(const [i,r] of appended.entries())if(r.round!==last+i+1)throw Error('누락 회차가 있어 중단합니다.');
 const all=[...original,...appended],round=all.at(-1).round+1;
 const modelReview=reviewModels(all,previousModel,now);
 const nextArchive=archive.slice();
 if(!archive.some(a=>a.round===round&&a.preDraw===true)&&now<dateTime(round,20)){
  const a=modelNumbers(all,modelReview.active);
  nextArchive.push({a,round,through:round-1,created:new Date(now).toISOString(),preDraw:true,version:'hanlo-auto-review-v1',model:modelReview.active,source:'automatic'});
 }
 const prizes={...(status?.prizes||{})},verifiedRounds=[...new Set([...(status?.verifiedRounds||[]),...rows.map(r=>r.round)])].sort((a,b)=>a-b);
 for(const r of rows)prizes[r.round]=r.prizes;
 const finalStatus={source:SOURCE,checkedAt:new Date(now).toISOString(),latestRound:newest,verifiedRounds,prizes};
 const nextCsv=appended.length?csv.trimEnd()+'\n'+appended.map(r=>[r.round,...r.numbers,r.bonus].join(',')).join('\n')+'\n':csv;
 parseDraws(nextCsv);return {csv:nextCsv,archive:nextArchive,status:finalStatus,modelReview,appended:appended.length};
}
async function main(){
 const csv=await readFile('data/draws.csv','utf8'),archive=JSON.parse(await readFile('data/analysis-archive.json','utf8')),status=JSON.parse(await readFile('data/official-refresh.json','utf8')),previousModel=JSON.parse(await readFile('data/model-review.json','utf8'));
 let response,lastError;
 for(let attempt=0;attempt<3;attempt++){try{const res=await fetch(SOURCE,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000),redirect:'error'});if(!res.ok)throw Error('HTTP '+res.status);response=await res.json();break;}catch(error){lastError=error;if(attempt<2)await new Promise(r=>setTimeout(r,5000));}}
 if(!response)throw Error('동행복권 연결 실패: '+lastError?.message);
 const result=updateData(csv,archive,status,response,Date.now(),previousModel);
 await writeFile('data/draws.csv',result.csv);if(JSON.stringify(archive)!==JSON.stringify(result.archive))await writeFile('data/analysis-archive.json',JSON.stringify(result.archive,null,2)+'\n');await writeFile('data/official-refresh.json',JSON.stringify(result.status,null,2)+'\n');
 await writeFile('data/model-review.json',JSON.stringify(result.modelReview,null,2)+'\n');
 console.log('Model review through '+result.modelReview.through+'; active '+result.modelReview.active+'; last validation '+(result.modelReview.decisions.at(-1).adopted?'adopted':'kept incumbent'));
 console.log('Official result checked through round '+result.status.latestRound+'; appended '+result.appended+' draw(s).');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1});
