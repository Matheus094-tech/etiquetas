import {useEffect,useRef,useState,type ReactNode} from "react";
import {cash,cents,format,dateBR,invoice,monthDate,type Entry} from "./flow";
import {accountBalance,type Account} from "./accounts";

export function QuickDialog({title,busy,onClose,children}:{title:string;busy:boolean;onClose:()=>void;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 const closeRef=useRef(onClose);closeRef.current=onClose;
 const busyRef=useRef(busy);busyRef.current=busy;
 useEffect(()=>{
   const d=ref.current;if(!d)return;
   const previous=document.activeElement as HTMLElement|null;
   if(typeof d.showModal==="function")d.showModal();else d.setAttribute("open","");
   const old=document.body.style.overflow;document.body.style.overflow="hidden";
   return()=>{document.body.style.overflow=old;if(typeof d.close==="function"&&d.open)d.close();previous?.focus();};
 },[]);
 return <dialog ref={ref} className="nf-dialog" aria-label={title} onCancel={e=>{e.preventDefault();if(!busyRef.current)closeRef.current();}} onClick={e=>{if(e.target===e.currentTarget&&!busy)onClose();}}>
  <div className="nf-dialog-content"><header><h3>{title}</h3><button type="button" aria-label="Fechar" disabled={busy} onClick={onClose}>×</button></header>{children}</div>
 </dialog>;
}
function AccountSelect({accounts,value,onChange,required,label}:{accounts:Account[];value:string;onChange:(v:string)=>void;required:boolean;label:string}){
 return <label>{label}<select value={value} onChange={e=>onChange(e.target.value)} required={required}><option value="">{required?"Selecione a conta":"Sem conta vinculada"}</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}<option value="unassigned">Outra conta / sem vínculo</option></select></label>;
}
export function EntryForm({initial,today,book,cardOnly,accounts,busy,shared,error,onSave,onCardPurchase}:{initial:{kind:"expense"|"income";status:"planned"|"posted"};today:string;book:string;cardOnly:boolean;accounts:Account[];busy:boolean;shared:boolean;error:string;onSave:(rows:Entry[])=>void;onCardPurchase?:()=>void}){
 const [kind,setKind]=useState(initial.kind),[status,setStatus]=useState(initial.status),[account,setAccount]=useState(accounts.length===1?accounts[0].id:accounts.length?"":"unassigned"),[repeat,setRepeat]=useState(false),[local,setLocal]=useState("");
 return <form className="nf-quick-form" onSubmit={e=>{
  e.preventDefault();setLocal("");const f=new FormData(e.currentTarget);
  try{
   const description=String(f.get("title")).trim(),date=String(f.get("date")),amount=cents(String(f.get("amount"))), count=status==="planned"&&repeat?Number(f.get("count")):1;
   if(!description||!date||!Number.isInteger(count)||count<1||count>120)throw Error("Confira a descrição, data e quantidade.");
   if(status==="posted"&&date>today)throw Error("O lançamento realizado não pode ter data futura.");
   if(status==="posted"&&book===cash&&!account)throw Error("Selecione a conta.");
   onSave(Array.from({length:count},(_,i)=>({id:crypto.randomUUID(),kind,status,notes:book,account_id:book===cash&&account&&account!=="unassigned"?account:null,description:(cardOnly?invoice:"")+description+(count>1?" · "+(i+1)+"/"+count:""),amount_cents:amount,due_on:monthDate(date,i)})));
  }catch(err){setLocal(err instanceof Error?err.message:"Confira os valores.");}
 }}>
  {!cardOnly&&<div className="nf-choice">{(["expense","income"] as const).map(k=><button key={k} type="button" aria-pressed={kind===k} onClick={()=>setKind(k)}>{k==="expense"?"Despesa":"Receita"}</button>)}</div>}
  {!cardOnly&&kind==="expense"&&book===cash&&onCardPurchase&&<button className="nf-secondary" type="button" onClick={onCardPurchase}>Compra no cartão de crédito</button>}
  <label className="nf-big-amount">Valor (R$)<input name="amount" inputMode="decimal" required placeholder="0,00" autoFocus/></label>
  <label>Descrição<input name="title" maxLength={170} required placeholder={kind==="expense"?"Ex.: Energia":"Ex.: Salário"}/></label>
  <div className="nf-choice">{(["posted","planned"] as const).map(v=><button type="button" key={v} aria-pressed={status===v} onClick={()=>setStatus(v)}>{v==="posted"?"Já aconteceu":"Agendar"}</button>)}</div>
  <label>{status==="posted"?"Data da movimentação":"Vencimento"}<input name="date" type="date" defaultValue={today} max={status==="posted"?today:undefined} required/></label>
  {book===cash&&<AccountSelect accounts={accounts} value={account} onChange={setAccount} required={status==="posted"} label="Conta"/>}
  {status==="planned"&&<><label className="nf-repeat"><input type="checkbox" checked={repeat} onChange={e=>setRepeat(e.target.checked)}/> Repetir mensalmente</label>{repeat&&<label>Número de meses<input name="count" type="number" min="2" max="120" defaultValue="2" required/></label>}</>}
  {(local||error)&&<p role="alert">{local||error}</p>}
  <p className="nf-form-note">{status==="posted"?"O registro altera o saldo da conta selecionada. Não envia dinheiro.":"Não altera o saldo de hoje; entra na previsão."}</p>
  <button disabled={busy}>{busy?"Salvando…":status==="posted"?"Registrar "+(kind==="expense"?"despesa":"receita"):shared?"Adicionar à Casa":"Adicionar ao pessoal"}</button>
 </form>;
}
export function SettlementForm({entry,accounts,data,today,busy,error,onSave,partial=false}:{entry:Entry;accounts:Account[];data:Entry[];today:string;busy:boolean;error:string;partial?:boolean;onSave:(account:string|null,date:string,amount:number)=>void}){
 const [account,setAccount]=useState(accounts.some(a=>a.id===entry.account_id)?entry.account_id!:accounts.length===1?accounts[0].id:accounts.length?"":"unassigned");
 const a=accounts.find(a=>a.id===account);const expense=entry.kind==="expense";
 const [amount,setAmount]=useState((Number(entry.amount_cents)/100).toFixed(2).replace(".",","));let value=0;try{value=partial?cents(amount):Number(entry.amount_cents);}catch{/* incomplete */}
 return <form className="nf-quick-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);onSave(entry.notes===cash&&account!=="unassigned"?account||null:null,String(f.get("date")),value);}}>
  <div className="nf-settle-summary"><small>{entry.description} · {dateBR(entry.due_on)}</small><strong className={expense?"neg":"pos"}>{format(entry.amount_cents)}</strong></div>
  {partial&&<><label>Valor pago (R$)<input required inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label><div className="nf-settle-preview"><span>Restante da fatura</span><b>{format(Math.max(0,Number(entry.amount_cents)-value))}</b></div></>}
  {entry.notes===cash&&<AccountSelect accounts={accounts} value={account} onChange={setAccount} required label="Conta utilizada"/>}
  <label>Data de realização<input name="date" type="date" max={today} defaultValue={today} required/></label>
  {entry.notes===cash&&a&&<div className="nf-settle-preview"><span>Saldo da conta após o registro</span><b>{format(accountBalance(a,data)+value*(expense?-1:1))}</b></div>}
  {error&&<p role="alert">{error}</p>}
  <p className="nf-form-note">Confirme somente se o valor informado já {expense?"foi pago":"foi recebido"}. A Casa MS não movimenta dinheiro.</p>
  <button disabled={busy||value<=0||value>Number(entry.amount_cents)||(partial&&!a)}>{busy?"Salvando…":"Confirmar baixa"}</button>
 </form>;
}


