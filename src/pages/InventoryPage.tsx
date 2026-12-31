import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useHouse } from "../app/CasaProviders";
import { useInventory } from "../hooks/useInventory";
import { changeStock, createProduct, uploadProductPhoto, type InventoryItem, type StockLot } from "../lib/casaApi";
import "../styles/casa.css";

const emptyProduct = { name: "", brand: "", category: "", packageDescription: "", reorderAt: 0, quantity: 1, locationId: "", expiresOn: "" };
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");
const categoryOf = (item: InventoryItem) => item.category?.trim() || "Sem categoria";
const stockStatus = (item: InventoryItem) => item.total <= 0 ? "out" : item.total <= Number(item.reorder_at) ? "low" : "in";
const formatQuantity = (quantity: number) => quantity.toLocaleString("pt-BR");
type Filter = "all" | "in" | "low" | "out";
const statusLabels = { in: "Em casa", low: "Acabando", out: "Sem estoque" };
type IconName = "search" | "box" | "refresh" | "close" | "chevron" | "plus";
function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
    box: <><path d="m3 7 9-4 9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4M12 11v10M7.5 5l9 4"/></>,
    refresh: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 8a7.2 7.2 0 0 1 12-2L20 12M4 12l2.5 6a7.2 7.2 0 0 0 12-2"/></>,
    close: <path d="m6 6 12 12M18 6 6 18"/>,
    chevron: <path d="m9 6 6 6-6 6"/>,
    plus: <path d="M12 5v14M5 12h14"/>,
  };
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function StockDialog({ title, close, busy, children }: { title: string; close: () => void; busy: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    document.body.style.overflow = "hidden";
    return () => {
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  return <dialog ref={ref} className="nexo-stock-dialog" aria-label={title}
    onCancel={(event) => { event.preventDefault(); if (!busyRef.current) close(); }}
    onClick={(event) => { if (event.target === event.currentTarget && !busy) close(); }}>
    <div className="nexo-stock-dialog__content">
      <header><h3>{title}</h3><button type="button" className="stock-icon-button" aria-label="Fechar" disabled={busy} onClick={close}><Icon name="close"/></button></header>
      {children}
    </div>
  </dialog>;
}

export function InventoryPage() {
  const { house } = useHouse();
  if (!house) return null;
  return <HouseInventory key={house.id} houseId={house.id} />;
}
function HouseInventory({ houseId }: { houseId: string }) {
  const { items, locations, photoUrls, loading, error: loadError, reload } = useInventory(houseId);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [category, setCategory] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyProduct);
  const [photo, setPhoto] = useState<File | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [lotId, setLotId] = useState("");
  const [movement, setMovement] = useState<"compra" | "consumo" | "descarte">("compra");
  const [amount, setAmount] = useState(1);
  const lock = useRef(false);

  const available = items.filter((item) => item.total > 0).length;
  const low = items.filter((item) => stockStatus(item) === "low").length;
  const out = items.filter((item) => stockStatus(item) === "out").length;
  const categories = [...new Set(items.map(categoryOf))].sort((a,b) => a.localeCompare(b,"pt-BR"));
  const locName = (id: string | null) => locations.find((loc) => loc.id === id)?.name || "Local não informado";
  const places = (item: InventoryItem) => [...new Set(item.lots.filter((lot) => Number(lot.quantity) > 0).map((lot) => locName(lot.location_id)))];
  const terms = normalize(search).split(/\s+/).filter(Boolean);
  const filtered = items.filter((item) => {
    const haystack = normalize([item.name, item.brand, item.package_description, item.category, item.barcode, ...places(item)].filter(Boolean).join(" "));
    return terms.every((term) => haystack.includes(term)) && (!category || categoryOf(item) === category)
      && (filter === "all" || (filter === "in" ? item.total > 0 : stockStatus(item) === filter));
  }).sort((a,b) => a.name.localeCompare(b.name, "pt-BR"));
  const groups = categories.map((name) => ({ name, rows: filtered.filter((item) => categoryOf(item) === name) })).filter((group) => group.rows.length);
  const detail = items.find((item) => item.id === detailId);
  const chosenLot = detail?.lots.find((lot) => lot.id === lotId);
  const stockFilters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "Todos", count: items.length }, { id: "in", label: "Em casa", count: available },
    { id: "low", label: "Acabando", count: low }, { id: "out", label: "Sem estoque", count: out },
  ];
  function begin() { if (lock.current) return false; lock.current = true; setWorking(true); setError(""); setMessage(""); return true; }
  function finish() { lock.current = false; setWorking(false); }
  function openCreate() { setError(""); setMessage(""); setForm(emptyProduct); setPhoto(null); setShowForm(true); }
  function openDetail(item: InventoryItem) {
    setError(""); setMessage(""); setDetailId(item.id); setLotId(item.lots[0]?.id || ""); setMovement("compra"); setAmount(1);
  }
  function closeDialog() { if (!lock.current) { setShowForm(false); setDetailId(null); setError(""); } }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.name.trim()) { setError("Informe o nome do produto."); return; }
    if (!Number.isInteger(form.quantity) || form.quantity < 0 || !Number.isInteger(form.reorderAt) || form.reorderAt < 0) {
      setError("Informe quantidades inteiras não negativas."); return;
    }
    if (items.some((item) => normalize(item.name) === normalize(form.name) && normalize(item.brand ?? "") === normalize(form.brand) && normalize(item.package_description ?? "") === normalize(form.packageDescription))) {
      setError("Este produto já está cadastrado. Abra o produto existente para repor a quantidade."); return;
    }
    if (!begin()) return;
    try {
      const result = await createProduct({ houseId, ...form, locationId: form.locationId || null, expiresOn: form.expiresOn || null });
      let photoError = "";
      if (photo) {
        try { await uploadProductPhoto(houseId, result.product.id, photo); }
        catch (reason) { photoError = reason instanceof Error ? reason.message : "Falha no envio da foto"; }
      }
      setShowForm(false); setForm(emptyProduct); setPhoto(null);
      setMessage(photoError ? `Produto salvo, mas a foto não foi enviada: ${photoError}.` : "Produto adicionado ao estoque.");
      await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Erro ao cadastrar o produto."); await reload(); }
    finally { finish(); }
  }
  async function updateStock(item: InventoryItem, lot: StockLot | undefined, delta: number, reason: "compra" | "consumo" | "descarte") {
    if (!lot || !Number.isInteger(delta) || delta === 0 || Number(lot.quantity) + delta < 0) {
      setError("Escolha um lote e uma quantidade válida."); return;
    }
    if (!begin()) return;
    try {
      await changeStock(lot.id, delta, reason);
      setMessage(`${item.name}: quantidade atualizada.`); setAmount(1);
      await reload();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao atualizar quantidade."); await reload(); }
    finally { finish(); }
  }
  async function updatePhoto(productId: string, file?: File) {
    if (!file || !begin()) return;
    try { await uploadProductPhoto(houseId, productId, file); setMessage("Fotografia atualizada."); await reload(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Falha ao enviar foto."); }
    finally { finish(); }
  }
  const statusMessage = <>{error && <p className="casa-alert casa-alert--error" role="alert">{error}</p>}{message && <p className="casa-alert casa-alert--success" role="status">{message}</p>}</>;

  return <section className="nexo-stock" aria-labelledby="inventory-heading">
    <header className="stock-heading"><div><h2 id="inventory-heading">Estoque da casa</h2><p>Confira o que já temos antes de comprar.</p></div>
      <button className="casa-primary stock-add" onClick={openCreate} disabled={working}><Icon name="plus"/> Produto</button>
    </header>
    <div className="stock-controls">
      <div className="stock-search"><Icon name="search"/><input type="search" aria-label="Buscar no estoque" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tem arroz, café, detergente…?"/>
        {search && <button type="button" aria-label="Limpar busca" className="stock-icon-button" onClick={() => setSearch("")}><Icon name="close"/></button>}
        <button type="button" className="stock-icon-button stock-refresh" aria-label="Atualizar estoque" disabled={loading || working} onClick={() => { void reload(true); }}><Icon name="refresh"/></button>
      </div>
      <div className="stock-filters" aria-label="Filtrar por disponibilidade">{stockFilters.map((entry) => <button key={entry.id} className={`stock-filter stock-filter--${entry.id}`} aria-label={`${entry.count} ${entry.label}`} aria-pressed={filter === entry.id} onClick={() => setFilter(entry.id)}><strong>{entry.count}</strong><span>{entry.label}</span></button>)}</div>
      <div className="stock-list-header"><span aria-live="polite">{filtered.length} {filtered.length === 1 ? "produto" : "produtos"}</span>
        <label className="stock-category"><span>Categoria</span><select aria-label="Categoria do estoque" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Todas</option>{categories.map((name) => <option key={name}>{name}</option>)}</select></label>
      </div>
    </div>
    {loadError && <p className="casa-alert casa-alert--error" role="alert">{loadError} Os dados mostrados podem estar desatualizados.</p>}
    {!showForm && !detail && statusMessage}
    {loading && <p className="casa-hint" role="status">Atualizando estoque…</p>}
    {!loading && !filtered.length && <div className="stock-empty"><Icon name="box"/><h3>{items.length ? "Nenhum produto encontrado" : "Seu estoque está vazio"}</h3><p>{items.length ? "Tente outra busca ou ajuste os filtros." : "Adicione os produtos que vocês têm em casa."}</p><button className="casa-secondary" onClick={items.length ? () => {setSearch("");setFilter("all");setCategory("");} : openCreate}>{items.length ? "Limpar filtros" : "Adicionar produto"}</button></div>}
    <div className="stock-groups">{groups.map((group) => <section key={group.name} className="stock-group" aria-label={group.name}>
      <h3>{group.name}<span>{group.rows.length}</span></h3>
      <div className="stock-group-list">{group.rows.map((item) => {
        const status = stockStatus(item);
        const photoUrl = item.photo_path ? photoUrls[item.photo_path] : null;
        const placeNames = places(item);
        const description = [item.brand, item.package_description].filter(Boolean).join(" · ");
        return <button key={item.id} className="stock-row" onClick={() => openDetail(item)} disabled={working} aria-label={`${item.name}, ${formatQuantity(item.total)} unidades, ${statusLabels[status]}`}>
          <span className="stock-thumb">{photoUrl ? <img src={photoUrl} alt="" loading="lazy"/> : <Icon name="box"/>}</span>
          <span className="stock-row-name"><strong>{item.name}</strong>{description && <small>{description}</small>}{placeNames.length > 0 && placeNames[0] !== "Local não informado" && <small>{placeNames.join(" · ")}</small>}</span>
          <span className={`stock-row-quantity stock-row-quantity--${status}`}><strong>{formatQuantity(item.total)} <small>un.</small></strong><span>{statusLabels[status]}</span></span>
          <span className="stock-chevron"><Icon name="chevron"/></span>
        </button>;
      })}</div>
    </section>)}</div>

    {showForm && <StockDialog title="Adicionar produto" close={closeDialog} busy={working}>
      <form className="casa-form" onSubmit={(e) => { void submit(e); }}>
        <label>Nome do produto<input autoFocus value={form.name} required maxLength={200} onChange={(e) => setForm({...form,name:e.target.value})} placeholder="Ex.: Arroz"/></label>
        <div className="stock-form-pair"><label>Quantidade (un.)<input type="number" min={0} step={1} required value={form.quantity} onChange={(e) => setForm({...form,quantity:Number(e.target.value)})}/></label>
        <label>Categoria<input list="stock-category-options" value={form.category} maxLength={100} onChange={(e) => setForm({...form,category:e.target.value})} placeholder="Alimentos"/><datalist id="stock-category-options">{categories.filter((name) => name !== "Sem categoria").map((name) => <option key={name} value={name}/>)}</datalist></label></div>
        <label>Onde está guardado?<select value={form.locationId} onChange={(e) => setForm({...form,locationId:e.target.value})}><option value="">Não definido</option>{locations.map((loc) => <option key={loc.id} value={loc.id}>{loc.name}</option>)}</select></label>
        <details className="stock-optional"><summary>Mais detalhes (opcional)</summary><div className="casa-form">
          <label>Marca<input value={form.brand} maxLength={100} onChange={(e) => setForm({...form,brand:e.target.value})}/></label>
          <label>Embalagem<input value={form.packageDescription} maxLength={100} onChange={(e) => setForm({...form,packageDescription:e.target.value})} placeholder="Ex.: pacote de 1 kg"/></label>
          <label>Alertar quando restarem<input type="number" min={0} step={1} value={form.reorderAt} onChange={(e) => setForm({...form,reorderAt:Number(e.target.value)})}/></label>
          <label>Validade<input type="date" value={form.expiresOn} onChange={(e) => setForm({...form,expiresOn:e.target.value})}/></label>
          <label>Foto<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}/></label>
        </div></details>
        {statusMessage}<button className="casa-primary" disabled={working || !form.name.trim()}>{working ? "Salvando…" : "Salvar produto"}</button>
      </form>
    </StockDialog>}

    {detail && <StockDialog title={detail.name} close={closeDialog} busy={working}>
      <div className="stock-detail-hero"><span className="stock-detail-photo">{detail.photo_path && photoUrls[detail.photo_path] ? <img src={photoUrls[detail.photo_path]} alt={detail.name}/> : <Icon name="box"/>}</span><div><span>{[detail.brand,detail.package_description].filter(Boolean).join(" · ") || categoryOf(detail)}</span><strong>{formatQuantity(detail.total)} <small>unidades</small></strong><span className={`stock-detail-status stock-row-quantity--${stockStatus(detail)}`}>{statusLabels[stockStatus(detail)]}</span></div></div>
      <div className="stock-detail-lots"><h4>Onde está</h4>{detail.lots.length ? detail.lots.map((lot) => <div key={lot.id}><span>{locName(lot.location_id)}{lot.expires_on && <small>Validade: {lot.expires_on.split("-").reverse().join("/")}</small>}</span><strong>{formatQuantity(Number(lot.quantity))} un.</strong></div>) : <p>Nenhum lote cadastrado.</p>}</div>
      <form className="casa-form" onSubmit={(e) => { e.preventDefault(); void updateStock(detail,chosenLot,movement === "compra" ? amount : -amount,movement); }}>
        <h4>Atualizar quantidade</h4>
        <div className="stock-movement">{([["compra","Repor"],["consumo","Consumir"],["descarte","Descartar"]] as const).map(([id,label]) => <button type="button" key={id} aria-pressed={movement === id} onClick={() => {setMovement(id);setAmount(1);}}>{label}</button>)}</div>
        {detail.lots.length > 1 && <label>Local / lote<select value={lotId} onChange={(e) => setLotId(e.target.value)}>{detail.lots.map((lot,index) => <option key={lot.id} value={lot.id}>{locName(lot.location_id)} · {lot.quantity} un. {lot.expires_on ? `· ${lot.expires_on.split("-").reverse().join("/")}` : `· lote ${index + 1}`}</option>)}</select></label>}
        <label>Quantidade<div className="stock-stepper"><button type="button" aria-label="Diminuir quantidade" disabled={amount <= 1} onClick={() => setAmount((n) => Math.max(1,n-1))}>−</button><input aria-label="Quantidade da movimentação" type="number" min={1} step={1} required value={amount} onChange={(e) => setAmount(Number(e.target.value))}/><button type="button" aria-label="Aumentar quantidade" onClick={() => setAmount((n) => n+1)}>+</button></div></label>
        <button className="casa-primary" disabled={working || !chosenLot || !Number.isInteger(amount) || amount < 1 || (movement !== "compra" && amount > Number(chosenLot.quantity))}>{working ? "Salvando…" : movement === "compra" ? "Registrar reposição" : movement === "consumo" ? "Registrar consumo" : "Registrar descarte"}</button>
        {statusMessage}
      </form>
      <label className="casa-photo-button stock-photo-action">{detail.photo_path ? "Trocar foto" : "Adicionar foto"}<input aria-label="Foto do produto" type="file" accept="image/jpeg,image/png,image/webp" disabled={working} onChange={(e) => {void updatePhoto(detail.id,e.target.files?.[0]);e.target.value="";}}/></label>
    </StockDialog>}
  </section>;
}
