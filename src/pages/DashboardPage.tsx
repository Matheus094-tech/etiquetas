import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { NexoIcon } from "../app/AppShell";
import { useAuth, useHouse } from "../app/CasaProviders";
import { useInventory } from "../hooks/useInventory";
import { apiRequest } from "../lib/casaApi";
import { displayUsername } from "../lib/householdUsers";
import { accountSummary, cashWindow, type Account } from "../finance/accounts";
import { cash, format, dateBR, type Entry } from "../finance/flow";

type Snapshot = { accounts: Account[]; entries: Entry[] };
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone:"America/Sao_Paulo" }).format(new Date());
export function DashboardPage() {
  const { house } = useHouse();
  const { session } = useAuth();
  if (!house) return null;
  return <Dashboard key={house.id + session?.user.id} houseId={house.id} name={displayUsername(session?.user.email)} />;
}
function Dashboard({ houseId, name }: { houseId: string; name: string }) {
  const { items, loading, error } = useInventory(houseId);
  const [snapshot,setSnapshot] = useState<Snapshot | null>();
  const [financeError,setFinanceError] = useState(false);
  const [hidden,setHidden] = useState(false);
  const [refresh,setRefresh] = useState(0);
  useEffect(()=>{
    let active=true;
    async function read(){
      const books=await apiRequest<{id:string;scope:string}[]>("GET","finance_ledgers?select=id,scope&house_id=eq."+houseId+"&scope=eq.shared");
      const shared=books.find(b=>b.scope==="shared");
      if(!shared){if(active)setSnapshot(null);return;}
      const filter="house_id=eq."+houseId+"&ledger_id=eq."+shared.id;
      const accounts=await apiRequest<Account[]>("GET","finance_accounts?"+filter+"&archived=eq.false&kind=in.(bank,cash,investment)&select=*&order=name");
      const entries:Entry[]=[];
      for(;;){
        const batch=await apiRequest<Entry[]>("GET","finance_transactions?"+filter+"&notes=eq."+cash+"&select=id,description,amount_cents,due_on,kind,status,notes,account_id,destination_account_id,paid_on&order=id&limit=100&offset="+entries.length);
        entries.push(...batch);
        if(batch.length<100)break;
      }
      if(active){setSnapshot({accounts,entries});setFinanceError(false);}
    }
    read().catch(()=>{if(active){setSnapshot(undefined);setFinanceError(true);}});
    return ()=>{active=false;};
  },[houseId,refresh]);
  const date=today();
  const sum=snapshot?accountSummary(snapshot.accounts,snapshot.entries,date):null;
  const upcoming=snapshot?cashWindow(snapshot.accounts,snapshot.entries,date,14):null;
  const next=upcoming?.expenses.slice(0,3)??[];
  const low=items.filter(i=>i.total>0&&i.total<=Number(i.reorder_at));
  const out=items.filter(i=>i.total<=0);
  const end=new Date(date+"T12:00:00Z"); end.setUTCDate(end.getUTCDate()+7);
  const expiry=items.flatMap(item=>item.lots.filter(lot=>lot.expires_on&&Number(lot.quantity)>0&&lot.expires_on<=end.toISOString().slice(0,10)).map(lot=>({item,lot}))).sort((a,b)=>a.lot.expires_on!.localeCompare(b.lot.expires_on!));
  const showMoney=(n:number)=>hidden?"••••••":format(n);
  return <section className="ms-home">
    <header className="ms-home-heading">
      <div><p>{new Intl.DateTimeFormat("pt-BR",{weekday:"long",day:"numeric",month:"long",timeZone:"America/Sao_Paulo"}).format(new Date())}</p><h1>Olá, {name}.</h1></div>
      <Link to="/configuracoes" className="ms-avatar" aria-label="Sua conta">{name.slice(0,1)}</Link>
    </header>
    <section className="ms-balance">
      <div className="ms-balance-header"><span>Saldo líquido da casa</span><button aria-label={hidden?"Mostrar valores":"Ocultar valores"} aria-pressed={hidden} onClick={()=>setHidden(v=>!v)}><NexoIcon name="eye" size={22}/></button></div>
      {sum?<><strong className="ms-balance-value">{showMoney(sum.total)}</strong><span className="ms-balance-note">Saldo registrado · sem limite de crédito</span>
        <div className="ms-balance-split"><div><small>Em conta</small><b>{showMoney(sum.items.filter(a=>a.kind!=="investment").reduce((n,a)=>n+a.balance,0))}</b></div><div><small>Nos cofrinhos</small><b>{showMoney(sum.reserve)}</b></div></div></>:financeError?<p role="alert">Não foi possível consultar o saldo. <button className="ms-retry" onClick={()=>{setFinanceError(false);setRefresh(v=>v+1);}}>Tentar novamente</button></p>:<p>{snapshot===null?"Nenhum financeiro compartilhado disponível.":"Consultando saldo…"}</p>}
      <Link className="ms-balance-link" to="/financas">Ver finanças <NexoIcon name="arrow" size={18}/></Link>
    </section>
    <nav className="ms-shortcuts" aria-label="Ações rápidas">
      <Link to="/financas?acao=despesa"><span>−</span>Despesa</Link>
      <Link to="/financas?acao=receita"><span>+</span>Receita</Link>
      <Link to="/financas?acao=agenda"><span><NexoIcon name="calendar" size={24}/></span>Agenda</Link>
      <Link to="/estoque"><span><NexoIcon name="box" size={24}/></span>Estoque</Link>
    </nav>
    <div className="ms-home-grid">
      <section className="ms-panel">
        <header><h2>Próximas contas</h2><Link to="/financas?acao=agenda">Ver agenda <NexoIcon name="arrow" size={16}/></Link></header>
        {upcoming?<><div className="ms-due-total"><span>A pagar nos próximos 14 dias</span><strong>{showMoney(upcoming.expenseTotal)}</strong></div>
        {next.length? <ul className="ms-due-list">{next.map(r=><li key={r.id}><span className="ms-due-icon"><NexoIcon name="calendar" size={19}/></span><div><b>{r.description}</b><small>{dateBR(r.due_on)}{r.due_on<date?" · Atrasado":r.due_on===date?" · Hoje":""}</small></div><strong>{showMoney(r.amount_cents)}</strong></li>)}</ul>:<p className="ms-empty">Nenhuma conta prevista no período.</p>}</>:<p className="ms-empty">{financeError?"Consulta indisponível.":snapshot===null?"Cadastre seu financeiro.":"Consultando vencimentos…"}</p>}
      </section>
      <section className="ms-panel">
        <header><h2>Estoque da casa</h2><Link to="/estoque">Consultar <NexoIcon name="arrow" size={16}/></Link></header>
        {loading?<p className="ms-empty">Carregando estoque…</p>:error?<p className="ms-empty" role="alert">{error}</p>:<>
          <div className="ms-stock-stats"><div><strong>{items.filter(i=>i.total>0).length}</strong><span>Em casa</span></div><div><strong>{low.length}</strong><span>Acabando</span></div><div><strong>{out.length}</strong><span>Em falta</span></div></div>
          {[...out,...low].length?<ul className="ms-due-list">{[...out,...low].slice(0,3).map(item=><li key={item.id}><span className="ms-due-icon"><NexoIcon name="box" size={19}/></span><div><b>{item.name}</b><small>{item.total<=0?"Em falta":"Acabando"}</small></div><strong>{item.total} un.</strong></li>)}</ul>:<p className="ms-empty">{items.length?"Tudo em dia no estoque.":"Nenhum produto cadastrado."}</p>}
          {expiry.length>0&&<div className="ms-expiry"><h3>Validades próximas ou vencidas</h3><ul className="ms-due-list">{expiry.slice(0,3).map(({item,lot})=><li key={lot.id}><div><b>{item.name}</b><small>{lot.expires_on!<date?"Vencido":"Validade"}</small></div><strong>{dateBR(lot.expires_on!)}</strong></li>)}</ul></div>}
        </>}
      </section>
    </div>
    <section className="ms-house-links"><h2>Organizar a casa</h2><div><Link to="/locais"><NexoIcon name="cabinet" size={24}/><span>Armários</span><NexoIcon name="arrow" size={18}/></Link><Link to="/etiquetas"><NexoIcon name="tag" size={24}/><span>Etiquetas</span><NexoIcon name="arrow" size={18}/></Link></div></section>
  </section>;
}
