import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../app/CasaProviders";
import { loginHousehold } from "../lib/casaApi";
import "../styles/casa.css";
import { NexoBrand, NexoIcon } from "../app/AppShell";

export function LoginPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);

  if (session) return <Navigate to="/" replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await loginHousehold(username, password);
      navigate("/", { replace: true });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "";
      setError(message === "Conta ainda não ativada."
        ? "Esta conta ainda não foi ativada. Use o link Primeiro acesso abaixo."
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
              <input id="casa-password" type={visible ? "text" : "password"} minLength={8}
                autoComplete="current-password" value={password}
                onChange={(event) => setPassword(event.target.value)}
                required placeholder="Sua senha" />
              <button type="button" aria-label={visible ? "Ocultar senha" : "Mostrar senha"} aria-pressed={visible} onClick={() => setVisible(v => !v)}><NexoIcon name="eye" /></button>
            </span>
          </label>
          {error && <p className="casa-alert casa-alert--error" role="alert">{error}</p>}
          <button className="casa-primary" disabled={busy}>
            {busy ? "Entrando…" : "Entrar"}
          </button>
        </form>
        <div className="nexo-login-footer">
          <p>Primeiro acesso?</p>
          <Link to="/ativar" className="casa-link">Criar minha senha</Link>
        </div>
      </div>
    </main>
  );
}
