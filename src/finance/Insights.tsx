import {useState} from "react";
import {format as money,dateBR,cents,cash,type Entry} from "./flow";
import {summarize,cardGroups,purchaseImpact} from "./insights";
import {cardLimit,type CreditCard} from "./cards";
import {NexoIcon} from "../app/AppShell";

export function WeekInsights({data,today,book}:{data:Entry[];today:string;book:string}) {
  const p=summarize(data,today,book);
  return <section className="nf-insights" aria-label="Próximos compromissos">
    <div className="nf-insight"><span className="nf-insight-icon"><NexoIcon name="calendar"/></span><div><small>Contas nos próximos 7 dias</small><strong>{money(p.dueTotal)}</strong><p>{p.due.length} lançamento(s), incluindo atrasos</p></div></div>
    <div className="nf-insight"><span className="nf-insight-icon nf-insight-in"><NexoIcon name="wallet"/></span><div><small>Próxima entrada prevista</small><strong>{p.nextIncome?money(p.nextIncomeTotal):"—"}</strong><p>{p.nextIncome?dateBR(p.nextIncome):"Sem data registrada"}</p></div></div>
    {!!p.overdue.length && <div className="nf-insight nf-insight-warning"><span>⚠</span><div><small>Vencidos sem baixa</small><strong>{money(p.overdueTotal)}</strong><p>{p.overdue.length} aguardando conferência</p></div></div>}
  </section>;
}

export function CardOverview({data,today,onPick,selected,registered=[]}:{data:Entry[];today:string;onPick:(name:string)=>void;selected:string;registered?:CreditCard[]}) {
  const cards: (Omit<ReturnType<typeof cardGroups>[number],"next"> & {next?:string})[]=cardGroups(data,today);
  for(const card of registered)if(!cards.some(c=>c.name===card.name))cards.push({name:card.name,pending:[],next:undefined,nextAmount:0,overdue:false,total:0});
  const total=cards.reduce((n,c)=>n+c.total,0);
  return <section className="nf-card-overview">
    <div className="nf-subheading"><div><h3>Seus cartões</h3><p>Faturas previstas cadastradas em todos os prazos</p></div></div>
    <div className="nf-card-total"><small>Comprometimento futuro registrado</small><strong>{money(total)}</strong></div>
    {!cards.length?<p className="nf-empty">Cadastre uma fatura para acompanhar o cartão.</p>:
      <div className="nf-cards-grid">{cards.map(c=>{const limit=cardLimit(registered.find(r=>r.name===c.name),c.total);return (
        <button type="button" className="nf-credit-card" key={c.name} aria-pressed={selected===c.name} onClick={()=>onPick(selected===c.name?"":c.name)}>
          <span><NexoIcon name="card"/><b>{c.name}</b></span>
          <small>{c.overdue?"Fatura vencida":c.next?"Próxima fatura · "+dateBR(c.next):"Sem faturas pendentes"}</small>
          <strong className={c.overdue?"neg":""}>{money(c.nextAmount)}</strong>
          <span className="nf-card-foot">{c.pending.length} lançamento(s) pendente(s) <b>{money(c.total)}</b></span>
        {limit&&<span className="nf-card-limit"><small>Limite cadastrado {money(limit.limit)}</small><small>Disponível estimado <b className={limit.available<0?"neg":""}>{money(limit.available)}</b></small><progress aria-label="Comprometimento estimado do limite" value={Math.min(limit.committed,limit.limit||1)} max={limit.limit||1}/></span>}</button>);
      })}</div>}
    <p className="nf-hint">O disponível estimado subtrai todas as faturas pendentes cadastradas, inclusive previsões recorrentes. Não é o limite confirmado pelo banco. Toque em um cartão para filtrar a agenda.</p>
  </section>;
}

export function PurchaseSimulator({data,today,end}:{data:Entry[];today:string;end:string}) {
  const [result,set]=useState<ReturnType<typeof purchaseImpact>>();
  const [error,show]=useState("");
  const coverage=summarize(data,today,cash).last;
  return <details className="nf-scenario">
    <summary>Simular uma compra</summary>
    <p>Compare o caixa antes e depois de uma despesa à vista, sem registrar a compra.</p>
    <form onChange={()=>{set(undefined);show("");}} onSubmit={e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);
      try {set(purchaseImpact(data,today,end,String(f.get("date")),cents(String(f.get("amount")))));show("");}
      catch {show("Informe um valor positivo e uma data dentro do período projetado.");}
    }}>
      <label>Valor da compra (R$)<input name="amount" inputMode="decimal" placeholder="0,00" required/></label>
      <label>Data da compra<input name="date" type="date" min={today} max={end} defaultValue={today} required/></label>
      <button>Simular impacto</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <div className="nf-simulation-result" role="status">
      <div><small>Menor saldo sem compra</small><strong className={result.before.low<0?"neg":""}>{money(result.before.low)}</strong></div>
      <div><small>Menor saldo com compra</small><strong className={result.after.low<0?"neg":""}>{money(result.after.low)}</strong></div>
      <div><small>Saldo final com compra</small><strong>{money(result.after.balance)}</strong></div>
      <p>{result.after.low<0?"O cenário registra um déficit de "+money(-result.after.low)+" em "+dateBR(result.after.day)+".":"O cenário não registra déficit nos lançamentos informados."}
      {" "}Não considera despesas ausentes{!coverage||coverage<end?" e o período vai além da cobertura cadastrada":""}. Nenhum lançamento foi criado.</p>
    </div>}
  </details>;
}


