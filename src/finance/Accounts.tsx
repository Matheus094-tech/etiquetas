import {useState} from "react";
import {accountSummary,signedCents,type Account} from "./accounts";
import {cash,dateBR,format as money,type Entry} from "./flow";
import {summarize} from "./insights";
import {Transfers} from "./Transfers";
import {NexoIcon} from "../app/AppShell";

type Props={accounts:Account[];data:Entry[];today:string;busy:boolean;onAdjust:(account:Account,target:number,limit:number|null)=>void;onCreate:(name:string,kind:Account["kind"],balance:number,limit:number|null)=>void;onAgenda:()=>void;onNew:()=>void;onTransfer:(from:string,to:string,amount:number,date:string,description:string)=>void;onCancelTransfer:(entry:Entry)=>void;};
const inputMoney=(n:number)=> (n/100).toFixed(2).replace(".",",");
const limitValue=(v:FormDataEntryValue|null)=>{const value=String(v??"").trim();if(!value)return null;const n=signedCents(value);if(n<0)throw new RangeError("O limite não pode ser negativo.");return n;};
export function AccountsOverview({accounts,data,today,busy,onAdjust,onCreate,onAgenda,onNew,onTransfer,onCancelTransfer}:Props) {
  const s=accountSummary(accounts,data,today), next=summarize(data,today);
  const bankBalance=s.items.filter(a=>a.kind!=="investment").reduce((n,a)=>n+a.balance,0);
  const hasBank=s.items.some(a=>a.kind!=="investment");
  const [editing,edit]=useState<string|null>(null);
  const [error,show]=useState("");
  const actual=data.filter(r=>r.notes===cash&&r.status==="posted").sort((a,b)=>(b.paid_on??b.due_on).localeCompare(a.paid_on??a.due_on)).slice(0,5);
  const due=data.filter(r=>r.notes===cash&&r.status==="planned"&&r.due_on<=today&&r.kind==="expense");
  const dueToday=due.reduce((n,r)=>n+Number(r.amount_cents),0);
  return <>
    <section className="nf-balance-home">
      <div className="nf-balance-top"><div><small>Saldo das contas hoje</small><strong className={bankBalance<0?"nf-balance-negative":""}>{hasBank?money(bankBalance):"—"}</strong><span>Sem reservas, limites de crédito ou entradas previstas.</span></div><NexoIcon name="wallet" size={28}/></div>
      <div className="nf-balance-breakdown">
        <div><small>Dinheiro em conta</small><b>{money(s.cashInAccounts)}</b></div>
        <div><small>Reservas</small><b>{money(s.reserve)}</b></div>
        <div><small>Saldo líquido registrado</small><b>{money(s.total)}</b></div>
      </div>
      {s.unassigned!==0&&<p>Inclui {money(s.unassigned)} sem conta vinculada.</p>}
    </section>
    <Transfers accounts={accounts} data={data} today={today} busy={busy} onRegister={onTransfer} onCancel={onCancelTransfer}/>
    <section className="nf-account-section">
      <div className="nf-subheading"><div><h3>Minhas contas</h3><p>Saldo registrado, sem conexão bancária automática.</p></div></div>
      {s.items.length===0&&<p className="nf-empty">Cadastre uma conta para separar o saldo do dinheiro guardado e dos limites.</p>}
      {s.items.map(a=><article key={a.id} className="nf-account-card">
        <div className="nf-account-header"><span className="nf-account-symbol"><NexoIcon name={a.kind==="investment"?"lock":"wallet"} size={22}/></span><div><b>{a.name}</b><small>{a.balance_checked_on?"Conferido em "+dateBR(a.balance_checked_on):"Ainda não conferido"}</small></div><strong className={a.balance<0?"neg":""}>{money(a.balance)}</strong></div>
        {a.limit!==null&&<div className="nf-credit-meter"><div><span>Cheque especial usado <b>{money(a.used)}</b></span><span>Disponível <b>{money(a.available??0)}</b></span></div><progress max={Math.max(1,a.limit)} value={Math.min(a.used,a.limit)}/><small>Limite contratado: {money(a.limit)} · não é saldo próprio.</small></div>}
        {!!a.pending.length && <div className="nf-today-impact"><span>Após lançamentos previstos até hoje</span><b className={a.after<0?"neg":""}>{money(a.after)}</b>{a.limit!==null&&<small>Limite restante estimado: {money(Math.max(0,a.limit-Math.max(0,-a.after)))}</small>}</div>}
        <button className="nf-account-action" type="button" onClick={()=>{edit(editing===a.id?null:a.id);show("");}}>Conferir saldo</button>
        {editing===a.id&&<form key={a.id} onSubmit={e=>{e.preventDefault();try{const f=new FormData(e.currentTarget);onAdjust(a,signedCents(String(f.get("balance"))),a.kind==="bank"?limitValue(f.get("limit")):null);edit(null);show("");}catch(err){show(err instanceof Error?err.message:"Confira os valores.");}}}>
          <label>Saldo no banco (R$)<input name="balance" inputMode="decimal" defaultValue={inputMoney(a.balance)} required/></label>
          {a.kind==="bank"&&<label>Limite total do cheque especial (R$)<input name="limit" inputMode="decimal" defaultValue={a.limit===null?"":inputMoney(a.limit)} placeholder="Opcional"/></label>}
          <p>Diferenças ajustam o saldo de referência, sem criar despesas fictícias.</p><button disabled={busy}>Salvar conferência</button>
        </form>}
      </article>)}
      <details className="nf-account-add"><summary>Adicionar conta ou reserva</summary>
        <form onSubmit={e=>{e.preventDefault();try{const f=new FormData(e.currentTarget);const name=String(f.get("name")).trim();if(!name)throw new RangeError("Informe o nome da conta.");const kind=String(f.get("kind")) as Account["kind"];onCreate(name,kind,signedCents(String(f.get("balance"))),kind==="bank"?limitValue(f.get("limit")):null);show("");}catch(err){show(err instanceof Error?err.message:"Confira os valores.");}}}>
          <label>Nome da conta<input name="name" required maxLength={100}/></label>
          <label>Tipo<select name="kind"><option value="bank">Conta bancária</option><option value="investment">Reserva ou cofrinho</option><option value="cash">Dinheiro</option></select></label>
          <label>Saldo atual (R$)<input name="balance" inputMode="decimal" required defaultValue="0"/></label>
          <label>Limite total (se bancária)<input name="limit" inputMode="decimal" placeholder="Opcional"/></label>
          <button disabled={busy}>Adicionar conta</button>
        </form></details>
      {error&&<p role="alert">{error}</p>}
    </section>
    <section className="nf-today-quick"><div><small>A pagar até hoje</small><strong className={dueToday?"neg":""}>{money(dueToday)}</strong><span>{due.length} pendência(s)</span></div><div><small>Próxima entrada</small><strong>{next.nextIncome?money(next.nextIncomeTotal):"—"}</strong><span>{next.nextIncome?dateBR(next.nextIncome):"Sem entrada prevista"}</span></div><button onClick={onNew}>Novo lançamento</button><button onClick={onAgenda}>Ver agenda</button></section>
    {due.length>0&&<section className="nf-pending"><div className="nf-subheading"><h3>Pendências até hoje</h3></div>{due.slice(0,5).map(r=><article key={r.id}><div>{r.description}<small>{dateBR(r.due_on)}</small></div><strong className="neg">{money(r.amount_cents)}</strong></article>)}</section>}
    <section className="nf-pending"><div className="nf-subheading"><h3>Últimos movimentos</h3></div>{!actual.length&&<p>Nenhum movimento registrado.</p>}{actual.map(r=><article key={r.id}><div><b>{r.description}</b><small>{dateBR(r.paid_on??r.due_on)} · {accounts.find(a=>a.id===r.account_id)?.name??"Sem conta"}{r.kind==="transfer"?" → "+(accounts.find(a=>a.id===r.destination_account_id)?.name??"Outra conta"):""}</small></div><strong className={r.kind==="expense"?"neg":r.kind==="income"?"pos":""}>{r.kind==="expense"?"−":r.kind==="income"?"+":"↔ "}{money(r.amount_cents)}</strong></article>)}</section>
  </>;
}
