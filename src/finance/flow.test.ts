import { expect, test } from "vitest";
import { flow, cash, food, cents, monthDate, type Entry } from "./flow";
const base: Entry = {
  id: "a",
  description: "A",
  notes: cash,
  due_on: "2027-02-07",
  amount_cents: 50000,
  kind: "expense",
  status: "planned",
};
const start = "2027-02-01",
  end = "2027-02-28";
test("a entrada do fim do mês não cobre o início", () => {
  const p = flow(
    [
      base,
      {
        ...base,
        id: "b",
        kind: "income",
        due_on: "2027-02-27",
        amount_cents: 90000,
      },
    ],
    start,
    end,
  );
  expect([p.current, p.low, p.day, p.balance]).toEqual([
    0,
    -50000,
    "2027-02-07",
    40000,
  ]);
});
test("baixa única", () => {
  const p = flow([{ ...base, status: "posted" }], start, end);
  expect([p.current, p.balance, p.rows.length]).toEqual([-50000, -50000, 0]);
});
test("separa benefício, cancelado e futuro", () => {
  expect(
    flow(
      [
        { ...base, notes: food },
        { ...base, status: "cancelled" },
        { ...base, due_on: "2027-03-01" },
      ],
      start,
      end,
    ).balance,
  ).toBe(0);
});
test("parcela no fim de mês sem deslocar as próximas", () => {
  expect([1, 2].map((i) => monthDate("2027-01-31", i))).toEqual([
    "2027-02-28",
    "2027-03-31",
  ]);
});
test("96 parcelas em centavos", () => {
  expect(monthDate("2027-01-30", 95)).toBe("2034-12-30");
  expect(cents("123,45") * 96).toBe(1185120);
  expect(() => cents("1.000,00")).toThrow();
});
import { parsePlan, byMonth } from "./flow";
test("importação não aceita duplicatas, conta externa ou baixa futura", () => {
  const ok = {
    ...base,
    id: "00000000-0000-4000-8000-000000000001",
    ledger_id: "outro",
  };
  const parse = (x: unknown[]) => parsePlan(JSON.stringify(x), start);
  expect(parse([ok])[0]).not.toHaveProperty("ledger_id");
  expect(() => parse([ok, ok])).toThrow();
  expect(() => parse([{ ...ok, status: "posted" }])).toThrow();
  expect(() => parse([{ ...ok, due_on: "2027-02-30" }])).toThrow();
});
test("saída antes da entrada no mesmo dia e atrasos só no primeiro mês", () => {
  const p = flow(
    [
      base,
      { ...base, due_on: "2027-01-10" },
      { ...base, kind: "income", amount_cents: 200000 },
    ],
    start,
    "2027-03-31",
  );
  const months = byMonth(p, start, "2027-03-31");
  expect(months.map((m) => [m.min, m.balance])).toEqual([
    [-100000, 100000],
    [100000, 100000],
  ]);
});
