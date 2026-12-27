import {validateTicket, scoreTicket} from './ticket.mjs';

export const blankEntry=()=>({values:Array(6).fill(''),active:0});
export function applyKey(entry,key) {
  const values=[...entry.values], i=entry.active;
  if(key==='다음'||key==='Enter'||key==='Tab'){
    const n=Number(values[i]);
    if(!/^\d{1,2}$/.test(values[i])||n<1||n>45) throw Error('1~45 사이의 번호를 입력하세요.');
    if(values.some((v,j)=>j!==i&&v!==''&&+v===n))throw Error('이미 입력한 번호예요.');
    return {values,active:Math.min(i+1,5)};
  }
  if(key==='지우기'||key==='Backspace')values[i]=values[i].slice(0,-1);
  else if(/^\d$/.test(key)){
    if(values[i].length===2)throw Error('번호를 수정하거나 다음을 누르세요.');
    const next=values[i]+key;
    if(+next>45)throw Error('45 이하의 번호만 입력할 수 있어요.');
    values[i]=next;
  }
  return {values,active:i};
}
export function makePurchase(round, values, now=Date.now(), id=String(now)+'-'+Math.random().toString(36).slice(2)) {
  if(!/^\d+$/.test(String(round))||!Number.isSafeInteger(+round)||+round<1)throw Error('구매한 회차를 확인하세요.');
  return {id,round:+round,numbers:validateTicket(values),createdAt:now};
}
export function summarizePurchases(records, verifiedDraws) {
  const rows=records.map(record=>{
    const draw=verifiedDraws.get(record.round);
    const result=scoreTicket(record.numbers,draw?.verified===true?draw:null);
    const prize=result.rank!=null&&Number.isSafeInteger(draw?.prizes?.[result.rank])&&draw.prizes[result.rank]>=0?draw.prizes[result.rank]:null;
    return {...record,...result,prize};
  });
  return {rows,total:rows.length,winners:rows.filter(r=>r.rank!=null).length,pending:rows.filter(r=>r.status==='pending').length,cost:rows.length*1000,knownPrize:rows.reduce((n,r)=>n+(r.prize??0),0),prizeComplete:rows.every(r=>r.status==='scored'&&(r.rank==null||r.prize!==null))};
}
export function browserPurchaseStorage(storage, key='hanlo-purchase-records-v1') {
  return {
    load(){const raw=storage.getItem(key); if(raw===null)return [];const records=JSON.parse(raw);if(!Array.isArray(records))throw Error('저장된 기록을 읽을 수 없어요.');return records;},
    save(records){storage.setItem(key,JSON.stringify(records));}
  };
}
// Integrate into existing site after checking its data and storage contracts.
// getDraw(round) must return null or a verified normalized draw only. Never fetch/write central data here.
export function mountPurchasePanel(root,{currentRound,getDraw,storage,analysisNumbers=null}) {
  if(!root||typeof getDraw!=='function'||!storage)throw Error('구매 화면 연동 설정이 필요합니다.');
  const doc=root.ownerDocument;
  root.innerHTML='<section class="pp"><h2>구매 기록</h2><label class="pp-round">구매 회차 <input aria-label="구매 회차" type="number" min="1" inputmode="numeric"></label><div class="pp-slots" role="group" aria-label="구매한 번호 6개"></div><p>한 자리와 두 자리 모두 입력 후 다음을 누르세요.</p><div class="pp-keys" role="group" aria-label="숫자 키패드"></div><p class="pp-error" role="status" aria-live="polite"></p><button class="pp-check" type="button">당첨 여부만 확인</button><div class="pp-preview" role="status"></div><button class="pp-save" type="button">이 조합 구매 기록 저장</button><p class="pp-privacy">이 화면은 실제 구매 기록만 저장합니다. 복권을 구매하는 기능은 아닙니다.</p><div class="pp-summary" aria-live="polite"></div><div class="pp-list"></div></section>';
  const find=s=>root.querySelector(s), round=find('.pp-round input'), slots=find('.pp-slots'), keys=find('.pp-keys'), message=find('.pp-error'), summary=find('.pp-summary'), list=find('.pp-list');
  round.value=String(currentRound??'');round.max=String(currentRound??'');
  let entry=blankEntry(), records=[], revision=0, storageOk=false, busy=false;
  const saveButton=find('.pp-save');saveButton.disabled=true;
  const button=(label,action)=>{const el=doc.createElement('button');el.type='button';el.textContent=label;el.addEventListener('click',action);return el;};
  function renderEntry(){find('.pp-preview').textContent='';slots.replaceChildren(...entry.values.map((v,i)=>{const b=button(v||'–',()=>{entry={...entry,active:i};renderEntry();});b.setAttribute('aria-label',(i+1)+'번째 번호 '+(v||'미입력'));b.setAttribute('aria-pressed',String(entry.active===i));return b;}));}
  function press(k){try{entry=applyKey(entry,k);message.textContent='';renderEntry();}catch(e){message.textContent=e.message;}}
  for(const k of ['1','2','3','4','5','6','7','8','9','지우기','0','다음'])keys.append(button(k,()=>press(k)));
  keys.tabIndex=0;keys.addEventListener('keydown',event=>{if(/^\d$/.test(event.key)||['Backspace','Enter'].includes(event.key)){event.preventDefault();press(event.key);}});
  if(analysisNumbers){const copy=button('이번 주 분석 번호 불러오기',()=>{try{entry={values:validateTicket(analysisNumbers).map(String),active:0};renderEntry();message.textContent='실제로 구매했다면 회차와 번호를 확인한 후 저장하세요.';}catch(e){message.textContent=e.message;}});find('.pp-save').before(copy);}
  async function refresh(){
    const seq=++revision, snapshot=[...records], draws=new Map();
    for(const r of new Set(snapshot.map(x=>x.round))){try{const d=await getDraw(r);if(d?.verified===true){scoreTicket([1,2,3,4,5,6],d);draws.set(r,d);}}catch{/* no unverified result */}}
    if(seq!==revision)return;
    const result=summarizePurchases(snapshot,draws);
    summary.textContent='총 '+result.total+'조합 · 당첨 '+result.winners+'조합 · 결과 대기 '+result.pending+'조합 · 구매 금액 '+result.cost.toLocaleString('ko-KR')+'원 · '+(result.prizeComplete?'당첨금 '+result.knownPrize.toLocaleString('ko-KR')+'원':'당첨금 자료 확인 필요');
    list.replaceChildren();
    let lastRound=null;for(const r of result.rows.slice().sort((a,b)=>b.round-a.round||b.createdAt-a.createdAt)){
      if(r.round!==lastRound){lastRound=r.round;const group=result.rows.filter(x=>x.round===r.round),title=doc.createElement('h3');title.textContent='제 '+r.round+'회 · '+group.length+'조합 · 당첨 '+group.filter(x=>x.rank!=null).length+'조합';list.append(title);}
      const card=doc.createElement('article');card.className='pp-card';
      const heading=doc.createElement('h3');heading.textContent=r.round+'회 · '+(r.status==='pending'?'결과 대기':r.rank?r.rank+'등':'낙첨');
      const balls=doc.createElement('div');balls.className='pp-balls';for(const n of r.numbers){const b=doc.createElement('span');b.className=r.matched.includes(n)?'pp-hit':'';b.textContent=String(n);b.setAttribute('aria-label',n+(r.matched.includes(n)?' 일치':''));balls.append(b);}
      const details=doc.createElement('p');details.textContent=r.status==='pending'?'검증된 추첨 결과가 아직 없어요.':r.matchCount+'개 일치'+(r.bonusMatched?' · 보너스 일치':'')+(r.rank?' · 당첨금 '+(r.prize===null?'확인 대기':r.prize.toLocaleString('ko-KR')+'원'):'');
      const remove=button('기록 삭제',async()=>{if(busy||!window.confirm('이 구매 기록을 삭제할까요?'))return;busy=true;try{const next=records.filter(x=>x.id!==r.id);await storage.save(next);records=next;await refresh();}catch(e){message.textContent='기록을 삭제하지 못했어요.';}finally{busy=false;}});card.append(heading,balls,details,remove);list.append(card);
    }
  }
  round.addEventListener('input',()=>{find('.pp-preview').textContent='';});
  const validRound=()=>{const n=Number(round.value);if(!Number.isInteger(n)||n<1||n>Number(currentRound))throw Error('1~'+currentRound+' 사이 구매 회차를 입력하세요.');return n;};
  find('.pp-check').addEventListener('click',async()=>{try{const r=validRound(),numbers=validateTicket(entry.values),draw=await getDraw(r),result=scoreTicket(numbers,draw?.verified===true?draw:null);find('.pp-preview').textContent=result.status==='pending'?'제 '+r+'회 결과 대기':('제 '+r+'회 · '+(result.rank?result.rank+'등':'낙첨')+' · '+result.matchCount+'개 일치'+(result.bonusMatched?' · 보너스 일치':''));message.textContent='';}catch(e){message.textContent=e.message;}});
  saveButton.addEventListener('click',async()=>{if(!storageOk||busy)return;busy=true;saveButton.disabled=true;try{const record=makePurchase(validRound(),entry.values);const next=[...records,record];await storage.save(next);records=next;entry=blankEntry();renderEntry();message.textContent='구매 기록을 저장했어요.';await refresh();}catch(e){message.textContent=e.message||'저장하지 못했어요.';}finally{busy=false;saveButton.disabled=!storageOk;}});
  renderEntry();
  Promise.resolve().then(()=>storage.load()).then(value=>{records=value;storageOk=true;saveButton.disabled=false;return refresh();}).catch(()=>{storageOk=false;find('.pp-save').disabled=true;message.textContent='기존 구매 기록을 읽지 못했어요. 기록 보호를 위해 저장을 중단했습니다.';});
  return {refresh};
}
