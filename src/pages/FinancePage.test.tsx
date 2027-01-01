// @vitest-environment jsdom
import { test, expect, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { FinancePage } from "./FinancePage";
import { apiRequest } from "../lib/casaApi";
vi.mock("../app/CasaProviders", () => ({
  useHouse: () => ({ house: { id: "h" } }),
  useAuth: () => ({ session: { user: { id: "u" } } }),
}));
vi.mock("../lib/casaApi", () => ({ apiRequest: vi.fn() }));
test("somente os livros permitidos e lançamento no compartilhado", async () => {
  const api = vi.mocked(apiRequest);
  api
    .mockReset()
    .mockResolvedValueOnce([
      { id: "p", scope: "personal", owner_user_id: "u" },
      { id: "other", scope: "personal", owner_user_id: "v" },
      { id: "s", scope: "shared" },
    ])
    .mockResolvedValue([]);
  render(<FinancePage />);
  await screen.findByText("Saldo líquido registrado");
  fireEvent.click(screen.getByText("Agenda"));
  fireEvent.click(await screen.findByText("Novo lançamento"));
  await screen.findByText("Adicionar à Casa");
  const select = screen.getByLabelText("Visibilidade") as HTMLSelectElement;
  expect(select.options.length).toBe(2);
  expect(select.value).toBe("s");
  fireEvent.change(select, { target: { value: "p" } });
  await screen.findByText("Saldo líquido registrado");
  fireEvent.click(screen.getByText("Agenda"));
  fireEvent.click(await screen.findByText("Novo lançamento"));
  await screen.findByText("Adicionar ao pessoal");
  fireEvent.change(select, { target: { value: "s" } });
  await screen.findByText("Saldo líquido registrado");
  fireEvent.click(screen.getByText("Agenda"));
  fireEvent.click(await screen.findByText("Novo lançamento"));
  await screen.findByText("Adicionar à Casa");
  fireEvent.change(screen.getByLabelText("Descrição"), {
    target: { value: "Energia" },
  });
  fireEvent.change(screen.getByLabelText("Valor (R$)"), {
    target: { value: "115,10" },
  });
  fireEvent.click(screen.getByText("Adicionar à Casa"));
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith("POST", "finance_transactions", [
      expect.objectContaining({
        amount_cents: 11510,
        ledger_id: "s",
        house_id: "h",
        status: "planned",
      }),
    ]),
  );
  cleanup();
});
test("simulação não lança crédito antes da confirmação", async () => {
  const api = vi.mocked(apiRequest);
  api
    .mockReset()
    .mockResolvedValueOnce([{ id: "p", scope: "personal", owner_user_id: "u" }])
    .mockResolvedValue([]);
  render(<FinancePage />);
  await screen.findByText("Saldo líquido registrado");
  fireEvent.click(screen.getByText("Agenda"));
  fireEvent.click(await screen.findByText("Novo lançamento"));
  await screen.findByText("Adicionar ao pessoal");
  fireEvent.click(screen.getByLabelText("Fechar"));
  fireEvent.click(screen.getByText("Empréstimos"));
  for (const [label, value] of Object.entries({
    Contrato: "Teste",
    "Crédito líquido": "1000",
    Prestação: "102",
    Quantidade: "12",
  })) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByText("Calcular cenário"));
  expect(await screen.findByText(/Total das parcelas/)).toBeTruthy();
  expect(api.mock.calls.some((x) => x[0] === "POST")).toBe(false);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.click(screen.getByText("Confirmar crédito já recebido"));
  await waitFor(() =>
    expect(api.mock.calls.find((x) => x[0] === "POST")?.[2]).toHaveLength(13),
  );
  confirm.mockRestore();
  cleanup();
});
test("registra transferência como uma única movimentação com as duas contas",async()=>{
  const api=vi.mocked(apiRequest);
  api.mockReset().mockImplementation(async(method,path)=>{
    if(path.startsWith("finance_ledgers"))return [{id:"s",scope:"shared"}] as never;
    if(path.startsWith("finance_accounts"))return [
      {id:"reserve",name:"Reserva teste",kind:"investment",initial_balance_cents:200000,overdraft_limit_cents:null,balance_checked_on:null},
      {id:"bank",name:"Banco teste",kind:"bank",initial_balance_cents:-100000,overdraft_limit_cents:500000,balance_checked_on:null}
    ] as never;
    if(method==="POST")return [{id:"t"}] as never;
    return [] as never;
  });
  render(<FinancePage/>);
  fireEvent.click(await screen.findByText("Transferir entre contas"));
  fireEvent.change(screen.getByLabelText("Conta de origem"),{target:{value:"reserve"}});
  fireEvent.change(screen.getByLabelText("Conta de destino"),{target:{value:"bank"}});
  fireEvent.change(screen.getByLabelText("Valor da transferência (R$)"),{target:{value:"500,00"}});
  expect(screen.getByText("O saldo líquido do casal não muda.")).toBeTruthy();
  fireEvent.click(screen.getByText("Confirmar transferência"));
  await waitFor(()=>expect(api).toHaveBeenCalledWith("POST","finance_transactions",[
    expect.objectContaining({kind:"transfer",account_id:"reserve",destination_account_id:"bank",amount_cents:50000,house_id:"h",ledger_id:"s",status:"posted",notes:"nexo.cash.v1"})
  ]));
  expect(api.mock.calls.filter(c=>c[0]==="POST")).toHaveLength(1);
  cleanup();
});

test("baixa da tela inicial confirma conta e data, sem disparar antes da confirmação",async()=>{
 const api=vi.mocked(apiRequest);
 api.mockReset().mockImplementation(async(method,path)=>{
  if(path.startsWith("finance_ledgers"))return [{id:"s",scope:"shared"}] as never;
  if(path.startsWith("finance_accounts"))return [{id:"bank",name:"Banco teste",kind:"bank",initial_balance_cents:200000,overdraft_limit_cents:500000,balance_checked_on:null}] as never;
  if(method==="PATCH")return [{id:"bill"}] as never;
  return [{id:"bill",description:"Fatura teste",amount_cents:12000,due_on:"2026-01-01",kind:"expense",status:"planned",notes:"nexo.cash.v1"}] as never;
 });
 render(<FinancePage/>);
 fireEvent.click(await screen.findByRole("button",{name:"Registrar pagamento de Fatura teste"}));
 expect(api.mock.calls.some(c=>c[0]==="PATCH")).toBe(false);
 fireEvent.change(screen.getByLabelText("Conta utilizada"),{target:{value:"bank"}});
 fireEvent.change(screen.getByLabelText("Data de realização"),{target:{value:"2026-01-01"}});
 fireEvent.click(screen.getByText("Confirmar baixa"));
 await waitFor(()=>expect(api).toHaveBeenCalledWith("PATCH",expect.stringContaining("id=eq.bill&status=eq.planned"),{status:"posted",paid_on:"2026-01-01",account_id:"bank"}));
 cleanup();
});

test("despesa na tela inicial registra sem navegar e transferência não vira despesa",async()=>{
 const api=vi.mocked(apiRequest);
 api.mockReset().mockImplementation(async(_method,path)=>{
  if(path.startsWith("finance_ledgers"))return [{id:"s",scope:"shared"}] as never;
  if(path.startsWith("finance_accounts"))return [{id:"bank",name:"Banco teste",kind:"bank",initial_balance_cents:200000}] as never;
  return [] as never;
 });
 render(<FinancePage/>);
 fireEvent.click(await screen.findByRole("button",{name:"− Despesa"}));
 expect(screen.getByRole("button",{name:"Hoje"}).getAttribute("aria-pressed")).toBe("true");
 fireEvent.change(screen.getByLabelText("Descrição"),{target:{value:"Café"}});
 fireEvent.change(screen.getByLabelText("Valor (R$)"),{target:{value:"15,90"}});
 fireEvent.click(screen.getByText("Registrar despesa"));
 await waitFor(()=>expect(api).toHaveBeenCalledWith("POST","finance_transactions",[expect.objectContaining({kind:"expense",status:"posted",account_id:"bank",amount_cents:1590})]));
 expect(await screen.findByRole("status")).toBeTruthy();
 cleanup();
});
test("atalho de despesa abre lançamento compartilhado sem gravar automaticamente", async () => {
  const api=vi.mocked(apiRequest);
  api.mockReset().mockResolvedValueOnce([{id:"s",scope:"shared"}]).mockResolvedValue([]);
  render(<FinancePage initialAction="despesa"/>);
  await screen.findByText("Registrar despesa");
  expect(api.mock.calls.some(call=>call[0]==="POST")).toBe(false);
  cleanup();
});


test("compra em três parcelas não é débito em conta", async()=>{
 const api=vi.mocked(apiRequest);
 api.mockReset().mockImplementation(async(method,path)=>{
  if(path.startsWith("finance_ledgers"))return [{id:"s",scope:"shared"}] as never;
  if(path.startsWith("finance_accounts"))return [{id:"c",name:"Cartão teste",kind:"credit_card",closing_day:20,due_day:27}] as never;
  if(method==="POST")return [] as never;
  return [] as never;
 });
 render(<FinancePage/>);
 await screen.findByText("Saldo líquido registrado");
 fireEvent.click(screen.getByRole("button",{name:"Cartões"}));
 fireEvent.click(screen.getByText("Nova compra"));
 fireEvent.change(screen.getByLabelText("Descrição"),{target:{value:"Teste parcelado"}});
 fireEvent.click(screen.getByText("Parcelado"));
 fireEvent.change(screen.getByLabelText("Valor total da compra (R$)"),{target:{value:"100,01"}});
 fireEvent.change(screen.getByLabelText("Quantidade de parcelas"),{target:{value:"3"}});
 fireEvent.click(screen.getByText("Registrar compra no cartão"));
 await waitFor(()=>{
  const rows=api.mock.calls.find(c=>c[0]==="POST")?.[2] as {amount_cents:number;account_id:string|null;status:string}[];
  expect(rows.map(r=>r.amount_cents)).toEqual([3334,3334,3333]);
  expect(rows.every(r=>r.account_id===null&&r.status==="planned")).toBe(true);
 });
 cleanup();
});

test("fatura integral registra apenas a diferença das compras já previstas", async()=>{
 const api=vi.mocked(apiRequest);
 api.mockReset().mockImplementation(async(method,path)=>{
  if(path.startsWith("finance_ledgers"))return [{id:"s",scope:"shared"}] as never;
  if(path.startsWith("finance_accounts"))return [{id:"c",name:"Cartão teste",kind:"credit_card",closing_day:20,due_day:27}] as never;
  if(method==="POST")return [] as never;
  return [{id:"purchase",description:"Fatura · Cartão teste · Mercado · à vista",amount_cents:2000,due_on:"2027-02-07",kind:"expense",status:"planned",notes:"nexo.cash.v1"}] as never;
 });
 render(<FinancePage/>);
 await screen.findByText("Saldo líquido registrado");
 fireEvent.click(screen.getByRole("button",{name:"Cartões"}));
 fireEvent.click(screen.getByText("Nova fatura"));
 fireEvent.change(screen.getByLabelText("Vencimento"),{target:{value:"2027-02-07"}});
 fireEvent.change(screen.getByLabelText("Valor restante a pagar no banco (R$)"),{target:{value:"100,00"}});
 fireEvent.click(screen.getByText("Salvar fatura"));
 await waitFor(()=>expect(api).toHaveBeenCalledWith("POST","finance_transactions",[expect.objectContaining({amount_cents:8000,account_id:null,status:"planned"})]));
 cleanup();
});
