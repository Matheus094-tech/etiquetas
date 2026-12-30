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
import { invoice, loan } from "../finance/flow";
import { WeekInsights, CardOverview, PurchaseSimulator } from "../finance/Insights";
import { summarize, cardGroups, cardName } from "../finance/insights";
import { AccountsOverview } from "../finance/Accounts";
import { BankConnection } from "../finance/BankConnection";
import { accountBalance, withOpeningBalances, transferEntry, type Account } from "../finance/accounts";
import "./finance.css";
import { NexoIcon } from "../app/AppShell";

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

export function FinancePage() {
  const { house } = useHouse();
  const { session } = useAuth();
  return house && session ? (
    <Books
      key={house.id + session.user.id}
      house={house.id}
      user={session.user.id}
    />
  ) : null;
}

function Books({ house, user }: { house: string; user: string }) {
  const [books, set] = useState<Ledger[]>();
  const [id, pick] = useState("");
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
          onChange={(e) => pick(e.target.value)}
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
      />
    </section>
  );
}

function Panel({
  house,
  ledger,
  shared,
  user,
}: {
  user: string;
  house: string;
  ledger: string;
  shared: boolean;
}) {
  const [data, set] = useState<Entry[]>();
  const [error, show] = useState("");
  const [busy, lock] = useState(false);
  const saving = useRef(false);
  const [version, reload] = useState(0);
  const [tab, open] = useState("Hoje");
  const [accounts,setAccounts] = useState<Account[]>([]);
  const [newOpen,setNewOpen] = useState(false);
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
    food +
    ")";
  const accountFilter="house_id=eq."+house+"&ledger_id=eq."+ledger;
  useEffect(() => {
    let live = true;
    async function read() {
      const list = await apiRequest<Account[]>("GET","finance_accounts?"+accountFilter+"&archived=eq.false&kind=in.(bank,cash,investment)&select=*&order=name");
      const items: Entry[] = [];
      for (;;) {
        const batch = await apiRequest<Entry[]>(
          "GET",
          "finance_transactions?" +
            filter +
            "&select=id,description,amount_cents,due_on,kind,status,notes,account_id,destination_account_id,paid_on&order=id&limit=100&offset=" +
            items.length,
        );
        items.push(...batch);
        if (batch.length < 100) break;
      }
      if (live) {
        setAccounts(list);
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
    set(undefined);
    reload((v) => v + 1);
  }
  async function save(fn: () => Promise<unknown>) {
    if (saving.current) return;
    saving.current=true;
    lock(true);
    show("");
    try {
      await fn();
      refresh();
    } catch (e) {
      show(
        e instanceof RangeError
          ? e.message
          : "Confira os dados e atualize antes de repetir.",
      );
    } finally {
      saving.current=false;
      lock(false);
    }
  }
  function change(e: Entry, status: "posted" | "planned" | "cancelled",account?:string|null, paidDate=today) {
    if (status === "cancelled" && !window.confirm(e.kind === "transfer" ? "Cancelar o registro desta transferência? Isso não desfaz a transferência no banco." : "Cancelar este lançamento?"))
      return;
    void save(async () => {
      if(status==="posted" && (!paidDate || paidDate>today))throw new RangeError("Informe uma data de realização até hoje.");
      const result = await apiRequest<Entry[]>(
        "PATCH",
        "finance_transactions?" +
          filter +
          "&id=eq." +
          e.id +
          "&status=eq." +
          e.status,
        { status, paid_on: status === "posted" ? paidDate : null, ...(account!==undefined?{account_id:account}:{}) },
      );
      if (result.length !== 1) throw Error();
      setPaying(null);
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
  function registerTransfer(from:string,to:string,amount:number,date:string,description:string) {
    void save(async()=>{
      const row=transferEntry(accounts,from,to,amount,date,today,description,crypto.randomUUID());
      const result=await apiRequest<Entry[]>("POST","finance_transactions",[{
        ...row,house_id:house,ledger_id:ledger,occurred_on:date,
      }]);
      if(result.length!==1)throw Error();
    });
  }
  function createAccount(name:string,kind:Account["kind"],balance:number,limit:number|null) {
    void save(()=>apiRequest("POST","finance_accounts",{
      id:crypto.randomUUID(),house_id:house,ledger_id:ledger,name,kind,
      initial_balance_cents:balance,overdraft_limit_cents:limit,balance_checked_on:today,
    }));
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
    (tab !== "Cartões" || (e.description.startsWith(invoice) && (!selectedCard || card?.pending.some(r=>r.id===e.id) || cardName(e.description)===selectedCard))) &&
    (!query.trim() || e.description.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")));
  function update(e: Entry, f: FormData) {
    void save(async()=>{
      const description=String(f.get("description")).trim();
      const date=String(f.get("date"));
      if (!description||!date||(e.status==="posted"&&date>today))throw new RangeError("Confira a descrição e a data.");
      let amount:number;
      try {amount=cents(String(f.get("amount")));} catch {throw new RangeError("Informe um valor positivo válido.");}
      const result=await apiRequest<Entry[]>("PATCH","finance_transactions?"+filter+"&id=eq."+e.id+"&status=eq."+e.status,{
        description:(e.description.startsWith(invoice)&&!description.startsWith(invoice)?invoice:"")+description,
        amount_cents:amount,due_on:date,occurred_on:date,
        account_id:e.notes===cash ? (String(f.get("account")||"")||null) : null,
      });
      if(result.length!==1)throw Error();
      edit(null);
    });
  }
  function editor(e:Entry) {
    return editing===e.id && <form className="nf-edit" onSubmit={event=>{event.preventDefault();update(e,new FormData(event.currentTarget));}}>
      <label>Descrição do lançamento<input name="description" defaultValue={e.description} required maxLength={190}/></label>
      <label>Valor (R$)<input name="amount" defaultValue={(Number(e.amount_cents)/100).toFixed(2).replace(".",",")} inputMode="decimal" required/></label>
      <label>Vencimento<input name="date" type="date" defaultValue={e.due_on} required/></label>
      {e.notes===cash&&<label>Conta<select name="account" defaultValue={e.account_id??""}><option value="">Sem conta vinculada</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
      <button disabled={busy}>Salvar alteração</button>
      <button type="button" onClick={()=>edit(null)} disabled={busy}>Voltar</button>
    </form>;
  }
  const pending = p.rows.filter(matches);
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
              pickCard(""); edit(null); setPaying(null); search("");
            }}
          >
            <NexoIcon name={icon} size={18}/>{t}
          </button>
        ))}
      </nav>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Carregando lançamentos…</p>}
      {import.meta.env.VITE_NEXO_BANK_ENABLED==="true" && !shared && tab==="Hoje" && <BankConnection ledger={ledger} user={user}/>}
      {data && tab==="Hoje" && <AccountsOverview accounts={accounts} data={data} today={today} busy={busy} onAdjust={adjustAccount} onCreate={createAccount} onTransfer={registerTransfer} onCancelTransfer={e=>change(e,"cancelled")} onAgenda={()=>{open("Agenda");choose(cash);search("");setPaying(null);}} onPost={(entry,account,date)=>change(entry,"posted",account,date)} onNew={()=>{open("Agenda");choose(cash);setNewOpen(true);}}/>}
      {data && tab!=="Hoje" && (
        <>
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
          {(!coverage || end>coverage) && <p className="nf-coverage">Última previsão de receitas e outras despesas (sem empréstimos): {coverage?br(coverage):"nenhuma"}. O saldo projetado não inclui contas e receitas ainda não registradas.</p>}
          {tab==="Agenda" && <><WeekInsights data={data} today={today} book={book}/>{book===cash && <PurchaseSimulator key={ledger+end} data={projectionData} today={today} end={end}/>}</>}
          {tab==="Cartões" && <CardOverview data={data} today={today} selected={selectedCard} onPick={pickCard}/>}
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
                  Registre uma saída pelo total de cada fatura. Evite repetir as
                  compras que já fazem parte dela. O saldo acima inclui toda a
                  agenda.
                </p>
              ) : (
                !data.length && <p className="nf-guide">Comece cadastrando uma conta na aba Hoje ou importe seu plano.</p>
              )}
              <details className="nf-new" open={!data.length||newOpen} onToggle={e=>{if(data.length)setNewOpen(e.currentTarget.open);}}> 
                <summary><NexoIcon name="plus"/> Novo lançamento</summary>
                <form
                  key={tab}
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    const f = new FormData(ev.currentTarget);
                    const date = String(f.get("date")),
                      count = Number(f.get("count")),
                      status = String(f.get("status"));
                    void save(async () => {
                      if (status === "posted" && (date > now() || count > 1))
                        throw new RangeError(
                          "Registre uma baixa por vez, até hoje.",
                        );
                      if (!String(f.get("title")).trim())
                        throw new RangeError("Informe uma descrição.");
                      const amount = cents(String(f.get("amount")));
                      const entries = Array.from({ length: count }, (_, i) => ({
                        id: crypto.randomUUID(),
                        house_id: house,
                        ledger_id: ledger,
                        notes: book,
                        account_id:book===cash?(String(f.get("account")||"")||null):null,
                        kind: f.get("kind"),
                        status,
                        description:
                          (tab === "Cartões" ? invoice : "") +
                          String(f.get("title")).trim() +
                          (count > 1 ? " · " + (i + 1) + "/" + count : ""),
                        amount_cents: amount,
                        due_on: monthDate(date, i),
                        occurred_on: monthDate(date, i),
                        paid_on: status === "posted" ? date : null,
                      }));
                      await apiRequest("POST", "finance_transactions", entries);
                    });
                  }}
                >
                  <label>
                    Descrição
                    <input
                      name="title"
                      maxLength={170}
                      required
                      placeholder="Ex. Fatura de março"
                    />
                  </label>
                  <label>
                    Movimento
                    <select name="kind">
                      <option value="expense">Saída</option>
                      {tab !== "Cartões" && (
                        <option value="income">Entrada</option>
                      )}
                    </select>
                  </label>
                  <label>
                    Valor por mês (R$)
                    <input
                      name="amount"
                      inputMode="decimal"
                      required
                      placeholder="0,00"
                    />
                  </label>
                  <label>
                    Primeira data
                    <input
                      name="date"
                      type="date"
                      defaultValue={today}
                      required
                    />
                  </label>
                  <label>
                    Meses
                    <input
                      name="count"
                      type="number"
                      min="1"
                      max="120"
                      defaultValue="1"
                      required
                    />
                  </label>
                  {book===cash&&<label>Conta<select name="account"><option value="">Sem conta vinculada</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
                  <label>
                    Situação
                    <select name="status">
                      <option value="planned">Previsto</option>
                      <option value="posted">Realizado</option>
                    </select>
                  </label>
                  <button disabled={busy}>
                    Adicionar {shared ? "à Casa" : "ao pessoal"}
                  </button>
                </form>
              </details>
              {tab === "Agenda" && (
                <ImportPlan
                  data={data}
                  busy={busy}
                  shared={shared}
                  save={add}
                />
              )}
              <section className="nf-pending">
                <div className="nf-subheading"><div><h3>{selectedCard||"Próximos lançamentos"}</h3><p>Até {br(end)}</p></div><span>{pending.length} pendências</span></div>
                <label className="nf-search-label">Buscar lançamento<input type="search" value={query} onChange={e=>search(e.target.value)} placeholder="Descrição ou cartão"/></label>
                {!pending.length && <div className="nf-empty"><NexoIcon name="calendar" size={28}/><b>Nenhuma pendência neste período.</b><span>Adicione ou importe lançamentos para acompanhar os vencimentos.</span></div>}
                {pending.map((e) => (
                  <article key={e.id} className="nf-entry">
                    <div className="nf-entry-main">
                      <span className={`nf-entry-icon ${e.kind === "expense" ? "nf-entry-out" : "nf-entry-in"}`}><NexoIcon name="arrow" size={18}/></span>
                      <div className="nf-entry-title"><b>{e.description}</b><small>{br(e.due_on)} · {accounts.find(a=>a.id===e.account_id)?.name??"Sem conta"} · Saldo {reais(e.balance)}</small></div>
                      <strong className={e.kind === "expense" ? "neg" : "pos"}>{e.kind === "expense" ? "−" : "+"}{reais(e.amount_cents)}</strong>
                    </div>
                    <div className="nf-entry-actions">
                      <button disabled={busy} onClick={() => setPaying(paying===e.id?null:e.id)}>{e.kind === "expense" ? "Paguei" : "Recebi"}</button>
                      <button disabled={busy} onClick={() => edit(editing===e.id?null:e.id)}>Editar</button>
                      <button disabled={busy} onClick={() => change(e, "cancelled")}>Cancelar</button>
                    </div>
                    {paying===e.id&&<form className="nf-edit" onSubmit={event=>{event.preventDefault();const f=new FormData(event.currentTarget);change(e,"posted",e.notes===cash?(f.get("payAccount")==="unassigned"?null:String(f.get("payAccount"))):null,String(f.get("paidDate")));}}>
                      <label>Data de realização<input name="paidDate" type="date" max={today} defaultValue={today} required/></label>
                      {e.notes===cash&&<label>Em qual conta?<select name="payAccount" required defaultValue={e.account_id??(accounts.length===0?"unassigned":"")}><option value="" disabled>Selecione a conta</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}<option value="unassigned">Outra conta / sem vínculo</option></select></label>}
                      <button disabled={busy}>Confirmar baixa</button><button type="button" onClick={()=>setPaying(null)}>Voltar</button>
                    </form>}
                    {editor(e)}
                  </article>
                ))}
              </section>
              <details>
                <summary>Realizados ({done?.length})</summary>
                {done?.map((e) => (
                  <article key={e.id}>
                    <div>
                      {br(e.paid_on??e.due_on)} · {e.description}
                      <b>
                        {e.kind === "expense" ? "−" : "+"}
                        {reais(e.amount_cents)}
                      </b>
                    </div>
                    <button disabled={busy} onClick={() => edit(editing===e.id?null:e.id)}>Editar</button>
                    <button disabled={busy} onClick={() => change(e, "planned")}>Reabrir</button>
                    {editor(e)}
                  </article>
                ))}
              </details>
            </>
          )}
        </>
      )}
    </>
  );
}
