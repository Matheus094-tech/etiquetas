import {useState} from "react";
import {accountSummary,cashWindow,signedCents,type Account} from "./accounts";
import {cash,dateBR,format as money,type Entry} from "./flow";
import {Transfers} from "./Transfers";
import {NexoIcon} from "../app/AppShell";

type Props={accounts:Account[];data:Entry[];today:string;busy:boolean;onAdjust:(account:Account,target:number,limit:number|null)=>void;onCreate:(name:string,kind:Account["kind"],balance:number,limit:number|null)=>void;onAgenda:()=>void;onPost:(entry:Entry,account:string|null,date:string)=>void;onNew:()=>void;onTransfer:(from:string,to:string,amount:number,date:string,description:string)=>void;onCancelTransfer:(entry:Entry)=>void;};
const inputMoney=(n:number)=> (n/100).toFixed(2).replace(".",",");
const limitValue=(v:FormDataEntryValue|null)=>{const value=String(v??"").trim();if(!value)return null;const n=signedCents(value);if(n<0)throw new RangeError("O limite não pode ser negativo.");return n;};
export function AccountsOverview({accounts,data,today,busy,onAdjust,onCreate,onAgenda,onPost,onNew,onTransfer,onCancelTransfer}:Props) {
  const s=accountSummary(accounts,data,today), window=cashWindow(accounts,data,today);
  const bankBalance=s.items.filter(a=>a.kind!=="investment").reduce((n,a)=>n+a.balance,0);
  const [editing,edit]=useState<string|null>(null);
  const [error,show]=useState("");
  const [paying,setPaying]=useState<string|null>(null);
  const [expanded,setExpanded]=useState(false);
  const actual=data.filter(r=>r.notes===cash&&r.status==="posted").sort((a,b)=>(b.paid_on??b.due_on).localeCompare(a.paid_on??a.due_on)).slice(0,5);

  return <>
    <section className="nf-balance-home">
      <div className="nf-balance-top"><div><small>Saldo líquido registrado</small><strong className={s.total<0?"nf-balance-negative":""}>{money(s.total)}</strong><span>Contas e reservas, descontando o saldo negativo. Sem crédito disponível ou receitas futuras.</span></div><NexoIcon name="wallet" size={28}/></div>
      <div className="nf-balance-breakdown">
        <div><small>Em conta</small><b>{money(bankBalance)}</b></div>
        <div><small>Nos cofrinhos</small><b>{money(s.reserve)}</b></div>
        <div><small>Cheque especial disponível</small><b>{money(s.creditAvailable)}</b></div>
      </div>
      {s.unassigned!==0&&<p>Atenção: {money(s.unassigned)} em movimentos sem conta vinculada.</p>}
    </section>
    <div className="nf-home-actions"><button onClick={onNew} disabled={busy}><NexoIcon name="plus"/> Novo lançamento</button><Transfers accounts={accounts} data={data} today={today} busy={busy} onRegister={onTransfer} onCancel={onCancelTransfer}/></div>
    <section className="nf-window">
      <div className="nf-subheading"><div><h3>Próximos 14 dias</h3><p>Até {dateBR(window.through)} · inclui atrasos</p></div><button onClick={()=>onAgenda()}>Agenda completa</button></div>
      <div className="nf-window-totals">
        <div><small>A pagar</small><strong className="neg">{money(window.expenseTotal)}</strong></div>
        <div><small>A receber</small><strong className="pos">{money(window.incomeTotal)}</strong></div>
        <div><small>Saldo projetado</small><strong className={window.projected<0?"neg":"pos"}>{money(window.projected)}</strong></div>
      </div>
      {window.minimum<0&&<p className="nf-alert">Possível falta de caixa em {dateBR(window.minimumDay)}: {money(-window.minimum)}. Limite de crédito não é dinheiro próprio.</p>}
      <div className="nf-window-list">
        {[...window.expenses,...window.incomes].sort((a,b)=>a.due_on.localeCompare(b.due_on)||a.balance-b.balance).slice(0,expanded?undefined:6).map(r=><article key={r.id}>
          <span className={"nf-entry-icon "+(r.kind==="expense"?"nf-entry-out":"nf-entry-in")}><NexoIcon name="arrow" size={18}/></span>
          <div className="nf-entry-title"><b>{r.description}</b><small>{dateBR(r.due_on)}{r.due_on<today?" · Atrasado":r.due_on===today?" · Hoje":""}</small></div>
          <strong className={r.kind==="expense"?"neg":"pos"}>{r.kind==="expense"?"−":"+"}{money(r.amount_cents)}</strong>
          <button disabled={busy} onClick={()=>setPaying(paying===r.id?null:r.id)} aria-label={(r.kind==="expense"?"Registrar pagamento de ":"Registrar recebimento de ")+r.description}>{r.kind==="expense"?"Paguei":"Recebi"}</button>
          {paying===r.id&&<form className="nf-quick-pay" onSubmit={ev=>{ev.preventDefault();const f=new FormData(ev.currentTarget);onPost(r,f.get("account")==="unassigned"?null:String(f.get("account")),String(f.get("date")));}}>
            <label>Data de realização<input type="date" name="date" defaultValue={today} max={today} required/></label>
            <label>Conta utilizada<select name="account" required defaultValue={r.account_id??(accounts.length===0?"unassigned":"")}><option value="" disabled>Selecione a conta</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}<option value="unassigned">Outra conta / sem vínculo</option></select></label>
            <p>Confirme somente se o dinheiro já saiu ou entrou.</p><button disabled={busy}>Confirmar baixa</button><button type="button" onClick={()=>setPaying(null)}>Voltar</button>
          </form>}
        </article>)}
        {window.expenses.length+window.incomes.length===0&&<p>Nenhum lançamento previsto neste período.</p>}
      </div>
      <button className="nf-window-link" onClick={()=>window.expenses.length+window.incomes.length>6?setExpanded(!expanded):onAgenda()}>{window.expenses.length+window.incomes.length>6?(expanded?"Mostrar menos":"Exibir todos os "+(window.expenses.length+window.incomes.length)+" lançamentos do período"):"Ver agenda completa"}</button>
    </section>
    <section className="nf-account-section">
      <div className="nf-subheading"><div><h3>Contas e cofrinhos</h3><p>Saldo registrado, sem conexão bancária automática.</p></div></div>
      {s.items.length===0&&<p className="nf-empty">Cadastre uma conta para separar o saldo do dinheiro guardado e dos limites.</p>}
      {s.items.map(a=><article key={a.id} className="nf-account-card">
        <div className="nf-account-header"><span className="nf-account-symbol"><NexoIcon name={a.kind==="investment"?"lock":"wallet"} size={22}/></span><div><b>{a.name}</b><small>{a.balance_checked_on?"Conferido em "+dateBR(a.balance_checked_on):"Ainda não conferido"}</small></div><strong className={a.balance<0?"neg":""}>{money(a.balance)}</strong></div>
        {a.limit!==null&&<div className="nf-credit-meter"><div><span>Cheque especial usado <b>{money(a.used)}</b></span><span>Disponível <b>{money(a.available??0)}</b></span></div><progress max={Math.max(1,a.limit)} value={Math.min(a.used,a.limit)}/><small>Limite contratado: {money(a.limit)} · não é saldo próprio.</small></div>}
        {!!a.pending.length && <div className="nf-today-impact"><span>Após lançamentos previstos até hoje</span><b className={a.after<0?"neg":""}>{money(a.after)}</b>{a.limit!==null&&<small>Limite restante estimado: {money(Math.max(0,a.limit-Math.max(0,-a.after)))}</small>}</div>}
        <button className="nf-account-action" type="button" onClick={()=>{edit(editing===a.id?null:a.id);show("");}}>Conferir saldo</button>
        {editing===a.id&&<form key={a.id} onSubmit={e=>{e.preventDefault();try{const f=new FormData(e.currentTarget);onAdjust(a,signedCents(String(f.get("balance"))),a.kind==="bank"?limitValue(f.get("limit")):null);edit(null);show("");}catch(err){show(err instanceof Error?err.message:"Confira os valores.");}}}>
          <label>Saldo atual (R$)<input name="balance" inputMode="decimal" defaultValue={inputMoney(a.balance)} required/></label>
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
    <section className="nf-pending"><div className="nf-subheading"><h3>Últimos movimentos</h3></div>{!actual.length&&<p>Nenhum movimento registrado.</p>}{actual.map(r=><article key={r.id}><div><b>{r.description}</b><small>{dateBR(r.paid_on??r.due_on)} · {accounts.find(a=>a.id===r.account_id)?.name??"Sem conta"}{r.kind==="transfer"?" → "+(accounts.find(a=>a.id===r.destination_account_id)?.name??"Outra conta"):""}</small></div><strong className={r.kind==="expense"?"neg":r.kind==="income"?"pos":""}>{r.kind==="expense"?"−":r.kind==="income"?"+":"↔ "}{money(r.amount_cents)}</strong></article>)}</section>
  </>;
}
