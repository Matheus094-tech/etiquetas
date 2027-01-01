import { useEffect, useRef, useState } from "react";
import { useHouse, useAuth } from "../app/CasaProviders";
import { apiRequest } from "../lib/casaApi";
import {
  cash,
  food,
  cents,
  monthDate,
  flow,
  type Entry,
} from "../finance/flow";
import { Overview, Months, Simulator, ImportPlan } from "../finance/Planning";
import { invoice, loan, cardForecast, isCardForecast } from "../finance/flow";
import { WeekInsights, CardOverview, PurchaseSimulator } from "../finance/Insights";
import { summarize, cardGroups, cardName } from "../finance/insights";
import { AccountsOverview } from "../finance/Accounts";
import { BankConnection } from "../finance/BankConnection";
import { accountBalance, withOpeningBalances, transferEntry, type Account } from "../finance/accounts";
import "./finance.css";
import { NexoIcon } from "../app/AppShell";
import { QuickDialog, EntryForm, SettlementForm } from "../finance/QuickActions";
import { CardPurchaseForm, CardSettings, IncludedPurchases, InvoiceForm, RefundForm, RefundHistory, ReconciliationHistory } from "../finance/CardPurchases";
import { includedCard, invoiceRows, cardAdjustment, cardReconciliation, isCardReceipt, type CreditCard } from "../finance/cards";

const views = [
  {title:"Hoje",icon:"home"},
  { title: "Agenda", icon: "calendar" }, { title: "Por mês", icon: "chart" },
  { title: "Cartões", icon: "card" }, { title: "Empréstimos", icon: "wallet" },
  { title: "VA e VR", icon: "food" },
] as const;

type Ledger = {
  id: string;
  scope: "personal" | "shared";
  owner_user_id: string | null;
};
const reais = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (d: string) => d.split("-").reverse().join("/");
const now = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );

export function FinancePage({ initialAction = "" }: {initialAction?:string} = {}) {
  const { house } = useHouse();
  const { session } = useAuth();
  return house && session ? (
    <Books
      key={house.id + session.user.id}
      house={house.id}
      user={session.user.id}
      initialAction={initialAction}
    />
  ) : null;
}

function Books({ house, user, initialAction }: { house: string; user: string; initialAction: string }) {
  const [books, set] = useState<Ledger[]>();
  const [id, pick] = useState("");
  const [action,setAction]=useState(initialAction);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let live = true;
    apiRequest<Ledger[]>(
      "GET",
      "finance_ledgers?select=id,scope,owner_user_id&house_id=eq." + house,
    )
      .then((list) => {
        if (!live) return;
        const visible = list.filter(
          (b) => b.scope === "shared" || b.owner_user_id === user,
        );
        set(visible);
        pick(
          visible.find((b) => b.scope === "shared")?.id ||
            visible[0]?.id ||
            "",
        );
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [house, user]);
  if (failed)
    return (
      <p role="alert">
        Não foi possível consultar os livros. Confira o acesso ao Neon.
      </p>
    );
  if (!books) return <p>Consultando livros…</p>;
  if (!id) return <p>Nenhum livro disponível para esta conta.</p>;
  return (
    <section className="nf">
      <header className="nf-heading">
        <div><h2>Finanças</h2></div>
        <div className="nf-book-picker"><NexoIcon name={books.find(b => b.id === id)?.scope === "shared" ? "people" : "lock"} />
        <select
          aria-label="Visibilidade"
          value={id}
          onChange={(e) => {setAction("");pick(e.target.value);}}
        >
          {books.map((b) => (
            <option key={b.id} value={b.id}>
              {b.scope === "shared"
                ? "Casa · compartilhado"
                : "Pessoal · privado"}
            </option>
          ))}
        </select></div>
      </header>
      <Panel
        key={id}
        house={house}
        ledger={id}
        shared={books.find((b) => b.id === id)?.scope === "shared"}
        user={user}
        initialAction={books.find(b=>b.id===id)?.scope==="shared"?action:""}
      />
    </section>
  );
}

function Panel({
  house,
  ledger,
  shared,
  user,
  initialAction,
}: {
  user: string;
  initialAction: string;
  house: string;
  ledger: string;
  shared: boolean;
}) {
  const [data, set] = useState<Entry[]>();
  const [error, show] = useState("");
  const [busy, lock] = useState(false);
  const saving = useRef(false);
  const [version, reload] = useState(0);
  const [tab, open] = useState(initialAction==="agenda"?"Agenda":"Hoje");
  const [accounts,setAccounts] = useState<Account[]>([]);
  const [cards,setCards] = useState<CreditCard[]>([]);
  const [purchase,setPurchase] = useState(false);
  const [simulate,setSimulate]=useState(false);
  const [refund,setRefund]=useState(false);
  const [advanced,setAdvanced]=useState(false);
  const [newEntry,setNewEntry] = useState<{kind:"expense"|"income";status:"planned"|"posted"}|null>(initialAction==="despesa"||initialAction==="receita"?{kind:initialAction==="despesa"?"expense":"income",status:"posted"}:null);
  const [listMode,setListMode] = useState("pending");
  const [notice,setNotice] = useState("");
  const [book, choose] = useState(cash);
  const [selectedCard, pickCard] = useState("");
  const [editing, edit] = useState<string | null>(null);
  const [paying,setPaying] = useState<string|null>(null);
  const [query, search] = useState("");
  const today = now();
  const [end, until] = useState(monthDate(today, 1));
  const filter =
    "house_id=eq." +
    house +
    "&ledger_id=eq." +
    ledger +
    "&notes=in.(" +
    cash +
    "," +
    food + "," + includedCard + "," + cardAdjustment + "," + cardReconciliation +
    ")";
  const accountFilter="house_id=eq."+house+"&ledger_id=eq."+ledger;
  useEffect(() => {
    let live = true;
    async function read() {
      const list = await apiRequest<(Account|CreditCard)[]>("GET","finance_accounts?"+accountFilter+"&archived=eq.false&kind=in.(bank,cash,investment,credit_card)&select=*&order=name");
      const items: Entry[] = [];
      for (;;) {
        const batch = await apiRequest<Entry[]>(
          "GET",
          "finance_transactions?" +
            filter +
            "&select=id,description,amount_cents,due_on,kind,status,notes,account_id,destination_account_id,paid_on,occurred_on&order=id&limit=100&offset=" +
            items.length,
        );
        items.push(...batch);
        if (batch.length < 100) break;
      }
      if (live) {
        setAccounts(list.filter((a):a is Account=>a.kind!=="credit_card"));
        setCards(list.filter((a):a is CreditCard=>a.kind==="credit_card"));
        setAdvanced(list.some(a=>"credit_limit_cents" in a));
        set(items);
        show("");
      }
    }
    read().catch(() => {
      if (live) {
        set(undefined);
        show("Falha ao atualizar. Confira a conexão.");
      }
    });
    return () => {
      live = false;
    };
  }, [filter, accountFilter, version]);
  function refresh() {
    reload((v) => v + 1);
  }
  async function save(fn: () => Promise<unknown>) {
    if (saving.current) return false;
    saving.current=true;
    lock(true);
    show("");
    setNotice("");
    try {
      await fn();
      refresh();
      return true;
    } catch (e) {
      show(
        e instanceof RangeError
          ? e.message
          : "Confira os dados e atualize antes de repetir.",
      );
      return false;
    } finally {
      saving.current=false;
      lock(false);
    }
  }
  function adjustInvoice(e:Entry,amount:number,account:string|null,date:string,mode:"payment"|"refund",reason=""){
    const expected=invoiceRows(e,data??[]).reduce((n,r)=>n+Number(r.amount_cents),0);
    void save(async()=>{
      if(!advanced||!Number.isSafeInteger(amount)||amount<=0||amount>expected||!date||date>today||(mode==="payment"&&!account))throw new RangeError("Confira valor, conta e data da fatura.");
      await apiRequest<number>("POST","rpc/finance_card_adjust",{p_house:house,p_ledger:ledger,p_card:cardName(e.description),p_due:e.due_on,p_amount:amount,p_expected:expected,p_account:account,p_date:date,p_operation:crypto.randomUUID(),p_mode:mode,p_reason:reason});
      setPaying(null);setRefund(false);setNotice(mode==="refund"?"Estorno registrado. Fatura atualizada sem mexer no saldo bancário.":"Pagamento registrado. Saldo da fatura e da conta atualizados.");
    });
  }
  function reconcileInvoice(card:string,due:string,target:number,expected:number,forecasts:Entry[]) {
    void save(async()=>{
      if(!advanced)throw new RangeError("Atualize o banco de dados.");
      await apiRequest<number>("POST","rpc/finance_card_reconcile",{p_house:house,p_ledger:ledger,p_card:card,p_due:due,p_target:target,p_expected:expected,p_forecasts:forecasts.map(r=>({id:r.id,amount:r.amount_cents})),p_operation:crypto.randomUUID()});
      setNewEntry(null);setNotice("Fatura conciliada. Saldo bancário inalterado.");
    });
  }
  function change(e: Entry, status: "posted" | "planned" | "cancelled",account?:string|null, paidDate=today) {
    if (status === "cancelled" && !window.confirm(e.kind === "transfer" ? "Cancelar o registro desta transferência? Isso não desfaz a transferência no banco." : "Cancelar este lançamento?"))
      return;
    void save(async () => {
      if(status==="posted" && isCardForecast(e))throw new RangeError("Previsões devem ser conciliadas com a fatura, não pagas.");
      if(status==="posted" && (!paidDate || paidDate>today))throw new RangeError("Informe uma data de realização até hoje.");
      const targets = status==="posted" ? invoiceRows(e,data??[]) : [e];
      if(!targets.length|| (status==="posted"&&e.notes===includedCard))throw new RangeError("Confira a fatura antes de registrar o pagamento.");
      const result = await apiRequest<Entry[]>(
        "PATCH",
        "finance_transactions?" +
          filter +
          (targets.length===1?"&id=eq."+e.id:"&id=in.("+targets.map(r=>r.id).join(",")+")") +
          "&status=eq." +
          e.status,
        { status, paid_on: status === "posted" ? paidDate : null, ...(account!==undefined?{account_id:account}:{}) },
      );
      if (result.length !== targets.length) throw Error();
      setPaying(null);
      setNotice(status==="posted" ? "Movimentação registrada. Saldo atualizado." : status==="planned" ? "Lançamento reaberto." : "Lançamento cancelado.");
    });
  }
  function add(rows: Entry[]) {
    void save(async () => {
      await apiRequest(
        "POST",
        "finance_transactions",
        rows.map((row) => ({
          ...row,
          house_id: house,
          ledger_id: ledger,
          occurred_on: row.due_on,
          paid_on: row.status === "posted" ? row.due_on : null,
        })),
      );
    });
  }
  function quickAdd(rows:Entry[]) {
    void save(async()=>{
      await apiRequest("POST","finance_transactions",rows.map(row=>({...row,house_id:house,ledger_id:ledger,occurred_on:row.occurred_on??row.due_on,paid_on:row.status==="posted"?row.due_on:null})));
      setNewEntry(null);
      setPurchase(false);
      setNotice(rows[0].description.startsWith(invoice)&&rows[0].occurred_on?"Compra registrada no cartão. Saldo bancário inalterado.":rows[0].status==="posted"?"Movimentação registrada. Saldo atualizado.":"Lançamento agendado.");
    });
  }
  function registerTransfer(from:string,to:string,amount:number,date:string,description:string) {
    return save(async()=>{
      const row=transferEntry(accounts,from,to,amount,date,today,description,crypto.randomUUID());
      const result=await apiRequest<Entry[]>("POST","finance_transactions",[{
        ...row,house_id:house,ledger_id:ledger,occurred_on:date,
      }]);
      if(result.length!==1)throw Error();
      setNotice("Transferência registrada.");
    });
  }
  function createAccount(name:string,kind:Account["kind"],balance:number,limit:number|null) {
    void save(()=>apiRequest("POST","finance_accounts",{
      id:crypto.randomUUID(),house_id:house,ledger_id:ledger,name,kind,
      initial_balance_cents:balance,overdraft_limit_cents:limit,balance_checked_on:today,
    }));
  }
  function createCard(name:string,closing:number,due:number,existing?:CreditCard,limit?:number|null) {
    void save(async()=>{
      const payload={name,closing_day:closing,due_day:due,...(advanced&&limit!==undefined?{credit_limit_cents:limit}:{})};
      const result=await apiRequest<CreditCard[]>(existing?"PATCH":"POST",existing?"finance_accounts?"+accountFilter+"&id=eq."+existing.id:"finance_accounts",existing?payload:{...payload,id:crypto.randomUUID(),house_id:house,ledger_id:ledger,kind:"credit_card",initial_balance_cents:0});
      if(result.length!==1)throw Error();setNotice("Cartão configurado.");
    });
  }
  function adjustAccount(a:Account,target:number,limit:number|null) {
    void save(async()=>{
      const result=await apiRequest<Account[]>("PATCH","finance_accounts?"+accountFilter+"&id=eq."+a.id+"&initial_balance_cents=eq."+a.initial_balance_cents,{
        initial_balance_cents:Number(a.initial_balance_cents)+target-accountBalance(a,data??[]),
        overdraft_limit_cents:limit,balance_checked_on:today,
      });
      if(result.length!==1)throw Error();
    });
  }
  const projectionData=withOpeningBalances(accounts,data??[],today);
  const p = flow(projectionData, today, end, book);
  const coverage = summarize((data ?? []).filter(e=>!e.description.startsWith(loan)),today,book).last;
  const card = cardGroups(data ?? [],today).find(c=>c.name===selectedCard);
  const matches = (e: Entry) =>
    e.kind!=="transfer" &&
    (tab !== "Cartões" || ((isCardForecast(e) && !selectedCard) || (e.description.startsWith(invoice) && (!selectedCard || card?.pending.some(r=>r.id===e.id) || cardName(e.description)===selectedCard)))) &&
    (!query.trim() || e.description.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")));
  function update(e: Entry, f: FormData) {
    void save(async()=>{
      const description=String(f.get("description")).trim();
      const pendingCard=e.status==="planned"&&e.description.startsWith(invoice);
      if(pendingCard&&cardName(description)!==cardName(e.description))throw new RangeError("Mantenha o nome do cartão na descrição.");
      const date=String(f.get("date"));
      if (!description||!date||(e.status==="posted"&&date>today))throw new RangeError("Confira a descrição e a data.");
      let amount:number;
      try {amount=cents(String(f.get("amount")));} catch {throw new RangeError("Informe um valor positivo válido.");}
      const result=await apiRequest<Entry[]>("PATCH","finance_transactions?"+filter+"&id=eq."+e.id+"&status=eq."+e.status,{
        description:(isCardForecast(e)&&!description.startsWith(cardForecast)?cardForecast:e.description.startsWith(invoice)&&!description.startsWith(invoice)?invoice:"")+description,
        amount_cents:amount,due_on:date,occurred_on:e.occurred_on??date,
        account_id:e.notes===cash && !isCardForecast(e) && !pendingCard ? (String(f.get("account")||"")||null) : null,
      });
      if(result.length!==1)throw Error();
      edit(null);
    });
  }
  function editor(e:Entry) {
    return editing===e.id && <form className="nf-edit" onSubmit={event=>{event.preventDefault();update(e,new FormData(event.currentTarget));}}>
      <label>Descrição do lançamento<input name="description" defaultValue={e.description} required maxLength={190}/></label>
      <label>Valor (R$)<input name="amount" defaultValue={(Number(e.amount_cents)/100).toFixed(2).replace(".",",")} inputMode="decimal" required/></label>
      <label>{isCardForecast(e)?"Mês de referência (dia técnico)":"Vencimento"}<input name="date" type="date" defaultValue={e.due_on} min={e.status==="planned"&&e.description.startsWith(invoice)&&e.due_on>=today?today:undefined} required/></label>
      {e.notes===cash&&!isCardForecast(e)&&!(e.status==="planned"&&e.description.startsWith(invoice))&&<label>Conta<select name="account" defaultValue={e.account_id??""}><option value="">Sem conta vinculada</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
      <button disabled={busy}>Salvar alteração</button>
      <button type="button" onClick={()=>edit(null)} disabled={busy}>Voltar</button>
    </form>;
  }
  const pending = p.rows.filter(matches).filter(e=>listMode==="income"?e.kind==="income":listMode==="expense"?e.kind==="expense"&&!isCardForecast(e):listMode==="forecast"?isCardForecast(e):!isCardForecast(e));
  const selectedPayment=data?.find(e=>e.id===paying&&e.status==="planned"&&!isCardForecast(e));
  const paymentRows=selectedPayment?invoiceRows(selectedPayment,data??[]):[];
  const paymentEntry=selectedPayment&&paymentRows.length>1?{...selectedPayment,description:"Fatura completa · "+cardName(selectedPayment.description),amount_cents:paymentRows.reduce((n,r)=>n+Number(r.amount_cents),0)}:selectedPayment;
  const done = data
    ?.filter((e) => matches(e) && e.notes === book && e.status === "posted")
    .sort((a, b) => (b.paid_on??b.due_on).localeCompare(a.paid_on??a.due_on));
  return (
    <>
      <div className="nf-info">
        {shared
          ? "Compartilhado com todos os moradores"
          : "Visível apenas para você"}{" "}
        <button disabled={busy} onClick={refresh}>
          <NexoIcon name="refresh" size={16} /> Atualizar
        </button>
      </div>
      <nav aria-label="Visões financeiras">
        {views.map(({title: t, icon}) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              open(t);
              choose(t === "VA e VR" ? food : cash);
              pickCard(""); edit(null); setPaying(null); setNewEntry(null); setPurchase(false);setRefund(false);setSimulate(false); search("");setListMode("pending");
            }}
          >
            <NexoIcon name={icon} size={18}/>{t}
          </button>
        ))}
      </nav>
      {error && !newEntry && !purchase && !selectedPayment && !refund && <p role="alert">{error}</p>}
      {notice && <div className="nf-notice" role="status">{notice}<button aria-label="Dispensar mensagem" onClick={()=>setNotice("")}>×</button></div>}
      {!data && !error && <p>Carregando lançamentos…</p>}
      {import.meta.env.VITE_NEXO_BANK_ENABLED==="true" && !shared && tab==="Hoje" && <BankConnection ledger={ledger} user={user}/>}
      {data && tab==="Hoje" && <AccountsOverview accounts={accounts} data={data} today={today} busy={busy} onAdjust={adjustAccount} onCreate={createAccount} onTransfer={registerTransfer} onCancelTransfer={e=>change(e,"cancelled")} onAgenda={()=>{open("Agenda");choose(cash);search("");setPaying(null);}} onPost={entry=>{show("");setPaying(entry.id);}} onNew={kind=>{show("");setNewEntry({kind,status:"posted"});}}/>}
      {data && tab!=="Hoje" && (
        <>
          {(tab==="Por mês"||tab==="Empréstimos"||tab==="VA e VR") && <>
          <div className="nf-period">
            <label>
              Projetar até
              <input
                type="date"
                min={today}
                max={monthDate(today, 120)}
                value={end}
                onChange={(e) => {
                  if (
                    e.target.value >= today &&
                    e.target.value <= monthDate(today, 120)
                  )
                    until(e.target.value);
                }}
              />
            </label>
            <div className="nf-period-options">
              {[1, 3, 12, 24].map((n) => (
                <button key={n} aria-pressed={end === monthDate(today,n)} onClick={() => until(monthDate(today, n))}>
                  {n} {n === 1 ? "mês" : "meses"}
                </button>
              ))}
            </div>
            <div className="nf-year-options">
              {[Number(today.slice(0,4)),Number(today.slice(0,4))+1,Number(today.slice(0,4))+2].map(y=><button key={y} aria-pressed={end===y+"-12-31"} onClick={()=>until(y+"-12-31")}>{y}</button>)}
            </div>
          </div>
          <Overview p={p} today={today} end={end} benefits={book === food} />
          {book===cash&&p.rows.some(isCardForecast)&&<p className="nf-coverage">Inclui reservas de cartão no mês estimado (dia 1 é referência conservadora, não vencimento). Ao confirmar a fatura, retire as reservas já incluídas.</p>}
          {(!coverage || end>coverage) && <p className="nf-coverage">Última previsão de receitas e outras despesas (sem empréstimos): {coverage?br(coverage):"nenhuma"}. O saldo projetado não inclui contas e receitas ainda não registradas.</p>}
          </>}
          {tab==="Por mês" && <><WeekInsights data={data} today={today} book={book}/>{book===cash && <PurchaseSimulator key={ledger+end} data={projectionData} today={today} end={end}/>}</>}
          {tab==="Cartões" && <><CardOverview registered={cards} data={data} today={today} selected={selectedCard} onPick={pickCard}/><CardSettings cards={cards} data={data} busy={busy} advanced={advanced} onSave={createCard}/><RefundHistory data={data} selected={selectedCard}/><ReconciliationHistory data={data} selected={selectedCard}/>{!advanced&&<p className="nf-form-note">Limites, estornos e pagamentos parciais serão habilitados após a atualização do banco de dados.</p>}<IncludedPurchases data={data} selected={selectedCard} busy={busy} onCancel={e=>change(e,"cancelled")}/></>}
          {tab === "Por mês" ? (
            <Months p={p} today={today} end={end} />
          ) : tab === "Empréstimos" ? (
            <Simulator
              data={projectionData}
              today={today}
              end={end}
              busy={busy}
              save={add}
            />
          ) : (
            <>
              {tab === "Cartões" ? (
                <p>
                  Registre compras à vista, parceladas ou recorrentes. Se uma compra já estiver incluída no total cadastrado, use a opção de detalhamento. Na aba Previsões, retire as reservas já conciliadas.
                </p>
              ) : (
                !data.length && <p className="nf-guide">Comece cadastrando uma conta na aba Hoje ou importe seu plano.</p>
              )}
              <div className="nf-agenda-toolbar">
                {tab==="Cartões"&&<button className="nf-primary" onClick={()=>{show("");setPurchase(true);}} disabled={busy}><NexoIcon name="plus"/> Nova compra</button>}
                {tab==="Cartões"&&<button className="nf-secondary" onClick={()=>setSimulate(true)}>Simular compra</button>}
                {tab==="Cartões"&&advanced&&<button className="nf-secondary" onClick={()=>{show("");setRefund(true);}}>Registrar estorno</button>}
                <button className={tab==="Cartões"?"nf-secondary":"nf-primary"} onClick={()=>{show("");setNewEntry({kind:"expense",status:"planned"});}} disabled={busy}><NexoIcon name="plus"/> {tab==="Cartões"?"Nova fatura":"Novo lançamento"}</button>
                <label>Exibir até<input aria-label="Exibir até" type="date" min={today} max={monthDate(today,120)} value={end} onChange={e=>{if(e.target.value>=today&&e.target.value<=monthDate(today,120))until(e.target.value);}}/></label>
              </div>
              <section className="nf-pending">
                <div className="nf-subheading"><div><h3>{selectedCard||"Lançamentos"}</h3><p>{listMode==="done"?"Histórico de realizados":"Até "+br(end)+" · inclui atrasos"}</p></div><span>{listMode==="done"?done?.length:pending.length} registros</span></div>
                <label className="nf-search-label">Buscar lançamento<input type="search" value={query} onChange={e=>search(e.target.value)} placeholder="Descrição ou cartão"/></label>
                <div className="nf-list-tabs" aria-label="Filtrar lançamentos">{[["pending","Pendentes"],["expense","A pagar"],["income","A receber"],["forecast","Previsões cartão"],["done","Realizados"]].map(([value,label])=><button key={value} aria-pressed={listMode===value} onClick={()=>{setListMode(value);edit(null);}}>{label}</button>)}</div>
                {listMode!=="done" && <>{!pending.length && <div className="nf-empty"><NexoIcon name="calendar" size={28}/><b>Nenhuma pendência neste período.</b><span>Adicione ou importe lançamentos para acompanhar os vencimentos.</span></div>}
                {pending.map((e) => (
                  <article key={e.id} className="nf-entry">
                    <div className="nf-entry-main">
                      <span className={`nf-entry-icon ${e.kind === "expense" ? "nf-entry-out" : "nf-entry-in"}`}><NexoIcon name="arrow" size={18}/></span>
                      <div className="nf-entry-title"><b>{e.description}</b><small>{isCardForecast(e)?e.due_on.slice(0,7).split("-").reverse().join("/")+" · Estimativa de fatura, não pagar separadamente":br(e.due_on)+" · "+(accounts.find(a=>a.id===e.account_id)?.name??"Sem conta")+(e.due_on<today?" · Atrasado":e.due_on===today?" · Hoje":"")}</small></div>
                      <strong className={e.kind === "expense" ? "neg" : "pos"}>{e.kind === "expense" ? "−" : "+"}{reais(e.amount_cents)}</strong>
                    </div>
                    <div className="nf-entry-actions">
                      {!isCardForecast(e)&&<button disabled={busy} onClick={() => {show("");setPaying(e.id);}}>{e.kind === "expense" ? (e.description.startsWith(invoice)?"Pagar fatura":"Paguei") : "Recebi"}</button>}
                      <button disabled={busy} onClick={() => edit(editing===e.id?null:e.id)}>{e.description.startsWith(invoice)&&e.status==="planned"?"Ajustar parcela":"Editar"}</button>
                      <button disabled={busy} onClick={() => change(e, "cancelled")}>{isCardForecast(e)?"Retirar previsão":"Cancelar"}</button>
                    </div>
                    {editor(e)}
                  </article>
                ))}</>}
              {listMode==="done" && <>{!done?.length&&<p className="nf-empty">Nenhum lançamento realizado.</p>}
                {done?.map((e) => (
                  <article key={e.id}>
                    <div>
                      {br(e.paid_on??e.due_on)} · {e.description}
                      <b>
                        {e.kind === "expense" ? "−" : "+"}
                        {reais(e.amount_cents)}
                      </b>
                    </div>
                    {!isCardReceipt(e)&&<><button disabled={busy} onClick={() => edit(editing===e.id?null:e.id)}>Editar</button>
                    <button disabled={busy} onClick={() => change(e, "planned")}>Reabrir</button></>}
                    {editor(e)}
                  </article>
                ))}
              </>}
              </section>
              {tab==="Agenda"&&<ImportPlan data={data} busy={busy} shared={shared} save={add}/>}
            </>
          )}
        </>
      )}
      {data && newEntry && tab==="Cartões" && <QuickDialog title="Conferir fatura" busy={busy} onClose={()=>{setNewEntry(null);show("");}}><InvoiceForm data={data} cards={cards} today={today} selected={selectedCard} busy={busy} error={error} onSave={quickAdd} advanced={advanced} onReconcile={reconcileInvoice}/></QuickDialog>}
      {data && newEntry && tab!=="Cartões" && <QuickDialog title="Novo lançamento" busy={busy} onClose={()=>{setNewEntry(null);show("");}}><EntryForm onCardPurchase={()=>{setNewEntry(null);setPurchase(true);show("");}} initial={newEntry} today={today} book={book} cardOnly={false} accounts={accounts} busy={busy} shared={shared} error={error} onSave={quickAdd}/></QuickDialog>}
      {data && purchase && <QuickDialog title="Compra no cartão" busy={busy} onClose={()=>{setPurchase(false);show("");}}><CardPurchaseForm data={data} cards={cards} today={today} selected={selectedCard} busy={busy} error={error} onSave={quickAdd}/></QuickDialog>}
      {data && simulate && <QuickDialog title="Simular compra no cartão" busy={false} onClose={()=>setSimulate(false)}><CardPurchaseForm data={data} cards={cards} today={today} selected={selectedCard} busy={false} error="" onSave={()=>{}} projectionData={projectionData} simulate/></QuickDialog>}
      {data && refund && <QuickDialog title="Registrar estorno" busy={busy} onClose={()=>{setRefund(false);show("");}}><RefundForm data={data} selected={selectedCard} today={today} busy={busy} error={error} onSave={(entry,amount,date,reason)=>adjustInvoice(entry,amount,null,date,"refund",reason)}/></QuickDialog>}
      {data && selectedPayment && paymentEntry && <QuickDialog title={selectedPayment.kind==="expense"?"Registrar pagamento":"Registrar recebimento"} busy={busy} onClose={()=>{setPaying(null);show("");}}><SettlementForm entry={paymentEntry} accounts={accounts} data={data} today={today} busy={busy} error={error} partial={advanced&&selectedPayment.description.startsWith(invoice)&&selectedPayment.kind==="expense"&&selectedPayment.notes===cash} onSave={(account,date,amount)=>advanced&&selectedPayment.description.startsWith(invoice)&&selectedPayment.kind==="expense"&&selectedPayment.notes===cash?adjustInvoice(selectedPayment,amount,account,date,"payment"):change(selectedPayment,"posted",account,date)}/></QuickDialog>}
    </>
  );
}


