import { expect, test } from "vitest";
import { accountSummary, cashWindow, signedCents, withOpeningBalances, transferEntry, type Account } from "./accounts";
import { cash, flow, byMonth, type Entry } from "./flow";
const bank:Account={id:"bank",name:"Conta",kind:"bank",initial_balance_cents:0,overdraft_limit_cents:500000,balance_checked_on:"2027-01-01"};
const reserve:Account={id:"reserve",name:"Reserva",kind:"investment",initial_balance_cents:200000,overdraft_limit_cents:null,balance_checked_on:"2027-01-01"};
const entry=(id:string,account_id:string|null,amount_cents:number,status:Entry["status"],kind:Entry["kind"]="expense"):Entry=>({id,account_id,amount_cents,status,kind,notes:cash,due_on:"2027-01-01",description:id});
test("saldo real, reserva e cheque especial ficam separados da projeção",()=>{
 const rows=[entry("payment","bank",100000,"posted"),entry("future","bank",150000,"planned"),entry("loan","bank",300000,"planned","income")];
 const s=accountSummary([bank,reserve],rows,"2027-01-01");
 expect(s.total).toBe(100000);
 expect(s.cashInAccounts).toBe(0);
 expect(s.reserve).toBe(200000);
 expect(s.creditUsed).toBe(100000);
 expect(s.items[0].available).toBe(400000);
 expect(s.items[0].after).toBe(50000);
 expect(flow(withOpeningBalances([bank,reserve],rows,"2027-01-01"),"2027-01-01","2027-01-01").current).toBe(s.total);
});
test("saldo sem conta vinculada não vira dinheiro em conta",()=>{
 const s=accountSummary([bank],[entry("unassigned",null,3000,"posted","income")],"2027-01-01");
 expect(s.unassigned).toBe(3000);expect(s.total).toBe(3000);expect(s.cashInAccounts).toBe(0);
 expect(signedCents("-150,25")).toBe(-15025);
 expect(()=>signedCents("1.000,00")).toThrow();
});

test("transferência movimenta origem e destino e não altera renda, despesa ou projeção consolidada",()=>{
 const day="2027-01-01", accounts=[bank,reserve];
 const initial=[entry("payment","bank",100000,"posted")];
 const move=transferEntry(accounts,"reserve","bank",75000,day,day,"Resgate","t");
 const before=accountSummary(accounts,initial,day);
 const after=accountSummary(accounts,[...initial,move],day);
 expect(after.items[0].balance).toBe(-25000);
 expect(after.items[0].available).toBe(475000);
 expect(after.reserve).toBe(125000);
 expect(after.total).toBe(before.total);
 const p=flow(withOpeningBalances(accounts,[...initial,move,{...move,id:"planned",status:"planned"}],day),day,day);
 expect(p.current).toBe(before.total);expect(p.rows).toHaveLength(0);
 expect(byMonth(p,day,day)[0]).toMatchObject({income:0,expense:0});
 expect(accountSummary(accounts,[...initial,{...move,status:"cancelled"}],day)).toEqual(before);
});
test("rejeita transferência para si mesma, fora do livro, sem valor ou futura",()=>{
 const day="2027-01-01", accounts=[bank,reserve];
 for(const [from,to,amount,date] of [
   ["bank","bank",100,day],["bank","other",100,day],["bank","reserve",0,day],["bank","reserve",100,"2027-01-02"],
 ] as const)expect(()=>transferEntry(accounts,from,to,amount,date,day,"","t")).toThrow();
});

test("janela de caixa considera cofrinhos, entradas, atrasos e não soma limite ou benefícios",()=>{
 const rows=[{...entry("overdue","bank",10000,"planned"),due_on:"2026-12-30"},entry("bill","bank",80000,"planned"),entry("salary","bank",30000,"planned","income"),{...entry("later","bank",100000,"planned"),due_on:"2027-01-16"},{...entry("food",null,1000000,"planned","income"),notes:"nexo.food.v1"}];
 const p=cashWindow([bank,reserve],rows,"2027-01-01");
 expect(p.through).toBe("2027-01-15");expect(p.expenseTotal).toBe(90000);expect(p.incomeTotal).toBe(30000);expect(p.projected).toBe(140000);expect(p.minimum).toBe(110000);
});
