import { Link } from "react-router-dom";
import { NexoIcon } from "../app/AppShell";
import { useHouse } from "../app/CasaProviders";
import { useInventory } from "../hooks/useInventory";

export function DashboardPage() {
  const { house } = useHouse();
  if (!house) return null;
  return <Dashboard key={house.id} houseId={house.id} name={house.name} />;
}
function Dashboard({ houseId, name }: { houseId: string; name: string }) {
  const { items, locations, loading, error } = useInventory(houseId);
  const low = items.filter((item) => item.total <= Number(item.reorder_at));
  const upcoming = items.flatMap((item) => item.lots
    .filter((lot) => lot.expires_on && Number(lot.quantity) > 0)
    .map((lot) => ({ item, lot })))
    .filter(({ lot }) => {
      const days = (new Date(lot.expires_on + "T12:00:00").getTime() - Date.now()) / 86400000;
      return days <= 7;
    }).slice(0, 5);
  return (
    <section className="casa-section">
      <div className="casa-section__heading">
        <div>
          <h2>{name}</h2>
          <p>Seu painel da casa.</p>
        </div>
      </div>
      <div className="nexo-dashboard-hero">
        <div>
          <span className="nexo-hero-icon"><NexoIcon name="wallet" size={25}/></span>
          <h3>Finanças</h3>
          <p>Acompanhe contas, cartões, receitas e o planejamento dos próximos meses.</p>
        </div>
        <Link className="nexo-hero-link" to="/financas">Abrir financeiro <NexoIcon name="arrow"/></Link>
      </div>
      <h3 className="nexo-dash-title">Organização da casa</h3>
      {loading && <p className="casa-hint">Carregando sua Casa…</p>}
      {error && <p className="casa-alert casa-alert--error" role="alert">{error}</p>}
      <div className="casa-stats">
        <Link className="casa-stat" style={{textDecoration:"none"}} to="/estoque"><strong>{items.length}</strong><span>Produtos cadastrados</span></Link>
        <div className="casa-stat casa-stat--attention"><strong>{low.length}</strong><span>Precisam de reposição</span></div>
        <div className="casa-stat"><strong>{locations.length}</strong><span>Locais organizados</span></div>
      </div>
      <div className="casa-dashboard-grid">
        <div className="casa-panel">
          <h3>O que está acabando</h3>
          {low.length === 0 ? <p className="casa-hint">Tudo em dia por aqui!</p> : (
            <ul className="casa-list">
              {low.slice(0, 6).map((item) =>
                <li key={item.id}><strong>{item.name}</strong><span>{item.total} un.</span></li>)}
            </ul>
          )}
          <Link to="/estoque" className="casa-link">Ver estoque completo →</Link>
        </div>
        <div className="casa-panel">
          <h3>Validades próximas</h3>
          {upcoming.length === 0 ? <p className="casa-hint">Nenhum produto com validade próxima registrada.</p> : (
            <ul className="casa-list">
              {upcoming.map(({ item, lot }) =>
                <li key={lot.id}><strong>{item.name}</strong>
                  <span>{lot.expires_on?.split("-").reverse().join("/")}</span></li>)}
            </ul>
          )}
          <Link to="/locais" className="casa-link">Organizar armários →</Link>
        </div>
      </div>

    </section>
  );
}
