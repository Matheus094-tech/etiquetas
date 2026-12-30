import { useState } from "react";
import { useAuth, useHouse } from "../app/CasaProviders";
import { changePassword, createInvite } from "../lib/casaApi";
import { displayUsername } from "../lib/householdUsers";

export function SettingsPage() {
  const { session, signOut } = useAuth();
  const { house, houses, select } = useHouse();
  const [invite, setInvite] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const houseId = house?.id ?? "";
  if (!house) return null;

  async function generateInvite() {
    setError(""); setInvite(""); setMessage(""); setBusy(true);
    try {
      setInvite(await createInvite(houseId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível criar convite.");
    } finally { setBusy(false); }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(invite);
      setMessage("Código copiado! Envie apenas para a pessoa que vai morar com você.");
    } catch {
      setError("Copie o código manualmente.");
    }
  }

  return (
    <section className="casa-section">
      <div className="casa-section__heading">
        <div><span className="casa-eyebrow">Nossa Casa, nossas regras</span>
          <h2>Configurações</h2><p>Convide outro morador e gerencie sua sessão.</p></div>
      </div>
      <div className="casa-panel casa-form">
        <h3>Casa compartilhada</h3>
        <p>Casa atual: <strong>{house.name}</strong></p>
        {houses.length > 1 && <label>Selecionar Casa
          <select value={house.id} onChange={(event) => select(event.target.value)}>
            {houses.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>
        </label>}
        <p>Matheus e Stephany já foram cadastrados na estrutura da mesma Casa no Neon. Nenhum convite é necessário para vocês dois. O recurso abaixo fica disponível para futuras inclusões de moradores.</p>
        <button className="casa-secondary" onClick={() => { void generateInvite(); }} disabled={busy}>
          {busy ? "Gerando…" : "Gerar convite"}
        </button>
        {invite && <div className="casa-invite">
          <label>Código privado do convite
            <input readOnly value={invite} onFocus={(event) => event.target.select()} />
          </label>
          <button className="casa-secondary" onClick={() => { void copyInvite(); }} type="button">
            Copiar código
          </button>
        </div>}
        <p className="casa-hint">O convite expira em 48 horas e só pode ser usado uma vez por outra conta cadastrada pelo administrador.</p>
      </div>
      <div className="casa-panel casa-form">
        <h3>Sua conta</h3>
        <p>Conectado como <strong>{displayUsername(session?.user.email)}</strong></p>
        <button className="casa-secondary" onClick={() => { void signOut(); }}>Sair da conta</button>
      </div>
      <div className="casa-panel">
        <h3>Segurança da conta</h3>
        <p className="casa-hint">Troque a senha temporária antes de cadastrar dados reais. Você precisará entrar novamente após salvar.</p>
        <form className="casa-form" style={{marginTop: "1rem"}} onSubmit={async event => {
          event.preventDefault();
          const f = new FormData(event.currentTarget);
          const next = String(f.get("next"));
          if (next !== f.get("confirm")) {setPasswordError("As senhas novas devem ser iguais.");return;}
          setPasswordError("");setChanging(true);
          try {await changePassword(String(f.get("current")), next);}
          catch (error) {setPasswordError(error instanceof Error ? error.message : "Não foi possível alterar a senha.");}
          finally {setChanging(false);}
        }}>
          <label>Senha atual<input required type="password" name="current" autoComplete="current-password"/></label>
          <label>Nova senha<input required type="password" name="next" minLength={12} maxLength={128} autoComplete="new-password" placeholder="Pelo menos 12 caracteres"/></label>
          <label>Confirmar nova senha<input required type="password" name="confirm" minLength={12} maxLength={128} autoComplete="new-password"/></label>
          {passwordError && <p className="casa-alert casa-alert--error" role="alert">{passwordError}</p>}
          <button className="casa-primary" disabled={changing}>{changing ? "Alterando…" : "Alterar senha"}</button>
        </form>
      </div>
      {error && <p className="casa-alert casa-alert--error" role="alert">{error}</p>}
      {message && <p className="casa-alert casa-alert--success" role="status">{message}</p>}
    </section>
  );
}
