import { useState } from "react";
import {
  format as money,
  dateBR,
  flow,
  byMonth,
  cents,
  monthDate,
  cash,
  loan,
  parsePlan,
  type Entry,
} from "./flow";

type Projection = ReturnType<typeof flow>;
export function Overview({
  p,
  today,
  end,
  benefits,
}: {
  p: Projection;
  today: string;
  end: string;
  benefits: boolean;
}) {
  const next = p.rows.findIndex(
    (e) => e.kind === "income" && e.due_on >= today,
  );
  const before = Math.min(
    p.current,
    ...p.rows.slice(0, next < 0 ? undefined : next).map((e) => e.balance),
  );
  const [limit, set] = useState("");
  const credit = Number(limit.replace(",", ".")) || 0;
  const gap = Math.max(0, -p.low);
  const income = p.rows.filter(r => r.kind === "income").reduce((sum,r) => sum + Number(r.amount_cents),0);
  const expense = p.rows.filter(r => r.kind === "expense").reduce((sum,r) => sum + Number(r.amount_cents),0);
  const totalMovement = income + expense;
  return (
    <>
      <section className="nf-hero">
        <div className="nf-hero-balance">
          <small>
            {benefits ? "Benefícios disponíveis" : "Saldo registrado"}
          </small>
          <strong>{money(p.current)}</strong>
          <span>
            {next < 0
              ? "Sem nova entrada até " + dateBR(end)
              : "Próxima entrada em " + dateBR(p.rows[next].due_on)}
          </span>
        </div>
        <div className="nf-hero-margin">
          <small>
            {before < 0 ? "Falta cobrir" : "Margem até a próxima entrada"}
          </small>
          <strong>{money(Math.abs(before))}</strong>
          <span>Considerando os lançamentos no período</span>
        </div>
      </section>
      <div className="nf-movement">
        <div className="nf-movement-labels">
          <div><span className="nf-movement-dot nf-movement-dot-in"/> Entradas previstas <strong>{money(income)}</strong></div>
          <div><span className="nf-movement-dot nf-movement-dot-out"/> Saídas previstas <strong>{money(expense)}</strong></div>
        </div>
        <div className="nf-movement-track" aria-label="Proporção de entradas e saídas previstas">
          {totalMovement > 0 && <><span style={{width: 100 * income / totalMovement + "%"}}/><span style={{width: 100 * expense / totalMovement + "%"}}/></>}
        </div>
      </div>
      <div className="nf-grid">
        <div>
          Menor saldo · {dateBR(p.day)}
          <strong className={gap ? "neg" : ""}>{money(p.low)}</strong>
        </div>
        <div>
          Saldo em {dateBR(end)}
          <strong className={p.balance < 0 ? "neg" : ""}>
            {money(p.balance)}
          </strong>
        </div>
        {benefits ? (
          <div>
            Por dia até o fim do mês
            <strong>
              {money(
                Math.floor(
                  Math.max(0, p.current) /
                    (new Date(
                      Date.UTC(+today.slice(0, 4), +today.slice(5, 7), 0),
                    ).getUTCDate() -
                      Number(today.slice(-2)) +
                      1),
                ),
              )}
            </strong>
          </div>
        ) : (
          <div>
            <label>
              Limite do LIS · simulação
              <input
                placeholder="0,00"
                value={limit}
                inputMode="decimal"
                onChange={(e) => set(e.target.value)}
              />
            </label>
          </div>
        )}
      </div>
      {gap > 0 && (
        <p className="nf-alert">
          Déficit máximo de {money(gap)} em {dateBR(p.day)}.{" "}
          {!benefits &&
            credit > 0 &&
            "Além do limite informado, faltariam " +
              money(Math.max(0, gap - Math.round(credit * 100))) +
              ". Juros não incluídos."}
        </p>
      )}
    </>
  );
}

export function Months({
  p,
  today,
  end,
}: {
  p: Projection;
  today: string;
  end: string;
}) {
  const rows = byMonth(p, today, end);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.income, r.expense)));
  return (
    <>
      <section className="nf-months">
      <div className="nf-subheading"><div><h3>Fluxo por mês</h3><p>Entradas e saídas pendentes. O primeiro mês inclui atrasos.</p></div></div>
      {rows.map((r) => (
        <article key={r.key} className="nf-month">
          <div className="nf-bar">
            <b>{r.key.split("-").reverse().join("/")}</b>
            <span>
              + {money(r.income)} · − {money(r.expense)}
            </span>
            <i style={{ width: (r.income / max) * 100 + "%" }} />
            <i style={{ width: (r.expense / max) * 100 + "%" }} />
          </div>
          <div>
            Mínimo <b className={r.min < 0 ? "neg" : ""}>{money(r.min)}</b>
          </div>
          <div>
            Final <b className={r.balance < 0 ? "neg" : ""}>{money(r.balance)}</b>
          </div>
        </article>
      ))}
      </section>
    </>
  );
}

export function Simulator({
  data,
  today,
  end,
  save,
  busy,
}: {
  data: Entry[];
  today: string;
  end: string;
  save: (rows: Entry[]) => void;
  busy: boolean;
}) {
  const [rows, set] = useState<Entry[]>([]);
  const [err, error] = useState("");

  const p = flow([...data, ...rows], today, end);
  const total = rows.slice(1).reduce((n, r) => n + r.amount_cents, 0);
  return (
    <>
      <h3>Simular um empréstimo</h3>
      <p>
        O cenário só entra na agenda quando você confirmar a liberação. Use a
        prestação contratada, sem repetir descontos já feitos em folha.
      </p>
      <form
        onChange={() => set([])}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          try {
            const date = String(f.get("credit")),
              first = String(f.get("first")),
              n = Number(f.get("n"));
            if (first < date) throw Error();
            const name = String(f.get("name")).trim();
            if (
              !name ||
              data.some(
                (e) =>
                  e.status === "planned" &&
                  e.description.startsWith(loan + name + " · "),
              )
            )
              throw Error();
            set(
              Array.from({ length: n + 1 }, (_, i) => ({
                id: crypto.randomUUID(),
                description: i
                  ? loan + name + " · " + i + "/" + n
                  : "Crédito · " + name,
                amount_cents: cents(String(f.get(i ? "payment" : "amount"))),
                notes: cash,
                kind: i ? "expense" : "income",
                status: "planned",
                due_on: i ? monthDate(first, i - 1) : date,
              })),
            );
            error("");
          } catch {
            error("Confira valores, datas e se o nome do contrato é único.");
          }
        }}
      >
        <label>
          Contrato
          <input required name="name" maxLength={120} />
        </label>
        <label>
          Crédito líquido
          <input required name="amount" inputMode="decimal" />
        </label>
        <label>
          Liberação
          <input required name="credit" type="date" defaultValue={today} />
        </label>
        <label>
          Prestação
          <input required name="payment" inputMode="decimal" />
        </label>
        <label>
          Quantidade
          <input required type="number" name="n" min="1" max="480" />
        </label>
        <label>
          Primeira parcela
          <input
            required
            type="date"
            name="first"
            defaultValue={monthDate(today, 1)}
          />
        </label>
        <button>Calcular cenário</button>
      </form>
      {err && <p role="alert">{err}</p>}
      {rows.length > 0 && (
        <section>
          <p>
            Total das parcelas <b>{money(total)}</b> · custo sobre o crédito{" "}
            {money(total - rows[0].amount_cents)} · última em{" "}
            {dateBR(rows[rows.length - 1].due_on)}
          </p>
          <p>
            Até {dateBR(end)}, o menor saldo muda de{" "}
            {money(flow(data, today, end).low)} para <b>{money(p.low)}</b>.
            Saldo final de {money(p.balance)}.
          </p>
          <button
            disabled={busy || rows[0].due_on > today}
            onClick={() => {
              if (
                window.confirm(
                  "O dinheiro já entrou e ainda não consta no saldo? Registrar crédito e parcelas neste livro?",
                )
              )
                save([{ ...rows[0], status: "posted" }, ...rows.slice(1)]);
            }}
          >
            Confirmar crédito já recebido
          </button>
        </section>
      )}
      <h3>Parcelas pendentes · todos os prazos</h3>
      {Array.from(
        new Set(
          data
            .filter(
              (e) =>
                e.notes === cash &&
                e.status === "planned" &&
                e.description.startsWith(loan),
            )
            .map((e) => e.description.split(" · ").slice(0, -1).join(" · ")),
        ),
      ).map((name) => {
        const open = data.filter(
          (e) =>
            e.notes === cash &&
            e.status === "planned" &&
            e.description.split(" · ").slice(0, -1).join(" · ") === name,
        );
        const sum = open.reduce((s, e) => s + Number(e.amount_cents), 0);
        return (
          <article key={name}>
            <div>
              {name} · {open.length} restantes<b>{money(sum)} em parcelas</b>
            </div>
            <Payoff total={sum} />
          </article>
        );
      })}
    </>
  );
}

export function ImportPlan({
  data,
  save,
  busy,
  shared,
}: {
  data: Entry[];
  save: (rows: Entry[]) => void;
  busy: boolean;
  shared: boolean;
}) {
  const [list, set] = useState<Entry[]>([]);
  const [message, show] = useState("");
  const dates = list.map(r => r.due_on).sort();
  const total = (book: string, kind: string) => list.filter(r => r.notes === book && r.kind === kind).reduce((n,r) => n + r.amount_cents, 0);
  return (
    <details>
      <summary>Importar plano do Casa Nexo</summary>
      <p>
        Arquivo JSON privado. Confira o destino e os valores antes de confirmar.
        Itens com o mesmo identificador são ignorados.
      </p>
      <input
        type="file"
        accept=".json"
        aria-label="Plano JSON"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          set([]);
          show("");
          if (!file) return;
          try {
            if (file.size > 1000000) throw Error();
            const items = parsePlan(
              await file.text(),
              new Intl.DateTimeFormat("sv-SE", {
                timeZone: "America/Sao_Paulo",
              }).format(new Date()),
            );
            const filtered = items.filter(
              (r) => !data.some((x) => x.id === r.id),
            );
            set(filtered);
            show(
              filtered.length +
                " novos · " +
                (items.length - filtered.length) +
                " já cadastrados",
            );
          } catch {
            show("Arquivo inválido. Nada foi enviado.");
          }
        }}
      />
      <p>{message}</p>
      {!!list.length && (
        <>
          <p><strong>{dateBR(dates[0])} a {dateBR(dates[dates.length-1])}</strong> · {list.filter(r=>r.status==="planned").length} previstos e {list.filter(r=>r.status==="posted").length} realizados.</p>
          <div className="nf-grid">
            {[cash, "nexo.food.v1"].map(book=><div key={book}>{book===cash?"Dinheiro":"VA/VR"}<strong>+ {money(total(book,"income"))}</strong><span>− {money(total(book,"expense"))}</span></div>)}
          </div>
          <p className="nf-coverage">Confira o saldo inicial, as estimativas e possíveis duplicidades antes de importar. Nenhum empréstimo solicitado deve ser tratado como recebido sem confirmação.</p>
          <div className="nf-preview">
            {list.map((r) => (
              <article key={r.id}>
                {dateBR(r.due_on)} · {r.notes === cash ? "Dinheiro" : "VA/VR"} ·{" "}
                {r.description} ·{" "}
                {r.status === "posted" ? "realizado" : "previsto"}{" "}
                <b>
                  {r.kind === "expense" ? "−" : "+"}
                  {money(r.amount_cents)}
                </b>
              </article>
            ))}
          </div>
          <button
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  shared
                    ? "Todos os moradores verão estes dados. Confirmar?"
                    : "Importar no livro pessoal?",
                )
              )
                save(list);
            }}
          >
            Importar {shared ? "na Casa" : "no pessoal"}
          </button>
        </>
      )}
    </details>
  );
}

function Payoff({ total }: { total: number }) {
  const [value, set] = useState("");
  let quote = 0;
  try {
    quote = cents(value);
  } catch {
    quote = 0;
  }
  return (
    <label>
      Quitação cotada pelo banco
      <input
        placeholder="0,00"
        inputMode="decimal"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
      {value &&
        (quote
          ? "Economia nominal de " + money(total - quote)
          : "Confira o valor da cotação.")}
    </label>
  );
}
