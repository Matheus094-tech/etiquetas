import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { PasswordGate } from "./PasswordGate";
import { getPasswordAccessState, changePassword } from "../lib/casaApi";
const signOut = vi.fn();
vi.mock("./CasaProviders",()=>({useAuth:()=>({session:{access_token:"jwt",user:{id:"test",email:"matheus@users.casa-nexo.example"}},signOut})}));
vi.mock("../lib/casaApi",()=>({getPasswordAccessState:vi.fn(),changePassword:vi.fn()}));
vi.mock("./AppShell",()=>({NexoBrand:()=> <span>Casa MS</span>,NexoIcon:()=>null}));
function entry(){render(<MemoryRouter initialEntries={["/financas"]}><Routes><Route element={<PasswordGate/>}><Route path="/financas" element={<div>Dados privados</div>}/></Route><Route path="/login" element={<div>Login</div>}/></Routes></MemoryRouter>);}
beforeEach(()=>vi.resetAllMocks());
afterEach(cleanup);
describe("primeiro acesso",()=>{
 it("não renderiza a casa enquanto a verificação está pendente ou a troca é necessária",async()=>{
   vi.mocked(getPasswordAccessState).mockResolvedValue("change_required");
   entry();
   expect(screen.queryByText("Dados privados")).toBeNull();
   await screen.findByRole("heading",{name:"Crie sua nova senha"});
   expect(screen.queryByText("Dados privados")).toBeNull();
   fireEvent.change(screen.getByLabelText("Senha provisória"),{target:{value:"temporary1234"}});
   fireEvent.change(screen.getByLabelText("Nova senha",{exact:true}),{target:{value:"temporary1234"}});
   fireEvent.change(screen.getByLabelText("Confirme a nova senha"),{target:{value:"temporary1234"}});
   fireEvent.click(screen.getByRole("button",{name:"Salvar nova senha"}));
   await screen.findByRole("alert");
   expect(changePassword).not.toHaveBeenCalled();
   fireEvent.change(screen.getByLabelText("Nova senha",{exact:true}),{target:{value:"Ab3!xyzQ9"}});
   fireEvent.change(screen.getByLabelText("Confirme a nova senha"),{target:{value:"Ab3!xyzQ9"}});
   fireEvent.submit(screen.getByRole("button",{name:"Salvar nova senha"}).closest("form")!);
   await screen.findByText("Escolha uma senha de 10 a 128 caracteres.");
   expect(changePassword).not.toHaveBeenCalled();
   fireEvent.change(screen.getByLabelText("Nova senha",{exact:true}),{target:{value:"Ab3!xyzQ90"}});
   fireEvent.change(screen.getByLabelText("Confirme a nova senha"),{target:{value:"Ab3!xyzQ90"}});
   vi.mocked(changePassword).mockResolvedValue(undefined);
   fireEvent.click(screen.getByRole("button",{name:"Salvar nova senha"}));
   await waitFor(()=>expect(changePassword).toHaveBeenCalledWith("temporary1234","Ab3!xyzQ90"));
   await screen.findByText("Login");
 });
 it("libera a casa somente quando o servidor confirma",async()=>{
   vi.mocked(getPasswordAccessState).mockResolvedValue("ready"); entry();
   await screen.findByText("Dados privados");
 });
 it("falha fechada em erro de rede e verifica novamente",async()=>{
   vi.mocked(getPasswordAccessState).mockRejectedValueOnce(Error("offline")).mockRejectedValueOnce(Error("offline")).mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce("ready"); entry();
   await screen.findByText("Não foi possível verificar sua conta",{}, {timeout:2500});
   expect(screen.queryByText("Dados privados")).toBeNull();
   fireEvent.click(screen.getByRole("button",{name:"Tentar novamente"}));
   await screen.findByText("Dados privados");
 });
 it("recupera uma falha transitória sem exigir outro login",async()=>{
   vi.mocked(getPasswordAccessState).mockRejectedValueOnce(Error("temporary")).mockResolvedValueOnce("ready");
   entry();
   expect(screen.queryByText("Dados privados")).toBeNull();
   await screen.findByText("Dados privados");
   expect(getPasswordAccessState).toHaveBeenCalledTimes(2);
   expect(signOut).not.toHaveBeenCalled();
 });
 it("exige nova autenticação para token anterior",async()=>{
   vi.mocked(getPasswordAccessState).mockResolvedValue("reauth_required"); entry();
   await screen.findByText("Entre novamente");
   expect(screen.queryByText("Dados privados")).toBeNull();
 });
});
