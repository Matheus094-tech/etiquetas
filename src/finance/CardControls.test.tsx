// @vitest-environment jsdom
import {afterEach,expect,test,vi} from "vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {CardPurchaseForm,RefundForm,InvoiceForm} from "./CardPurchases";
import {SettlementForm} from "./QuickActions";
import {cardLimit,type CreditCard} from "./cards";
import {cash,type Entry} from "./flow";
import type {Account} from "./accounts";
afterEach(cleanup);
const card:CreditCard={id:"c",kind:"credit_card",name:"Cartão teste",closing_day:20,due_day:7,credit_limit_cents:100000};
const bill:Entry={id:"f",description:"Fatura · Cartão teste",kind:"expense",status:"planned",notes:cash,due_on:"2027-02-07",amount_cents:50000};
const account:Account={id:"a",name:"Banco teste",kind:"bank",initial_balance_cents:100000,overdraft_limit_cents:null,balance_checked_on:null};
test("limite negativo permanece visível, não é confundido com saldo",()=>{
 expect(cardLimit(card,120000)).toEqual({limit:100000,committed:120000,available:-20000});
 expect(cardLimit({...card,credit_limit_cents:null},120000)).toBeNull();
});
test("pagamento parcial mostra restante e só confirma valor informado",()=>{
 const save=vi.fn();
 render(<SettlementForm entry={bill} accounts={[account]} data={[bill]} today="2027-01-01" busy={false} error="" onSave={save} partial/>);
 fireEvent.change(screen.getByLabelText("Valor pago (R$)"),{target:{value:"200"}});
 expect(screen.getByText(/300,00/)).toBeTruthy();
 fireEvent.click(screen.getByText("Confirmar baixa"));
 expect(save).toHaveBeenCalledWith("a","2027-01-01",20000);
 fireEvent.change(screen.getByLabelText("Valor pago (R$)"),{target:{value:"501"}});
 expect((screen.getByText("Confirmar baixa") as HTMLButtonElement).disabled).toBe(true);
});
test("estorno de fatura tem valor limitado ao saldo pendente",()=>{
 const save=vi.fn();
 render(<RefundForm data={[bill]} selected={card.name} today="2027-01-01" busy={false} error="" onSave={save}/>);
 fireEvent.change(screen.getByLabelText("Motivo"),{target:{value:"Devolução"}});
 fireEvent.change(screen.getByLabelText("Valor do estorno (R$)"),{target:{value:"501"}});
 expect((screen.getByText("Registrar estorno") as HTMLButtonElement).disabled).toBe(true);
 fireEvent.change(screen.getByLabelText("Valor do estorno (R$)"),{target:{value:"120"}});
 fireEvent.click(screen.getByText("Registrar estorno"));
 expect(save).toHaveBeenCalledWith(bill,12000,"2027-01-01","Devolução");
});
test("simulação parcelada não grava lançamentos",()=>{
 const save=vi.fn();
 render(<CardPurchaseForm data={[bill]} cards={[card]} today="2027-01-01" selected={card.name} busy={false} error="" onSave={save} simulate/>);
 fireEvent.change(screen.getByLabelText("Descrição"),{target:{value:"Teste"}});
 fireEvent.click(screen.getByText("Parcelado"));
 fireEvent.change(screen.getByLabelText("Valor total da compra (R$)"),{target:{value:"600"}});
 expect(screen.getByText("Menor saldo com compra")).toBeTruthy();
 expect(screen.queryByText("Registrar compra no cartão")).toBeNull();
 expect(save).not.toHaveBeenCalled();
});

test("conciliação reduz pendência e exige confirmação das previsões selecionadas",()=>{
 const save=vi.fn(),legacy=vi.fn();
 const forecast:Entry={...bill,id:"p",description:"Previsão cartão · Combustível",due_on:"2027-02-01",amount_cents:10000};
 const other:Entry={...forecast,id:"other",due_on:"2027-03-01"};
 render(<InvoiceForm data={[bill,forecast,other]} cards={[card]} today="2027-01-01" selected={card.name} busy={false} error="" onSave={legacy} advanced onReconcile={save}/>);
 fireEvent.change(screen.getByLabelText("Valor restante a pagar no banco (R$)"),{target:{value:"400"}});
 expect((screen.getByText("Confirmar conciliação") as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByLabelText(/Combustível/));
 fireEvent.click(screen.getByLabelText(/Conferi o valor/));
 fireEvent.click(screen.getByText("Confirmar conciliação"));
 expect(save).toHaveBeenCalledWith(card.name,bill.due_on,40000,50000,[forecast]);
 expect(legacy).not.toHaveBeenCalled();
});
