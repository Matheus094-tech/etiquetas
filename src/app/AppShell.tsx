import { useEffect, useRef } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import "../styles/shell.css";

type IconName = "home" | "wallet" | "box" | "cabinet" | "tag" | "settings" | "arrow" | "lock" | "people" | "refresh" | "plus" | "calendar" | "card" | "chart" | "food" | "eye" | "more";
const paths: Record<IconName, React.ReactNode> = {
  home: <><path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/></>,
  wallet: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M21 10h-6a2 2 0 0 0 0 4h6M3 8l13-5"/></>,
  box: <><path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10M7.5 5l9 4"/></>,
  cabinet: <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 3v18M9 11v2M15 11v2"/></>,
  tag: <><path d="M3 3h8l10 10-8 8L3 11z"/><circle cx="7.5" cy="7.5" r="1"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m9 3-.6 2.3-2 .9L4.3 5l-2 3.5L4 10.2v2.3l-1.7 1.7 2 3.5 2.2-.7 2 .9L9 20h4l.6-2.1 2-.9 2.2.7 2-3.5-1.7-1.7v-2.3l1.7-1.7-2-3.5-2.2.9-2-.9L13 3z" transform="translate(1 .5)"/></>,
  arrow: <><path d="M4 12h15m-6-6 6 6-6 6"/></>,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,
  people: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5"/></>,
  refresh: <><path d="M20 7v5h-5M4 17v-5h5M5 9a7 7 0 0 1 12-4l3 7M4 12l3 7a7 7 0 0 0 12-4"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2"/></>,
  card: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18m-14 5h4"/></>,
  chart: <><path d="M4 4v16h16M8 15v-4m5 4V7m5 8V4"/></>,
  food: <><path d="M4 3v6a3 3 0 0 0 6 0V3M7 3v18M19 3c-4 3-4 7-4 10h4m0-10v18"/></>,
  more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/></>,
};
export function NexoIcon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
export function NexoBrand() {
  return <div className="nexo-brand"><img className="nexo-brand__mark" src="/casa-ms.png" alt=""/><span>Casa <strong>MS</strong></span></div>;
}
const homeLinks: { to: string; label: string; short: string; icon: IconName; end: boolean }[] = [
  { to: "/", label: "Início", short: "Início", icon: "home", end: true },
  { to: "/financas", label: "Finanças", short: "Finanças", icon: "wallet", end: false },
  { to: "/estoque", label: "Estoque", short: "Estoque", icon: "box", end: false },
  { to: "/locais", label: "Armários", short: "Armários", icon: "cabinet", end: false },
  { to: "/etiquetas", label: "Etiquetas", short: "Etiquetas", icon: "tag", end: false },
  { to: "/configuracoes", label: "Configurações", short: "Ajustes", icon: "settings", end: false },
];
export function AppShell({ homeMode = false }: { homeMode?: boolean }) {
  const links = homeMode ? homeLinks : [homeLinks[4]];
  const location = useLocation();
  const more = useRef<HTMLDetailsElement>(null);
  const isMore = homeLinks.slice(3).some(link => location.pathname.startsWith(link.to));
  useEffect(() => { if (more.current) more.current.open = false; }, [location.key]);
  return (
    <div className={`shell ${homeMode ? "shell--home" : "shell--legacy"}`}>
      <header className="shell__header">
        <div className="shell__header-inner">
          <NavLink className="shell__brand" to={homeMode ? "/" : "/etiquetas"} aria-label="Casa MS, início"><NexoBrand /></NavLink>
          <nav className="shell__nav" aria-label="Seções da Casa MS">
            {links.map(({ to, label, short, icon, end }, index) => (
              <NavLink key={to} to={to} end={end} title={label} aria-label={label}
                className={({ isActive }) =>
                  `shell__nav-link${homeMode && index > 2 ? " shell__nav-desktop-more" : ""}${isActive ? " shell__nav-link--active" : ""}`
                }><NexoIcon name={icon} /><span className="shell__nav-label">{label}</span><span className="shell__nav-short">{short}</span></NavLink>
            ))}
            {homeMode && <details ref={more} className="shell__more" onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.open=false;e.currentTarget.querySelector("summary")?.focus();}}}>
              <summary className={`shell__nav-link${isMore ? " shell__nav-link--active" : ""}`}><NexoIcon name="more"/><span>Mais</span></summary>
              <div className="shell__more-panel">{homeLinks.slice(3).map(({to,label,icon})=><NavLink key={to} to={to} onClick={()=>{if(more.current)more.current.open=false;}}><NexoIcon name={icon}/>{label}<NexoIcon name="arrow" size={16}/></NavLink>)}</div>
            </details>}
          </nav>
          {homeMode && <NavLink to="/configuracoes" className="shell__profile" aria-label="Configurações da casa"><NexoIcon name="settings" size={23}/></NavLink>}
        </div>
      </header>
      <main className="shell__main"><Outlet /></main>
      {!homeMode && <footer className="shell__footer"><p>Casa MS · Um produto MB Software</p></footer>}
    </div>
  );
}
