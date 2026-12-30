import { useEffect, useState } from "react";
import { Navigate, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "./CasaProviders";
import { changePassword, getPasswordAccessState, type PasswordAccessState } from "../lib/casaApi";
import { displayUsername } from "../lib/householdUsers";
import { FirstAccessPage } from "../pages/FirstAccessPage";

export function PasswordGate() {
  const { session, signOut } = useAuth();
  const navigate = useNavigate();
  const [result,setResult] = useState<{ token:string; state:PasswordAccessState | "error" } | null>(null);
  const [attempt,setAttempt] = useState(0);
  const userId = session?.user.id;
  const accessToken = session?.access_token;
  useEffect(()=>{
    if (!accessToken || !userId) return;
    let active=true;
    getPasswordAccessState().then(state=>{if(active)setResult({token:accessToken,state});})
      .catch(()=>{if(active)setResult({token:accessToken,state:"error"});});
    return ()=>{active=false;};
  },[accessToken,userId,attempt]);
  if (!session) return <Navigate to="/login" replace/>;
  async function exit() { try { await signOut(); } finally { navigate("/login",{replace:true}); } }
  if (!result || result.token!==accessToken) return <main className="casa-onboarding" role="status">Verificando segurança da conta…</main>;
  if (result.state==="change_required") return <FirstAccessPage name={displayUsername(session.user.email)} onSave={async(current,next)=>{
    await changePassword(current,next);
    navigate("/login",{replace:true,state:{passwordChanged:true}});
  }} onExit={()=>{void exit();}}/>;
  if (result.state==="ready") return <Outlet/>;
  return <main className="casa-auth"><div className="casa-auth__card">
    <h1>{result.state==="reauth_required"?"Entre novamente":"Não foi possível verificar sua conta"}</h1>
    <p>Por segurança, o acesso permanece bloqueado até a verificação.</p>
    <div className="casa-form">
      {result.state==="error" && <button className="casa-primary" onClick={()=>{setResult(null);setAttempt(a=>a+1);}}>Tentar novamente</button>}
      <button className="casa-secondary" onClick={()=>{void exit();}}>Voltar para o login</button>
    </div>
  </div></main>;
}
