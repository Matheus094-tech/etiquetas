import {cash, invoice, flow, isCardForecast, type Entry} from "./flow";

export function dateOffset(date: string, days: number) {
  const d = new Date(date+"T12:00:00Z");
  d.setUTCDate(d.getUTCDate()+days);
  return d.toISOString().slice(0,10);
}
export function summarize(data: Entry[], today: string, book = cash) {
  const planned = data.filter(x=>x.notes===book && x.status==="planned" && x.kind!=="transfer");
  const next = planned.filter(x=>x.kind==="income" && x.due_on>=today)
    .sort((a,b)=>a.due_on.localeCompare(b.due_on));
  const due = planned.filter(x=>x.kind==="expense" && !isCardForecast(x) && x.due_on<=dateOffset(today,7))
    .sort((a,b)=>a.due_on.localeCompare(b.due_on));
  const overdue=due.filter(x=>x.due_on<today);
  const sum=(rows:Entry[])=>rows.reduce((n,r)=>n+Number(r.amount_cents),0);
  const last=planned.map(x=>x.due_on).sort().at(-1);
  return {due, dueTotal:sum(due), overdue, overdueTotal:sum(overdue), nextIncome:next[0]?.due_on,
    nextIncomeTotal:sum(next.filter(x=>x.due_on===next[0]?.due_on)), last};
}
export function cardName(description:string) {
  return description.slice(invoice.length).split(" · ")[0].trim();
}
export function cardGroups(data:Entry[],today:string) {
  const groups = new Map<string,Entry[]>();
  for (const r of data) {
    if (r.notes!==cash || r.kind!=="expense" || r.status==="cancelled" || !r.description.startsWith(invoice)) continue;
    const name=cardName(r.description);
    if (!name) continue;
    groups.set(name,[...(groups.get(name)??[]),r]);
  }
  return [...groups].map(([name,rows])=>{
    const pending=rows.filter(r=>r.status==="planned").sort((a,b)=>a.due_on.localeCompare(b.due_on));
    const next=pending[0]?.due_on;
    const nextAmount=pending.filter(r=>r.due_on===next).reduce((n,r)=>n+Number(r.amount_cents),0);
    return {name, pending, next, nextAmount, overdue:!!next&&next<today, total:pending.reduce((n,r)=>n+Number(r.amount_cents),0)};
  }).sort((a,b)=>(a.next??"9999").localeCompare(b.next??"9999")||a.name.localeCompare(b.name));
}
export function purchaseImpact(data:Entry[],today:string,end:string,date:string,amount:number) {
  if(date<today||date>end||!Number.isSafeInteger(amount)||amount<=0) throw Error("Confira a data e o valor.");
  const before=flow(data,today,end,cash);
  const after=flow([...data,{id:"simulation-only",description:"Simulação de compra",due_on:date,amount_cents:amount,kind:"expense",status:"planned",notes:cash}],today,end,cash);
  return {before,after};
}
