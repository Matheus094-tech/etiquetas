import { cash, type Entry } from "./flow";

export type Account = {
  id: string;
  name: string;
  kind: "bank" | "cash" | "investment";
  initial_balance_cents: number;
  overdraft_limit_cents: number | null;
  balance_checked_on: string | null;
};
export const signed = (r: Entry) => (r.kind === "income" ? 1 : -1) * Number(r.amount_cents);
export function accountBalance(account: Account, rows: Entry[]) {
  return Number(account.initial_balance_cents) + rows.filter(r => r.status === "posted" && r.notes === cash && r.account_id === account.id).reduce((n,r) => n + signed(r),0);
}
export function accountSummary(accounts: Account[], rows: Entry[], today: string) {
  const items = accounts.map(account => {
    const balance = accountBalance(account, rows);
    const limit = account.overdraft_limit_cents == null ? null : Number(account.overdraft_limit_cents);
    const used = Math.max(0, -balance);
    const available = limit === null ? null : Math.max(0, limit - used);
    const pending = rows.filter(r => r.notes === cash && r.status === "planned" && r.account_id === account.id && r.due_on <= today);
    const after = balance + pending.reduce((n,r) => n + signed(r),0);
    return {...account, balance, limit, used, available, pending, after};
  });
  const unassigned = rows.filter(r => r.notes === cash && r.status === "posted" && !items.some(a=>a.id===r.account_id)).reduce((n,r)=>n+signed(r),0);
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
