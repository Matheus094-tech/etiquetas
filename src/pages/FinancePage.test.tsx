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
  await screen.findByText("Adicionar à Casa");
  const select = screen.getByLabelText("Visibilidade") as HTMLSelectElement;
  expect(select.options.length).toBe(2);
  expect(select.value).toBe("s");
  fireEvent.change(select, { target: { value: "p" } });
  await screen.findByText("Saldo líquido registrado");
  fireEvent.click(screen.getByText("Agenda"));
  await screen.findByText("Adicionar ao pessoal");
  fireEvent.change(select, { target: { value: "s" } });
  await screen.findByText("Saldo líquido registrado");
  fireEvent.click(screen.getByText("Agenda"));
  await screen.findByText("Adicionar à Casa");
  fireEvent.change(screen.getByLabelText("Descrição"), {
    target: { value: "Energia" },
  });
  fireEvent.change(screen.getByLabelText("Valor por mês (R$)"), {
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
  await screen.findByText("Adicionar ao pessoal");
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
