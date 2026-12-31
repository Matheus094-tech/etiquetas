import {useState} from "react";
import {type CreditCard, type PurchaseMode, cardNames, firstInvoice, includedCard, purchaseRows, validDate} from "./cards";
import {cash,cents,dateBR,format,invoice,type Entry} from "./flow";
import {cardName} from "./insights";

export function CardPurchaseForm({data,cards,today,selected,busy,error,onSave}:{data:Entry[];cards:CreditCard[];today:string;selected:string;busy:boolean;error:string;onSave:(rows:Entry[])=>void}){
 const names=cardNames(data,cards);
 const [card,setCard]=useState(selected||names[0]||"");
 const [date,setDate]=useState(today);
 const [due,setDue]=useState(()=>suggest(selected||names[0]||"",today));
 const [description,setDescription]=useState("");
 const [amount,setAmount]=useState("");
 const [mode,setMode]=useState<PurchaseMode>("once");
 const [count,setCount]=useState(2);
 const [included,setIncluded]=useState(false);
 const [message,setMessage]=useState("");
 function suggest(name:string,purchased:string){
  const c=cards.find(x=>x.name===name);
  if(c?.closing_day&&c.due_day)try{return firstInvoice(purchased,c.closing_day,c.due_day);}catch{/* manual */}
  const found=data.filter(e=>e.notes===cash&&e.status==="planned"&&e.description.startsWith(invoice)&&cardName(e.description)===name&&e.due_on>=purchased).map(e=>e.due_on).sort()[0];
  return found||"";
 }
 const configured=cards.find(c=>c.name===card);
 let preview:Entry[]=[];
 let validation="";
 try {preview=purchaseRows({card,description,amount:cents(amount),purchaseDate:date,firstDue:due,mode,count,included,dueDay:configured?.due_day??undefined},data,()=> "preview");}catch(e){validation=e instanceof Error?e.message:"Dados inválidos.";}
 const total=preview.reduce((n,r)=>n+r.amount_cents,0);
 return <form className="nf-quick-form nf-card-purchase" onSubmit={e=>{
  e.preventDefault();setMessage("");
  try{
   if(date>today)throw Error("Registre somente compras já realizadas.");
   const rows=purchaseRows({card,description,amount:cents(amount),purchaseDate:date,firstDue:due,mode,count,included,dueDay:configured?.due_day??undefined},data,()=>crypto.randomUUID());
   onSave(rows);
  }catch(e){setMessage(e instanceof Error?e.message:"Confira os dados.");}
 }}>
  <label>Cartão<select required value={card} onChange={e=>{setCard(e.target.value);setDue(suggest(e.target.value,date));}}><option value="">Selecione um cartão</option>{names.map(name=><option key={name}>{name}</option>)}</select></label>
  {!names.length&&<p className="nf-form-note">Cadastre um cartão na aba Cartões antes de lançar uma compra.</p>}
  <label>Descrição<input required maxLength={70} value={description} onChange={e=>setDescription(e.target.value)} placeholder="Ex.: Combustível"/></label>
  <div className="nf-card-modes" aria-label="Tipo de compra">{([["once","À vista"],["installments","Parcelado"],["recurring","Recorrente"]] as const).map(([k,label])=><button type="button" key={k} aria-pressed={mode===k} onClick={()=>{setMode(k);setCount(k==="recurring"?12:2);}}>{label}</button>)}</div>
  <label className="nf-big-amount">{mode==="recurring"?"Valor mensal (R$)":"Valor total da compra (R$)"}<input required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0,00"/></label>
  {mode!=="once"&&<label>{mode==="installments"?"Quantidade de parcelas":"Quantos meses projetar"}<input type="number" min={mode==="installments"?2:1} max={120} required value={count} onChange={e=>setCount(Number(e.target.value))}/></label>}
  <div className="nf-card-dates"><label>Data da compra<input required type="date" max={today} value={date} onChange={e=>{setDate(e.target.value);setDue(suggest(card,e.target.value));}}/></label><label>Primeira fatura (vencimento)<input required type="date" min={date} value={due} onChange={e=>setDue(e.target.value)}/></label></div>
  <p className="nf-form-note">Confira a primeira fatura no aplicativo do banco, inclusive compras no dia do fechamento.</p>
  <fieldset className="nf-card-reconcile"><legend>Esta compra já está no total da fatura cadastrada?</legend><label><input type="radio" name="included" checked={!included} onChange={()=>setIncluded(false)}/> Não, somar às faturas</label><label><input type="radio" name="included" checked={included} onChange={()=>setIncluded(true)}/> Sim, apenas detalhar a fatura existente</label></fieldset>
  {!!preview.length&&<div className="nf-card-preview" aria-live="polite"><div><small>Total {included?"já incluído":"a acrescentar"}</small><strong>{format(total)}</strong></div><div><small>Saldo bancário hoje</small><strong>Sem alteração</strong></div><ul>{preview.slice(0,6).map((r,i)=><li key={i}><span>{dateBR(r.due_on)}</span><b>{format(r.amount_cents)}</b></li>)}</ul>{preview.length>6&&<small>+ {preview.length-6} faturas até {dateBR(preview.at(-1)!.due_on)}</small>}</div>}
  {(message||error|| (amount&&description&&due&&validation))&&<p role="alert">{message||error||validation}</p>}
  <button disabled={busy||!preview.length||!validDate(date)||date>today}>{busy?"Salvando…":"Registrar compra no cartão"}</button>
 </form>;
}

export function CardSettings({cards,data,busy,onSave}:{cards:CreditCard[];data:Entry[];busy:boolean;onSave:(name:string,closing:number,due:number,existing?:CreditCard)=>void}){
 const [name,setName]=useState("");const [closing,setClosing]=useState(1);const [due,setDue]=useState(7);const [open,setOpen]=useState(false);
 const names=cardNames(data,cards);
 return <section className="nf-card-settings"><button type="button" className="nf-secondary" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?"Fechar configuração":"Cadastrar / configurar cartão"}</button>
 {open&&<form className="nf-quick-form" onSubmit={e=>{e.preventDefault();if(name.trim()&&closing!==due)onSave(name.trim(),closing,due,cards.find(c=>c.name===name.trim()));}}>
 <label>Nome do cartão<input value={name} onChange={e=>{const n=e.target.value;setName(n);const c=cards.find(x=>x.name===n);if(c?.closing_day)setClosing(c.closing_day);if(c?.due_day)setDue(c.due_day);}} list="nf-card-names" maxLength={100} required placeholder="Escolha um cartão existente ou digite novo"/></label><datalist id="nf-card-names">{names.map(n=><option key={n} value={n}/>)}</datalist>
 <div className="nf-card-dates"><label>Dia do fechamento<input type="number" min={1} max={31} required value={closing} onChange={e=>setClosing(Number(e.target.value))}/></label><label>Dia do vencimento<input type="number" min={1} max={31} required value={due} onChange={e=>setDue(Number(e.target.value))}/></label></div>
 <p className="nf-form-note">Use o mesmo nome das faturas importadas. Não informe número, CVV nem senha do cartão.</p>
 <button disabled={busy||closing===due||!name.trim()||name.includes(" · ")}>Salvar cartão</button>
 </form>}</section>;
}
export function IncludedPurchases({data,selected,busy,onCancel}:{data:Entry[];selected:string;busy:boolean;onCancel:(entry:Entry)=>void}){
 const rows=data.filter(e=>e.notes===includedCard&&e.status!=="cancelled"&&(!selected||cardName(e.description)===selected)).sort((a,b)=>a.due_on.localeCompare(b.due_on));
 if(!rows.length)return null;
 return <details className="nf-card-settings"><summary>Compras já incluídas em faturas ({rows.length})</summary><p className="nf-form-note">Apenas detalhamento. Não somam novamente ao saldo projetado.</p>{rows.map(r=><div key={r.id} className="nf-card-detail"><div><b>{r.description.replace(invoice,"")}</b><small>{dateBR(r.due_on)}</small></div><strong>{format(r.amount_cents)}</strong><button type="button" disabled={busy} onClick={()=>onCancel(r)}>Retirar</button></div>)}</details>;
}

// The amount entered here is the complete invoice, not another purchase.
export function InvoiceForm({data,cards,today,selected,busy,error,onSave}:{data:Entry[];cards:CreditCard[];today:string;selected:string;busy:boolean;error:string;onSave:(rows:Entry[])=>void}){
 const names=cardNames(data,cards);
 const [card,setCard]=useState(selected||names[0]||"");
 const [due,setDue]=useState(today);
 const [value,setValue]=useState("");
 const [local,setLocal]=useState("");
 const existing=data.filter(e=>e.notes===cash&&e.status!=="cancelled"&&e.kind==="expense"&&e.description.startsWith(invoice)&&cardName(e.description)===card&&e.due_on===due);
 const total=existing.reduce((n,r)=>n+Number(r.amount_cents),0);
 let difference=0;try{difference=cents(value)-total;}catch{/* incomplete input */}
 return <form className="nf-quick-form" onSubmit={e=>{
  e.preventDefault();setLocal("");
  if(!card||!validDate(due)||difference<=0){setLocal("Confira o cartão e o valor integral da fatura.");return;}
  if(existing.some(r=>r.status==="posted")){setLocal("Já existe um pagamento nesta fatura. Confira o histórico.");return;}
  onSave([{id:crypto.randomUUID(),description:invoice+card+" · Complemento da fatura",kind:"expense",status:"planned",notes:cash,account_id:null,amount_cents:difference,due_on:due}]);
 }}>
 <label>Cartão<select required value={card} onChange={e=>setCard(e.target.value)}><option value="">Selecione</option>{names.map(n=><option key={n}>{n}</option>)}</select></label>
 {!names.length&&<p>Cadastre um cartão na aba Cartões.</p>}
 <label>Vencimento<input required type="date" value={due} onChange={e=>setDue(e.target.value)}/></label>
 <label className="nf-big-amount">Valor total da fatura (R$)<input required inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} placeholder="0,00"/></label>
 <div className="nf-card-preview"><div><small>Já registrado</small><strong>{format(total)}</strong></div><div><small>Complemento a registrar</small><strong>{format(Math.max(0,difference))}</strong></div></div>
 {value&&difference<=0&&<p className="nf-form-note">Se o total já está registrado, não adicione outra fatura. Para corrigir um valor menor, revise os lançamentos existentes.</p>}
 {(local||error)&&<p role="alert">{local||error}</p>}
 <button disabled={busy||!card||difference<=0||existing.some(r=>r.status==="posted")}>Salvar fatura</button>
 </form>;
}
