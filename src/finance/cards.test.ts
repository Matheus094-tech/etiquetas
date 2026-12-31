import {expect,test} from "vitest";
import {firstInvoice,purchaseRows,includedCard,invoiceRows} from "./cards";
import {cash,flow,invoice,type Entry} from "./flow";
const base={card:"Teste",description:"Mercado",amount:10001,purchaseDate:"2027-01-05",firstDue:"2027-02-07",mode:"installments" as const,count:3,included:false};
let i=0;const id=()=>String(++i);
test("parcelamento em centavos preserva total e data da compra, sem baixar saldo atual",()=>{
 const rows=purchaseRows(base,[],id);
 expect(rows.map(r=>r.amount_cents)).toEqual([3334,3334,3333]);
 expect(rows.map(r=>r.due_on)).toEqual(["2027-02-07","2027-03-07","2027-04-07"]);
 expect(rows.every(r=>r.occurred_on===base.purchaseDate&&r.account_id===null&&r.status==="planned")).toBe(true);
 expect(flow(rows,base.purchaseDate,"2027-04-30").current).toBe(0);
 expect(flow(rows,base.purchaseDate,"2027-04-30").balance).toBe(-10001);
});
test("fechamento, virada do ano e dias inexistentes",()=>{
 expect(firstInvoice("2026-12-30",31,7)).toBe("2027-01-07");
 expect(firstInvoice("2026-12-31",31,7)).toBe("2027-02-07");
 expect(firstInvoice("2027-01-11",10,31)).toBe("2027-02-28");
});
test("recorrente é valor mensal e mantém vencimento original após fevereiro",()=>{
 const rows=purchaseRows({...base,mode:"recurring",amount:990,firstDue:"2027-01-31",dueDay:31},[],id);
 expect(rows.map(r=>r.amount_cents)).toEqual([990,990,990]);
 expect(rows.map(r=>r.due_on)).toEqual(["2027-01-31","2027-02-28","2027-03-31"]);
});
test("detalhamento não duplica fatura e não ultrapassa valor disponível",()=>{
 const existing:Entry={id:"existing",description:invoice+"Teste",due_on:"2027-02-07",kind:"expense",status:"planned",notes:cash,amount_cents:12000};
 const r=purchaseRows({...base,mode:"once",included:true},[existing],id);
 expect(r[0].notes).toBe(includedCard);
 expect(flow([existing,...r],base.purchaseDate,"2027-02-28").balance).toBe(-12000);
 expect(()=>purchaseRows({...base,mode:"once",included:true},[existing,...r],id)).toThrow();
 expect(invoiceRows(existing,[existing,...r])).toEqual([existing]);
});
test("baixa agrupa apenas itens pendentes da mesma fatura",()=>{
 const rows=purchaseRows(base,[],id);
 const extra={...rows[0],id:"extra",amount_cents:1500};
 expect(invoiceRows(rows[0],[...rows,extra,{...extra,id:"paid",status:"posted"}])).toEqual([rows[0],extra]);
});
