import { useEffect, useState } from "react";
import { getBankSnapshot, type BankSnapshot } from "../lib/casaApi";
import { format } from "./flow";
const dateTime=(date?:string|null)=>date?new Date(date).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):"Não informado";
export function BankConnection({ledger,user}:{ledger:string;user:string}) {
  const [snapshot,setSnapshot]=useState<BankSnapshot>();
  const [revision,refresh]=useState(0);
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let alive=true;
    let abort:AbortController|undefined;
    async function read(){
      if(abort)return;
      abort=new AbortController();setLoading(true);
      try {
        const next=await getBankSnapshot(ledger,abort.signal);
        if(alive)setSnapshot(next);
      }catch{if(alive)setSnapshot({status:"provider_error"});}
      finally{abort=undefined;if(alive)setLoading(false);}
    }
    void read();
    const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void read();},15*60*1000);
    return()=>{alive=false;abort?.abort();window.clearInterval(timer);};
  },[ledger,revision]);
  const status=snapshot?.status;
  return <section className="nf-bank-connection">
    <div className="nf-subheading"><div><h3>Open Finance</h3><p>Conexão privada · somente leitura</p></div><button disabled={loading} onClick={()=>refresh(n=>n+1)}>Consultar</button></div>
    {loading&&<p role="status">Consultando conexão…</p>}
    {!loading&&status==="not_configured"&&<><p>Conexão ainda não configurada. Autorize sua conta no Pluggy Passport e configure o acesso à API no servidor.</p><a href="https://passport.pluggy.ai/" target="_blank" rel="noreferrer">Abrir Pluggy Passport</a><details><summary>Identificador do titular para configuração</summary><code className="nf-bank-owner">{user}</code></details></>}
    {!loading&&status==="forbidden"&&<p>Esta conexão está reservada à conta pessoal do titular autorizado.</p>}
    {!loading&&status==="connection_pending"&&<p>Conexão indisponível ou aguardando atualização. Confira o consentimento no Passport.</p>}
    {!loading&&status==="unauthorized"&&<p>Entre novamente para consultar o banco.</p>}
    {!loading&&status==="provider_error"&&<p role="alert">Não foi possível consultar o banco. Nenhum saldo foi alterado.</p>}
    {!loading&&status==="connected"&&<>
      <p className="nf-bank-sync">Dados do provedor: {dateTime(snapshot?.bankUpdatedAt)} · Consulta: {dateTime(snapshot?.consultedAt)}</p>
      {!(snapshot?.accounts?.length)&&<p>Nenhuma conta bancária em reais retornada.</p>}
      {snapshot?.accounts?.map(a=><article key={a.id} className="nf-bank-row"><div><b>{a.name}</b><small>Saldo informado pelo banco · {dateTime(a.updatedAt)}</small></div><strong>{a.balanceCents===null?"Não informado":format(a.balanceCents)}</strong></article>)}
      <p>Atualização da consulta a cada 15 minutos com a tela aberta. A origem pode atualizar apenas diariamente. Os valores não incluem uma confirmação de limite ou faturas e ainda não são aplicados ao planejamento.</p>
    </>}
  </section>;
}
