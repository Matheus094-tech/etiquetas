import { useState, type FormEvent } from "react";
import { NexoBrand, NexoIcon } from "../app/AppShell";
import "../styles/casa.css";

export function FirstAccessPage({ name, provisional, onSave, onExit }: {
  name: string; provisional?: string; onSave: (current: string, next: string) => Promise<void>; onExit: () => void;
}) {
  const [current, setCurrent] = useState(provisional ?? "");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (next.length < 10 || next.length > 128) { setError("Escolha uma senha de 10 a 128 caracteres."); return; }
    if (next === current) { setError("A senha precisa ser diferente da provisória."); return; }
    if (next !== confirm) { setError("As duas senhas devem ser iguais."); return; }
    setBusy(true);
    try { await onSave(current, next); setCurrent(""); setNext(""); setConfirm(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível salvar a senha."); }
    finally { setBusy(false); }
  }
  return <main className="casa-auth">
    <div className="casa-auth__card">
      <NexoBrand />
      <span className="casa-eyebrow">Segurança · Primeiro acesso</span>
      <h1>Crie sua nova senha</h1>
      <p>Olá, {name}! Antes de acessar sua Casa, escolha uma senha exclusiva da Casa, diferente das usadas em outros serviços. Prefira uma senha gerada pelo gerenciador de senhas.</p>
      <form className="casa-form" onSubmit={submit}>
        {provisional === undefined && <label>Senha provisória
          <input type="password" autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)} required disabled={busy} />
        </label>}
        <label>Nova senha
          <span className="nexo-password">
            <input type={visible ? "text" : "password"} autoComplete="new-password" value={next} onChange={e=>setNext(e.target.value)} required minLength={10} maxLength={128} placeholder="Pelo menos 10 caracteres" disabled={busy} />
            <button type="button" aria-label={visible?"Ocultar senha":"Mostrar senha"} aria-pressed={visible} onClick={()=>setVisible(v=>!v)}><NexoIcon name="eye" /></button>
          </span>
        </label>
        <label>Confirme a nova senha
          <input type={visible?"text":"password"} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required minLength={10} maxLength={128} disabled={busy} />
        </label>
        {error && <p className="casa-alert casa-alert--error" role="alert">{error}</p>}
        <button className="casa-primary" disabled={busy}>{busy?"Salvando…":"Salvar nova senha"}</button>
        <button className="casa-secondary" type="button" disabled={busy} onClick={onExit}>Voltar para o login</button>
      </form>
    </div>
  </main>;
}
