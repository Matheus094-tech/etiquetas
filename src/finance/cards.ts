import {cash, invoice, monthDate, isCardForecast, type Entry} from "./flow";
import {cardName} from "./insights";

export const cardAdjustment = "nexo.card.adjustment.v1";
export const isCardReceipt = (e:Entry) => (e.notes===cardAdjustment || e.notes==="nexo.card.reconcile.v1") || (e.description.startsWith(invoice)&&e.description.endsWith(" · Pagamento registrado")&&e.status==="posted");
export const includedCard = "nexo.card.included.v1";
export type CreditCard = {id:string;kind:"credit_card";name:string;closing_day:number|null;due_day:number|null;credit_limit_cents?:number|null};
export type PurchaseMode = "once"|"installments"|"recurring";
export function validDate(date:string) {
  return /^20\d{2}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
}
function dateAt(month:string,day:number,offset=0) {
  const base=monthDate(month.slice(0,7)+"-01",offset);
  const last=new Date(Date.UTC(Number(base.slice(0,4)),Number(base.slice(5,7)),0)).getUTCDate();
  return base.slice(0,7)+"-"+String(Math.min(day,last)).padStart(2,"0");
}
export function firstInvoice(date:string,closing:number,due:number){
  if(!validDate(date)||![closing,due].every(n=>Number.isInteger(n)&&n>=1&&n<=31)||closing===due)throw Error("Confira a configuração do cartão.");
  // Compra no fechamento pode cair em qualquer ciclo: projetamos no ciclo seguinte.
  const closeOffset=date>=dateAt(date,closing)?1:0;
  return dateAt(date,due,closeOffset+(due<=closing?1:0));
}
export function cardNames(data:Entry[],cards:CreditCard[]){
  return [...new Set([...cards.map(c=>c.name),...data.filter(e=>e.description.startsWith(invoice)&&e.status!=="cancelled").map(e=>cardName(e.description))])].filter(Boolean).sort((a,b)=>a.localeCompare(b,"pt-BR"));
}
export function purchaseRows(input:{card:string;description:string;amount:number;purchaseDate:string;firstDue:string;mode:PurchaseMode;count:number;included:boolean;dueDay?:number},data:Entry[],id:()=>string):Entry[]{
  const {card,description,amount,purchaseDate,firstDue,mode,included}=input;
  const count=mode==="once"?1:input.count;
  const validMode=["once","installments","recurring"].includes(mode);
  if(!validMode||!card.trim()||card.includes(" · ")||card.length>100||!description.trim()||description.length>70||!validDate(purchaseDate)||!validDate(firstDue)||firstDue<purchaseDate||!Number.isSafeInteger(amount)||amount<=0||amount>99999999999||!Number.isInteger(count)||count<1||count>120||(mode==="installments"&&(count<2||amount<count)))throw Error("Confira o cartão, descrição, datas, valor e quantidade.");
  const rows=Array.from({length:count},(_,i):Entry=>{
    const value=mode==="installments"?Math.floor(amount/count)+(i<amount%count?1:0):amount;
    const due_on=i===0?firstDue:input.dueDay?dateAt(firstDue,input.dueDay,i):monthDate(firstDue,i);
    const label=mode==="recurring"?"recorrente":mode==="installments"?String(i+1)+"/"+count:"à vista";
    return {id:id(),description:invoice+card+" · "+description+" · "+label,amount_cents:value,occurred_on:purchaseDate,due_on,kind:"expense",status:"planned",notes:included?includedCard:cash,account_id:null};
  });
  if(included){
    for(const row of rows){
      const same=data.filter(e=>e.status!=="cancelled"&&e.kind==="expense"&&e.description.startsWith(invoice)&&cardName(e.description)===card&&e.due_on===row.due_on);
      const baseline=same.filter(e=>e.notes===cash&&!isPurchaseComponent(e)).reduce((n,e)=>n+Number(e.amount_cents),0);
      const already=same.filter(e=>e.notes===includedCard).reduce((n,e)=>n+Number(e.amount_cents),0);
      if(baseline<already+row.amount_cents)throw Error("Não há valor suficiente na fatura cadastrada de "+row.due_on.split("-").reverse().join("/")+". Confira a data ou registre como valor adicional.");
    }
  }
  return rows;
}
export function isPurchaseComponent(e:Entry){return e.description.startsWith(invoice)&&/ · (à vista|recorrente|\d+\/\d+)$/.test(e.description);}
export function invoiceRows(entry:Entry,data:Entry[]){
  if(!entry.description.startsWith(invoice)||entry.notes!==cash||entry.kind!=="expense")return [entry];
  return data.filter(e=>e.notes===cash&&e.kind==="expense"&&e.status==="planned"&&e.description.startsWith(invoice)&&cardName(e.description)===cardName(entry.description)&&e.due_on===entry.due_on);
}


export function cardLimit(card:CreditCard|undefined, committed:number){
  if(card?.credit_limit_cents==null)return null;
  const limit=Number(card.credit_limit_cents);
  return {limit,committed,available:limit-committed};
}

export const cardReconciliation = "nexo.card.reconcile.v1";
export function reconciliation(data:Entry[],card:string,due:string) {
  const rows=data.filter(e=>e.notes===cash&&e.kind==="expense"&&e.description.startsWith(invoice)&&cardName(e.description)===card&&e.due_on===due);
  const sum=(items:Entry[])=>items.reduce((n,e)=>n+Number(e.amount_cents),0);
  return {
    pending:sum(rows.filter(e=>e.status==="planned")),
    paid:sum(rows.filter(e=>e.status==="posted")),
    forecasts:data.filter(e=>e.notes===cash&&e.status==="planned"&&isCardForecast(e)&&e.due_on.slice(0,7)===due.slice(0,7)),
  };
}
