// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { InventoryPage } from "./InventoryPage";
import { changeStock, createProduct, type InventoryItem } from "../lib/casaApi";
import { useInventory } from "../hooks/useInventory";
vi.mock("../app/CasaProviders", () => ({ useHouse: () => ({ house: { id: "h" } }) }));
vi.mock("../hooks/useInventory", () => ({ useInventory: vi.fn() }));
vi.mock("../lib/casaApi", () => ({ changeStock: vi.fn(), createProduct: vi.fn(), uploadProductPhoto: vi.fn() }));
const lot = (id: string, product_id: string, quantity: number, location_id = "l") => ({ id, product_id, house_id: "h", quantity, location_id, expires_on: null, purchased_on: null });
const product = (id: string, name: string, category: string, total: number, reorder_at: number): InventoryItem => ({
  id, house_id: "h", name, category, total, reorder_at, brand: null, barcode: null,
  package_description: null, photo_path: null, notes: null, lots: [lot(id+"a", id, total)]
});
const reload = vi.fn().mockResolvedValue(undefined);
const cafe = {...product("c", "Café", "Alimentos", 5, 1), brand:"Pilão", lots:[lot("ca","c",2),lot("cb","c",3,"p")]};
const items = [cafe, product("a","Arroz","Alimentos",1,2),product("d","Detergente","Limpeza",0,1)];
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useInventory).mockReturnValue({ items, locations:[{id:"l",house_id:"h",name:"Armário",kind:"cabinet",parent_id:null},{id:"p",house_id:"h",name:"Despensa",kind:"cabinet",parent_id:null}],photoUrls:{},loading:false,error:"",reload });
  vi.mocked(changeStock).mockResolvedValue(1);
  vi.mocked(createProduct).mockResolvedValue({product:items[0],lot:items[0].lots[0]});
});
afterEach(cleanup);
describe("estoque para consulta de compras", () => {
  it("mostra quantidade e status sem abrir o produto e busca sem acento", () => {
    render(<InventoryPage />);
    expect(screen.getByRole("button",{name:"Café, 5 unidades, Em casa"})).toBeTruthy();
    expect(screen.getByRole("button",{name:"Arroz, 1 unidades, Acabando"})).toBeTruthy();
    expect(screen.getByRole("button",{name:"Detergente, 0 unidades, Sem estoque"})).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox"),{target:{value:"cafe pilao"}});
    expect(screen.getByRole("button",{name:"Café, 5 unidades, Em casa"})).toBeTruthy();
    expect(screen.queryByRole("button",{name:/Arroz,/})).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"),{target:{value:"despensa"}});
    expect(screen.getByRole("button",{name:/Café,/})).toBeTruthy();
  });
  it("combina categoria e disponibilidade e limpa filtros", () => {
    render(<InventoryPage />);
    fireEvent.click(screen.getByRole("button",{name:"1 Sem estoque"}));
    expect(screen.getByRole("button",{name:/Detergente,/})).toBeTruthy();
    expect(screen.queryByRole("button",{name:/Café,/})).toBeNull();
    fireEvent.change(screen.getByLabelText("Categoria do estoque"),{target:{value:"Alimentos"}});
    expect(screen.getByText("Nenhum produto encontrado")).toBeTruthy();
    fireEvent.click(screen.getByText("Limpar filtros"));
    expect(screen.getByRole("button",{name:/Café,/})).toBeTruthy();
  });
  it("permite cadastrar rapidamente e impede duplicatas", async () => {
    render(<InventoryPage />);
    fireEvent.click(screen.getByRole("button",{name:"Produto"}));
    fireEvent.change(screen.getByLabelText("Nome do produto"),{target:{value:"Arroz"}});
    fireEvent.click(screen.getByText("Salvar produto"));
    expect(screen.getByRole("alert").textContent).toContain("já está cadastrado");
    expect(createProduct).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Nome do produto"),{target:{value:"Feijão"}});
    fireEvent.change(screen.getByLabelText("Quantidade (un.)"),{target:{value:"3"}});
    fireEvent.click(screen.getByText("Salvar produto"));
    await waitFor(() => expect(createProduct).toHaveBeenCalledWith(expect.objectContaining({name:"Feijão",quantity:3,houseId:"h"})));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
  it("seleciona lote e registra consumo sem permitir sair com estoque negativo", async () => {
    render(<InventoryPage />);
    fireEvent.click(screen.getByRole("button",{name:/Café,/}));
    fireEvent.click(screen.getByRole("button",{name:"Consumir"}));
    fireEvent.change(screen.getByLabelText("Local / lote"),{target:{value:"cb"}});
    fireEvent.change(screen.getByLabelText("Quantidade da movimentação"),{target:{value:"4"}});
    expect((screen.getByRole("button",{name:"Registrar consumo"}) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Quantidade da movimentação"),{target:{value:"2"}});
    fireEvent.click(screen.getByRole("button",{name:"Registrar consumo"}));
    await waitFor(() => expect(changeStock).toHaveBeenCalledWith("cb",-2,"consumo"));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("quantidade atualizada"));
  });
});
