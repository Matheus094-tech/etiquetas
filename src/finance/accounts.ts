import { cash, flow, isCardForecast, type Entry } from "./flow";

export type Account = {
  id: string;
  name: string;
  kind: "bank" | "cash" | "investment";
  initial_balance_cents: number;
  overdraft_limit_cents: number | null;
  balance_checked_on: string | null;
};
export const signed = (r: Entry) => (r.kind === "transfer" ? 0 : r.kind === "income" ? 1 : -1) * Number(r.amount_cents);
export function accountEffect(r:Entry,id:string) {
  if(r.kind==="transfer")return (Number(r.destination_account_id===id)-Number(r.account_id===id))*Number(r.amount_cents);
  return r.account_id===id?signed(r):0;
}
export function transferEntry(accounts:Account[],from:string,to:string,amount:number,date:string,today:string,description:string,id:string):Entry {
  if(!from||!to||from===to||!accounts.some(a=>a.id===from)||!accounts.some(a=>a.id===to))throw new RangeError("Escolha duas contas diferentes deste livro.");
  if(!Number.isSafeInteger(amount)||amount<=0||amount>99999999999)throw new RangeError("Informe um valor positivo válido.");
  if(!/^20\d{2}-\d{2}-\d{2}$/.test(date)||date>today||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw new RangeError("Informe a data em que a transferência foi realizada, até hoje.");
  return {id,account_id:from,destination_account_id:to,amount_cents:amount,description:description.trim().slice(0,190)||"Transferência entre contas",kind:"transfer",status:"posted",due_on:date,paid_on:date,notes:cash};
}
export function accountBalance(account: Account, rows: Entry[]) {
  return Number(account.initial_balance_cents) + rows.filter(r => r.status === "posted" && r.notes === cash).reduce((n,r) => n + accountEffect(r,account.id),0);
}
export function accountSummary(accounts: Account[], rows: Entry[], today: string) {
  const items = accounts.map(account => {
    const balance = accountBalance(account, rows);
    const limit = account.overdraft_limit_cents == null ? null : Number(account.overdraft_limit_cents);
    const used = Math.max(0, -balance);
    const available = limit === null ? null : Math.max(0, limit - used);
    const pending = rows.filter(r => r.notes === cash && r.status === "planned" && !isCardForecast(r) && (r.account_id === account.id || r.kind==="transfer"&&r.destination_account_id===account.id) && r.due_on <= today);
    const after = balance + pending.reduce((n,r) => n + accountEffect(r,account.id),0);
    return {...account, balance, limit, used, available, pending, after};
  });
  const unassigned = rows.filter(r => r.notes === cash && r.status === "posted").reduce((n,r)=>n+signed(r)-items.reduce((sum,a)=>sum+accountEffect(r,a.id),0),0);
  const total = items.reduce((n,a)=>n+a.balance,unassigned);
  const cashInAccounts = items.filter(a=>a.kind!=="investment").reduce((n,a)=>n+Math.max(0,a.balance),0);
  const reserve = items.filter(a=>a.kind==="investment").reduce((n,a)=>n+a.balance,0);
  return {items,unassigned,total,cashInAccounts,reserve,creditUsed:items.reduce((n,a)=>n+a.used,0),creditAvailable:items.reduce((n,a)=>n+(a.available??0),0)};
}
export function signedCents(input: string) {
  if(!/^-?\d{1,9}([,.]\d{1,2})?$/.test(input.trim())) throw new RangeError("Informe um saldo válido, sem separador de milhar.");
  const n=Math.round(Number(input.trim().replace(",","."))*100);
  if(!Number.isSafeInteger(n))throw new RangeError("Valor inválido.");
  return n;
}
export function withOpeningBalances(accounts: Account[], rows: Entry[], today: string): Entry[] {
  return [...rows,...accounts.filter(a=>Number(a.initial_balance_cents)!==0).map(a=>({
    id:"opening-"+a.id,account_id:a.id,description:"Saldo inicial · "+a.name,due_on:today,
    amount_cents:Math.abs(Number(a.initial_balance_cents)),kind:Number(a.initial_balance_cents)>0?"income" as const:"expense" as const,notes:cash,status:"posted" as const,
  }))];
}

// Forecast includes the confirmed account references, never the overdraft limit or VA/VR.
export function cashWindow(accounts:Account[],rows:Entry[],today:string,days=14) {
 const end=new Date(today+"T12:00:00Z");end.setUTCDate(end.getUTCDate()+days);
 const through=end.toISOString().slice(0,10);
 const p=flow(withOpeningBalances(accounts,rows.filter(r=>!isCardForecast(r)),today),today,through);
 const expenses=p.rows.filter(r=>r.kind==="expense");
 const incomes=p.rows.filter(r=>r.kind==="income");
 return {through,expenses,incomes,expenseTotal:expenses.reduce((n,r)=>n+Number(r.amount_cents),0),incomeTotal:incomes.reduce((n,r)=>n+Number(r.amount_cents),0),projected:p.balance,minimum:p.low,minimumDay:p.day};
}
