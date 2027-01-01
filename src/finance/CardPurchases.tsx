import {useState} from "react";
import {type CreditCard, type PurchaseMode, cardNames, firstInvoice, includedCard, purchaseRows, validDate, cardAdjustment, invoiceRows, reconciliation, cardReconciliation} from "./cards";
import {cash,cents,dateBR,format,invoice,flow,type Entry} from "./flow";
import {cardName} from "./insights";

export function CardPurchaseForm({data,cards,today,selected,busy,error,onSave,projectionData=data,simulate=false}:{data:Entry[];cards:CreditCard[];today:string;selected:string;busy:boolean;error:string;onSave:(rows:Entry[])=>void;projectionData?:Entry[];simulate?:boolean}){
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
 const horizon=preview.at(-1)?.due_on??today;
 const before=flow(projectionData,today,horizon);const after=flow([...projectionData,...preview],today,horizon);
 return <form className="nf-quick-form nf-card-purchase" onSubmit={e=>{
  e.preventDefault();setMessage("");if(simulate)return;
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
  <div className="nf-card-dates"><label>Data da compra<input required type="date" max={simulate?undefined:today} value={date} onChange={e=>{setDate(e.target.value);setDue(suggest(card,e.target.value));}}/></label><label>Primeira fatura (vencimento)<input required type="date" min={date} value={due} onChange={e=>setDue(e.target.value)}/></label></div>
  <p className="nf-form-note">Confira a primeira fatura no aplicativo do banco, inclusive compras no dia do fechamento.</p>
  {!simulate&&<fieldset className="nf-card-reconcile"><legend>Esta compra já está no total da fatura cadastrada?</legend><label><input type="radio" name="included" checked={!included} onChange={()=>setIncluded(false)}/> Não, somar às faturas</label><label><input type="radio" name="included" checked={included} onChange={()=>setIncluded(true)}/> Sim, apenas detalhar a fatura existente</label></fieldset>}
  {!!preview.length&&<div className="nf-card-preview" aria-live="polite"><div><small>Total {included?"já incluído":"a acrescentar"}</small><strong>{format(total)}</strong></div><div><small>Saldo bancário hoje</small><strong>Sem alteração</strong></div><ul>{preview.slice(0,6).map((r,i)=><li key={i}><span>{dateBR(r.due_on)}</span><b>{format(r.amount_cents)}</b></li>)}</ul>{preview.length>6&&<small>+ {preview.length-6} faturas até {dateBR(preview.at(-1)!.due_on)}</small>}</div>}
  {!!preview.length&&simulate&&<div className="nf-card-preview"><div><small>Menor saldo sem compra</small><strong>{format(before.low)}</strong></div><div><small>Menor saldo com compra</small><strong className={after.low<0?"neg":""}>{format(after.low)}</strong></div><div><small>Saldo final com compra</small><strong>{format(after.balance)}</strong></div><p className="nf-form-note">Até {dateBR(horizon)}, apenas com os lançamentos cadastrados. Nenhum registro será criado.</p></div>}
  {(message||error|| (amount&&description&&due&&validation))&&<p role="alert">{message||error||validation}</p>}
  {!simulate&&<button disabled={busy||!preview.length||!validDate(date)||date>today}>{busy?"Salvando…":"Registrar compra no cartão"}</button>}
 </form>;
}

export function CardSettings({cards,data,busy,onSave,advanced=false}:{cards:CreditCard[];data:Entry[];busy:boolean;advanced?:boolean;onSave:(name:string,closing:number,due:number,existing?:CreditCard,limit?:number|null)=>void}){
 const [name,setName]=useState("");const [closing,setClosing]=useState(1);const [due,setDue]=useState(7);const [open,setOpen]=useState(false);const [limit,setLimit]=useState("");const [message,setMessage]=useState("");
 const names=cardNames(data,cards);
 return <section className="nf-card-settings"><button type="button" className="nf-secondary" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?"Fechar configuração":"Cadastrar / configurar cartão"}</button>
 {open&&<form className="nf-quick-form" onSubmit={e=>{e.preventDefault();if(name.trim()&&closing!==due)try{setMessage("");onSave(name.trim(),closing,due,cards.find(c=>c.name===name.trim()),advanced?(limit.trim()?cents(limit):null):undefined);}catch{setMessage("Informe um limite positivo ou deixe em branco.");}}}>
 <label>Nome do cartão<input value={name} onChange={e=>{const n=e.target.value;setName(n);const c=cards.find(x=>x.name===n);if(c?.closing_day)setClosing(c.closing_day);if(c?.due_day)setDue(c.due_day);setLimit(c?.credit_limit_cents==null?"":(Number(c.credit_limit_cents)/100).toFixed(2).replace(".",","));}} list="nf-card-names" maxLength={100} required placeholder="Escolha um cartão existente ou digite novo"/></label><datalist id="nf-card-names">{names.map(n=><option key={n} value={n}/>)}</datalist>
 <div className="nf-card-dates"><label>Dia do fechamento<input type="number" min={1} max={31} required value={closing} onChange={e=>setClosing(Number(e.target.value))}/></label><label>Dia do vencimento<input type="number" min={1} max={31} required value={due} onChange={e=>setDue(Number(e.target.value))}/></label></div>
 {advanced&&<label>Limite total (R$)<input inputMode="decimal" value={limit} onChange={e=>setLimit(e.target.value)} placeholder="Não informado"/></label>}{message&&<p role="alert">{message}</p>}
 <p className="nf-form-note">Use o mesmo nome das faturas importadas. Não informe número, CVV nem senha do cartão.</p>
 <button disabled={busy||closing===due||!name.trim()||name.includes(" · ")}>Salvar cartão</button>
 </form>}</section>;
}
export function IncludedPurchases({data,selected,busy,onCancel}:{data:Entry[];selected:string;busy:boolean;onCancel:(entry:Entry)=>void}){
 const rows=data.filter(e=>e.notes===includedCard&&e.status!=="cancelled"&&(!selected||cardName(e.description)===selected)).sort((a,b)=>a.due_on.localeCompare(b.due_on));
 if(!rows.length)return null;
 return <details className="nf-card-settings"><summary>Compras já incluídas em faturas ({rows.length})</summary><p className="nf-form-note">Apenas detalhamento. Não somam novamente ao saldo projetado.</p>{rows.map(r=><div key={r.id} className="nf-card-detail"><div><b>{r.description.replace(invoice,"")}</b><small>{dateBR(r.due_on)}</small></div><strong>{format(r.amount_cents)}</strong><button type="button" disabled={busy} onClick={()=>onCancel(r)}>Retirar</button></div>)}</details>;
}

// The bank amount is the outstanding balance, not another purchase or payment.
export function InvoiceForm({data,cards,today,selected,busy,error,onSave,advanced=false,onReconcile}:{data:Entry[];cards:CreditCard[];today:string;selected:string;busy:boolean;error:string;onSave:(rows:Entry[])=>void;advanced?:boolean;onReconcile?:(card:string,due:string,target:number,expected:number,forecasts:Entry[])=>void}){
 const names=cardNames(data,cards);
 const [card,setCard]=useState(selected||names[0]||"");
 const [due,setDue]=useState(()=>nextDue(selected||names[0]||""));
 const [value,setValue]=useState("");
 const [checked,setChecked]=useState<string[]>([]);
 const [confirmed,setConfirmed]=useState(false);
 function nextDue(name:string){return data.filter(e=>e.notes===cash&&e.kind==="expense"&&e.status==="planned"&&e.description.startsWith(invoice)&&cardName(e.description)===name).map(e=>e.due_on).sort()[0]??today;}
 const {pending,paid,forecasts}=reconciliation(data,card,due);
 let target:number|null=null;try{target=/^0+(?:[,.]0{1,2})?$/.test(value.trim())?0:cents(value);}catch{/* incomplete */}
 const delta=target===null?0:target-pending;
 const chosen=forecasts.filter(e=>checked.includes(e.id));
 const removed=chosen.reduce((n,e)=>n+Number(e.amount_cents),0);
 const ready=!!card&&validDate(due)&&target!==null&&(advanced?(delta!==0||chosen.length>0)&&confirmed:delta>0);
 function reset(){setChecked([]);setConfirmed(false);}
 return <form className="nf-quick-form" onSubmit={e=>{
  e.preventDefault();if(!ready||target===null)return;
  if(advanced&&onReconcile)onReconcile(card,due,target,pending,chosen);
  else if(!advanced&&delta>0)onSave([{id:crypto.randomUUID(),description:invoice+card+" · Complemento da fatura",kind:"expense",status:"planned",notes:cash,account_id:null,amount_cents:delta,due_on:due}]);
 }}>
 <label>Cartão<select required value={card} onChange={e=>{setCard(e.target.value);setDue(nextDue(e.target.value));reset();}}><option value="">Selecione</option>{names.map(n=><option key={n}>{n}</option>)}</select></label>
 <label>Vencimento<input required type="date" value={due} onChange={e=>{setDue(e.target.value);reset();}}/></label>
 <label className="nf-big-amount">Valor restante a pagar no banco (R$)<input required inputMode="decimal" value={value} onChange={e=>{setValue(e.target.value);setConfirmed(false);}} placeholder="0,00"/></label>
 <p className="nf-form-note">Informe o valor que ainda falta pagar, descontando pagamentos já feitos. Registrar a fatura não é pagar.</p>
 <div className="nf-card-preview"><div><small>Pendente no Casa MS</small><strong>{format(pending)}</strong></div><div><small>Pagamentos registrados</small><strong>{format(paid)}</strong></div>{target!==null&&<><div><small>{delta<0?"Redução de fatura":"Acréscimo à fatura"}</small><strong>{format(Math.abs(delta))}</strong></div><div><small>Novo restante</small><strong>{format(target)}</strong></div></>}</div>
 {advanced&&forecasts.length>0&&<fieldset className="nf-card-reconcile"><legend>Previsões deste mês já incluídas na fatura</legend><p className="nf-form-note">Marque somente as estimativas inteiramente cobertas por esta fatura. As demais continuam na projeção.</p>{forecasts.map(r=><label key={r.id}><input type="checkbox" checked={checked.includes(r.id)} onChange={e=>{setChecked(old=>e.target.checked?[...old,r.id]:old.filter(id=>id!==r.id));setConfirmed(false);}}/> {r.description.replace("Previsão cartão · ","")} · {format(r.amount_cents)}</label>)}</fieldset>}
 {target!==null&&advanced&&<><div className="nf-card-preview"><div><small>Variação das despesas projetadas</small><strong>{format(delta-removed)}</strong></div><div><small>Saldo bancário hoje</small><strong>Sem alteração</strong></div></div>{delta<0&&<p className="nf-form-note">A redução ajusta os lançamentos pendentes desta fatura, priorizando o total importado. Não registra pagamento ou estorno bancário.</p>}<fieldset className="nf-card-reconcile"><label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Conferi o valor no banco e as previsões selecionadas.</label></fieldset></>}
 {!advanced&&delta<0&&<p className="nf-form-note">A conciliação de valores menores depende da atualização do banco de dados.</p>}
 {error&&<p role="alert">{error}</p>}
 <button disabled={busy||!ready}>{advanced?"Confirmar conciliação":"Salvar fatura"}</button>
 </form>;
}
export function ReconciliationHistory({data,selected}:{data:Entry[];selected:string}){
 const rows=data.filter(e=>e.notes===cardReconciliation&&e.status==="posted"&&(!selected||cardName(e.description)===selected)).sort((a,b)=>(b.paid_on??b.due_on).localeCompare(a.paid_on??a.due_on));
 return rows.length?<details className="nf-card-settings"><summary>Conciliações registradas ({rows.length})</summary>{rows.map(r=><div key={r.id} className="nf-card-detail"><div><b>{r.description.replace(invoice,"")}</b><small>Fatura {dateBR(r.due_on)} · {dateBR(r.paid_on??r.due_on)}</small></div><strong>{format(r.amount_cents)}</strong></div>)}</details>:null;
}

export function RefundForm({data,selected,today,busy,error,onSave}:{data:Entry[];selected:string;today:string;busy:boolean;error:string;onSave:(entry:Entry,amount:number,date:string,reason:string)=>void}){
 const invoices=data.filter(e=>e.notes===cash&&e.kind==="expense"&&e.status==="planned"&&e.description.startsWith(invoice)&&(!selected||cardName(e.description)===selected));
 const options=invoices.filter((e,i)=>invoices.findIndex(r=>r.due_on===e.due_on&&cardName(r.description)===cardName(e.description))===i).sort((a,b)=>a.due_on.localeCompare(b.due_on));
 const [id,setId]=useState(options[0]?.id??"");const [amount,setAmount]=useState("");const [date,setDate]=useState(today);const [reason,setReason]=useState("");
 const entry=options.find(e=>e.id===id);const total=entry?invoiceRows(entry,data).reduce((n,r)=>n+Number(r.amount_cents),0):0;
 let value=0;try{value=cents(amount);}catch{/* incomplete */}
 return <form className="nf-quick-form" onSubmit={e=>{e.preventDefault();if(entry&&value>0&&value<=total&&reason.trim()&&validDate(date)&&date<=today)onSave(entry,value,date,reason.trim());}}>
 <label>Fatura que recebeu o crédito<select required value={id} onChange={e=>setId(e.target.value)}><option value="">Selecione</option>{options.map(e=><option key={e.id} value={e.id}>{cardName(e.description)} · {dateBR(e.due_on)}</option>)}</select></label>
 <label>Valor do estorno (R$)<input required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
 <label>Motivo<input required maxLength={70} value={reason} onChange={e=>setReason(e.target.value)}/></label>
 <label>Data do crédito<input required type="date" max={today} value={date} onChange={e=>setDate(e.target.value)}/></label>
 <div className="nf-card-preview"><div><small>Fatura pendente</small><strong>{format(total)}</strong></div><div><small>Restante após estorno</small><strong>{format(Math.max(0,total-value))}</strong></div></div>
 <p className="nf-form-note">Use somente crédito confirmado no cartão. O estorno reduz a fatura selecionada, não aumenta o saldo bancário. Crédito superior ao saldo da fatura deve ser conciliado conforme as próximas faturas.</p>
 {error&&<p role="alert">{error}</p>}
 <button disabled={busy||!entry||value<=0||value>total||!reason.trim()||!validDate(date)||date>today}>Registrar estorno</button>
 </form>;
}
export function RefundHistory({data,selected}:{data:Entry[];selected:string}){
 const rows=data.filter(e=>e.notes===cardAdjustment&&e.status==="posted"&&(!selected||cardName(e.description)===selected)).sort((a,b)=>(b.paid_on??b.due_on).localeCompare(a.paid_on??a.due_on));
 return rows.length?<details className="nf-card-settings"><summary>Estornos registrados ({rows.length})</summary>{rows.map(r=><div key={r.id} className="nf-card-detail"><div><b>{r.description.replace(invoice,"")}</b><small>Fatura {dateBR(r.due_on)} · crédito {dateBR(r.paid_on??r.due_on)}</small></div><strong className="pos">{format(r.amount_cents)}</strong></div>)}</details>:null;
}
