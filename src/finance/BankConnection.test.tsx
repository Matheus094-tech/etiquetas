import { render, screen, fireEvent } from "@testing-library/react";
import { vi, test, expect, beforeEach } from "vitest";
import { BankConnection } from "./BankConnection";
import { getBankSnapshot } from "../lib/casaApi";
vi.mock("../lib/casaApi",()=>({getBankSnapshot:vi.fn()}));
beforeEach(()=>vi.resetAllMocks());
test("shows setup and owner ID when backend is not configured",async()=>{
  vi.mocked(getBankSnapshot).mockResolvedValue({status:"not_configured"});
  render(<BankConnection ledger="personal-ledger" user="owner"/>);
  expect(await screen.findByText(/Conexão ainda não configurada/)).toBeInTheDocument();
  expect(screen.getByRole("link",{name:"Abrir Pluggy Passport"})).toHaveAttribute("href","https://passport.pluggy.ai/");
});
test("displays real signed balance and switches to access warning on refresh",async()=>{
  vi.mocked(getBankSnapshot).mockResolvedValueOnce({status:"connected",bankUpdatedAt:"2026-12-30T10:00:00Z",accounts:[{id:"id",name:"Corrente",subtype:null,balanceCents:-109003,updatedAt:null}]}).mockResolvedValueOnce({status:"forbidden"});
  render(<BankConnection ledger="personal-ledger" user="owner"/>);
  expect(await screen.findByText("Corrente")).toBeInTheDocument();
  expect(screen.getByText(/1\.090,03/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Consultar"}));
  expect(await screen.findByText(/reservada à conta pessoal/)).toBeInTheDocument();
  expect(screen.queryByText("Corrente")).not.toBeInTheDocument();
});
