import { useState } from "react";
import { accountBalance, signedCents, type Account } from "./accounts";
import { format as money, dateBR, cash, type Entry } from "./flow";
import { NexoIcon } from "../app/AppShell";
import { QuickDialog } from "./QuickActions";

type Props={accounts:Account[];data:Entry[];today:string;busy:boolean;onRegister:(from:string,to:string,amount:number,date:string,description:string)=>Promise<boolean>;onCancel:(e:Entry)=>void};
export function Transfers({accounts,data,today,busy,onRegister,onCancel}:Props) {
  const [open,setOpen]=useState(false),[from,setFrom]=useState(""),[to,setTo]=useState(""),[value,setValue]=useState(""),[error,setError]=useState("");
  const source=accounts.find(a=>a.id===from),destination=accounts.find(a=>a.id===to);
  const transfers=data.filter(r=>r.notes===cash&&r.kind==="transfer").sort((a,b)=>(b.paid_on??b.due_on).localeCompare(a.paid_on??a.due_on));
  const name=(id?:string|null)=>accounts.find(a=>a.id===id)?.name??"Conta não exibida";
  let amount=0;
  try {amount=signedCents(value);}catch{/* valor ainda sendo digitado */}
  const preview=source&&destination&&source.id!==destination.id&&amount>0;
  return <section className="nf-transfer-section">
    <button className="nf-transfer-trigger" onClick={()=>{setOpen(v=>!v);setError("");}} aria-expanded={open} disabled={busy||accounts.length<2}><NexoIcon name="arrow"/> Transferir entre contas</button>
    {accounts.length<2&&<p>Cadastre pelo menos duas contas neste livro para registrar transferências.</p>}
    {open&&<QuickDialog title="Registrar transferência" busy={busy} onClose={()=>setOpen(false)}><form className="nf-quick-form" onSubmit={async e=>{
      e.preventDefault();setError("");
      try {
        if(!source||!destination||from===to)throw new RangeError("Escolha duas contas diferentes.");
        const f=new FormData(e.currentTarget), cents=signedCents(value);
        if(cents<=0)throw new RangeError("Informe um valor positivo.");
        if(await onRegister(from,to,cents,String(f.get("date")),String(f.get("description")||""))){setOpen(false);setFrom("");setTo("");setValue("");}else setError("Não foi possível salvar. Confira os dados antes de repetir.");
      } catch(err){setError(err instanceof Error?err.message:"Confira os dados.");}
    }}>
      <label>Conta de origem<select name="from" value={from} onChange={e=>{setFrom(e.target.value);if(e.target.value===to)setTo("");}} required><option value="">Selecione</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label>Conta de destino<select name="to" value={to} onChange={e=>setTo(e.target.value)} required><option value="">Selecione</option>{accounts.filter(a=>a.id!==from).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <label>Valor da transferência (R$)<input inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} placeholder="0,00" required/></label>
      <label>Data da transferência<input name="date" type="date" max={today} defaultValue={today} required/></label>
      <label>Descrição (opcional)<input name="description" maxLength={190} placeholder="Ex.: resgate do cofrinho"/></label>
      {preview&&<div className="nf-transfer-preview"><small>Saldo após o registro</small><div><span>{source.name}</span><b>{money(accountBalance(source,data)-amount)}</b></div><div><span>{destination.name}</span><b>{money(accountBalance(destination,data)+amount)}</b></div><small>O saldo líquido do casal não muda.</small></div>}
      {error&&<p role="alert">{error}</p>}
      <p className="nf-transfer-note">Registre somente transferências já realizadas. Não registre novamente se os saldos já incluem essa movimentação. A Casa MS não envia dinheiro nem inicia Pix.</p>
      <button disabled={busy}>Confirmar transferência</button>
      <button type="button" className="nf-transfer-back" disabled={busy} onClick={()=>setOpen(false)}>Voltar</button>
    </form></QuickDialog>}
    {transfers.length>0&&<details className="nf-transfer-history"><summary>Histórico de transferências ({transfers.filter(r=>r.status==="posted").length})</summary>{transfers.map(r=><article key={r.id}><div><b>{name(r.account_id)} → {name(r.destination_account_id)}</b><small>{dateBR(r.paid_on??r.due_on)} · {r.description}{r.status==="cancelled"?" · Cancelada":r.status==="planned"?" · Prevista":""}</small></div><strong>{money(r.amount_cents)}</strong>{r.status==="posted"&&<button type="button" disabled={busy} onClick={()=>onCancel(r)}>Cancelar registro</button>}</article>)}</details>}
  </section>;
}
