import { expect, test } from "vitest";
import { accountSummary, signedCents, withOpeningBalances, type Account } from "./accounts";
import { cash, flow, type Entry } from "./flow";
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
