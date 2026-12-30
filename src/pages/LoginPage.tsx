import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../app/CasaProviders";
import { activateHouseholdAccount, checkFirstAccessCode, loginHousehold } from "../lib/casaApi";
import "../styles/casa.css";
import { FirstAccessPage } from "./FirstAccessPage";
import { NexoBrand, NexoIcon } from "../app/AppShell";

export function LoginPage() {
  const { session, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [firstAccess, setFirstAccess] = useState(false);

  if (firstAccess) return <FirstAccessPage name={username.trim()} provisional={password}
    onSave={async(code,next)=>{
      try { await activateHouseholdAccount(username,code,next); setPassword(""); setFirstAccess(false); navigate("/",{replace:true}); }
      catch (error) { await signOut(); throw error; }
    }} onExit={()=>{setPassword("");setFirstAccess(false);if(session)void signOut();}}/>;
  if (session && !busy) return <Navigate to="/" replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await loginHousehold(username, password);
      navigate("/", { replace: true });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "";
      if (message === "Conta ainda não ativada.") {
        try { if (await checkFirstAccessCode(username,password)) {setFirstAccess(true);return;} }
        catch (error) {setError(error instanceof Error ? error.message : "Falha na verificação.");return;}
      }
      setError(message === "Conta ainda não ativada."
        ? "Senha provisória inválida ou expirada. Solicite uma nova senha."
        : message === "Não foi possível consultar a conta. Tente novamente."
          ? message
          : "Usuário ou senha incorretos.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="casa-auth">
      <div className="casa-auth__card">
        <NexoBrand />
        <h1>Bem-vindo de volta</h1>
        <p>Entre para acompanhar as finanças e organizar a casa.</p>
        {location.state?.passwordChanged && <p className="casa-alert casa-alert--success" role="status">Senha alterada! Entre com sua nova senha.</p>}
        <form className="casa-form" onSubmit={submit}>
          <label htmlFor="casa-username">
            Usuário
            <input id="casa-username" type="text" autoCapitalize="none" autoCorrect="off"
              autoComplete="username" value={username}
              onChange={(event) => setUsername(event.target.value)}
              required maxLength={40} placeholder="matheus ou stephany" />
          </label>
          <label htmlFor="casa-password">
            Senha
            <span className="nexo-password">
              <input id="casa-password" type={visible ? "text" : "password"} minLength={8} maxLength={128}
                autoComplete="current-password" value={password}
                onChange={(event) => setPassword(event.target.value)}
                required placeholder="Sua senha ou senha provisória" />
              <button type="button" aria-label={visible ? "Ocultar senha" : "Mostrar senha"} aria-pressed={visible} onClick={() => setVisible(v => !v)}><NexoIcon name="eye" /></button>
            </span>
          </label>
          {error && <p className="casa-alert casa-alert--error" role="alert">{error}</p>}
          <button className="casa-primary" disabled={busy}>
            {busy ? "Entrando…" : "Entrar"}
          </button>
        </form>
        <div className="nexo-login-footer">
          <p>Primeiro acesso? Entre acima com sua senha provisória.</p>
          <Link to="/ativar" className="casa-link">Tenho um código de ativação</Link>
        </div>
      </div>
    </main>
  );
}
