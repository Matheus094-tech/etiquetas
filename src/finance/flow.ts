export type Entry = {
  id: string;
  account_id?: string | null;
  destination_account_id?: string | null;
  paid_on?: string | null;
  occurred_on?: string;
  due_on: string;
  description: string;
  amount_cents: number;
  kind: "income" | "expense" | "transfer";
  status: "planned" | "posted" | "cancelled";
  notes: string;
};
export const cash = "nexo.cash.v1";
export const food = "nexo.food.v1";

export function monthDate(date: string, offset: number) {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + offset, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + offset, Math.min(d, last)))
    .toISOString()
    .slice(0, 10);
}

export function cents(input: string) {
  if (!/^\d{1,9}([,.]\d{1,2})?$/.test(input.trim()))
    throw Error("Informe um valor positivo sem separador de milhar.");
  const n = Math.round(Number(input.replace(",", ".")) * 100);
  if (!n) throw Error("Valor zerado.");
  return n;
}

export function flow(data: Entry[], today: string, end: string, book = cash) {
  const active = data.filter(
    (e) => e.notes === book && e.status !== "cancelled" && e.kind !== "transfer",
  );
  const signed = (e: Entry) =>
    Number(e.amount_cents) * (e.kind === "income" ? 1 : -1);
  const current = active
    .filter((e) => e.status === "posted")
    .reduce((s, e) => s + signed(e), 0);
  const pending = active
    .filter((e) => e.status === "planned" && e.due_on <= end)
    .sort((a, b) => a.due_on.localeCompare(b.due_on) || signed(a) - signed(b));
  let balance = current,
    low = current,
    day = today;
  const rows = pending.map((e) => {
    balance += signed(e);
    if (balance < low) {
      low = balance;
      day = e.due_on < today ? today : e.due_on;
    }
    return { ...e, balance };
  });
  return { current, low, day, rows, balance };
}

export const cardForecast = "Previsão cartão · ";
export const isCardForecast = (e: Entry) => e.kind === "expense" && e.description.startsWith(cardForecast);
export const invoice = "Fatura · ";
export const loan = "Parcela · ";
export const format = (n: number) =>
  (n / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const dateBR = (d: string) => d.split("-").reverse().join("/");
export function parsePlan(raw: string, today: string): Entry[] {
  const list: unknown = JSON.parse(raw);
  if (!Array.isArray(list) || !list.length || list.length > 800) throw Error();
  const seen = new Set();
  return list.map((row) => {
    if (!row || typeof row !== "object") throw Error();
    const { id, kind, status, description, due_on, amount_cents, notes } = row;
    if (
      typeof id !== "string" ||
      !/^([a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12})$/.test(id) ||
      seen.has(id) ||
      !["income", "expense"].includes(kind) ||
      !["planned", "posted"].includes(status) ||
      ![cash, food].includes(notes) ||
      typeof description !== "string" ||
      !description.trim() ||
      description.length > 190 ||
      typeof due_on !== "string" ||
      !/^20\d\d-\d\d-\d\d$/.test(due_on) ||
      monthDate(due_on, 0) !== due_on ||
      (status === "posted" && (due_on > today || description.startsWith(cardForecast))) ||
      !Number.isSafeInteger(amount_cents) ||
      amount_cents <= 0 ||
      amount_cents > 99999999999
    )
      throw Error();
    seen.add(id);
    return { id, kind, status, description, due_on, amount_cents, notes };
  });
}
export function byMonth(
  p: ReturnType<typeof flow>,
  today: string,
  end: string,
) {
  const months = [];
  let balance = p.current,
    index = 0;
  for (let d = today.slice(0, 7) + "-01"; d <= end; d = monthDate(d, 1)) {
    const key = d.slice(0, 7);
    let income = 0,
      expense = 0,
      min = balance;
    while (index < p.rows.length && p.rows[index].due_on.slice(0, 7) <= key) {
      const e = p.rows[index++];
      if (e.kind === "income") income += Number(e.amount_cents);
      else expense += Number(e.amount_cents);
      balance = e.balance;
      min = Math.min(min, balance);
    }
    months.push({ key, income, expense, min, balance });
  }
  return months;
}

