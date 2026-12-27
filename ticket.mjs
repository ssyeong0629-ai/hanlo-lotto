export function validateTicket(values) {
  const numbers = values.map(v => String(v).trim());
  if (numbers.length !== 6 || numbers.some(v => !/^\d{1,2}$/.test(v) || +v < 1 || +v > 45)) throw new Error("1~45 사이 숫자 6개를 입력해 주세요.");
  const result = numbers.map(Number);
  if (new Set(result).size !== 6) throw new Error("같은 번호를 두 번 입력했어요.");
  return result.sort((a,b)=>a-b);
}
export function scoreTicket(ticket, draw) {
  const numbers=validateTicket(ticket);
  if (!draw) return {status:"pending",matchCount:null,rank:null,matched:[],bonusMatched:false};
  const winners=validateTicket(draw.numbers), bonus=Number(draw.bonus);
  if (!Number.isInteger(bonus)||bonus<1||bonus>45||winners.includes(bonus)) throw new Error("당첨 결과의 보너스 번호가 올바르지 않아요.");
  const matched=numbers.filter(n=>winners.includes(n));
  const count=matched.length, bonusMatched=numbers.includes(bonus);
  const rank=count===6?1:count===5?(bonusMatched?2:3):count===4?4:count===3?5:null;
  return {status:"scored",matchCount:count,rank,matched,bonusMatched};
}
