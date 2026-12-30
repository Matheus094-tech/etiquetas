import { test, expect } from "vitest";
import { cash, food, type Entry } from "./flow";
import { summarize, cardGroups, purchaseImpact } from "./insights";
const row=(id:string, due_on:string, amount_cents:number, kind:Entry["kind"]="expense",description="Conta"):Entry=>({id,due_on,amount_cents,kind,description,status:"planned",notes:cash});
const today="2027-01-01";
test("vencimentos e entradas do mesmo dia se somam sem misturar benefícios",()=>{
 const data=[row("a","2026-12-30",100),row("b","2027-01-08",200),row("c","2027-01-09",900),row("d","2027-01-05",1000,"income"),row("e","2027-01-05",2000,"income"),{...row("f","2027-01-01",9000),notes:food}];
 const p=summarize(data,today);expect(p.dueTotal).toBe(300);expect(p.overdueTotal).toBe(100);expect(p.nextIncomeTotal).toBe(3000);
});
test("agrupa faturas e não soma pagamentos ou cancelamentos",()=>{
 const rows=[row("a","2027-01-05",100,"expense","Fatura · Teste"),row("b","2027-02-05",200,"expense","Fatura · Teste"),{...row("c","2027-01-01",999,"expense","Fatura · Teste"),status:"posted" as const}];
 const c=cardGroups(rows,today)[0];expect(c.total).toBe(300);expect(c.nextAmount).toBe(100);
});
test("simulação não modifica agenda e considera saldo",()=>{
 const data=[{...row("a",today,1000,"income"),status:"posted" as const}];
 const p=purchaseImpact(data,today,"2027-01-31","2027-01-03",1200);
 expect(p.before.balance).toBe(1000);expect(p.after.balance).toBe(-200);expect(data).toHaveLength(1);
});
