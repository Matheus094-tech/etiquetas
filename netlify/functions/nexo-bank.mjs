// Pilot: retrieve only the authorized owner's bank balances. No bank writes.
const PLUGGY = "https://api.pluggy.ai";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const response = (status, body) => Response.json(body, {status, headers: {
  "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff", "Vary": "Authorization"
}});
const readDate = value => typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const cents = n => typeof n === "number" && Number.isFinite(n) && Number.isSafeInteger(Math.round(n*100)) ? Math.round(n*100) : null;
export function normalizeAccounts(rows, itemId) {
  if (!Array.isArray(rows)) throw Error("Invalid account response");
  return rows.filter(a => a && a.itemId === itemId && a.type === "BANK" && a.currencyCode === "BRL" && uuid.test(a.id))
    .map(a => ({id:a.id, name: typeof a.name === "string" ? a.name.slice(0,100) : "Conta bancária",
      subtype:typeof a.subtype === "string" ? a.subtype : null,
      balanceCents:cents(a.balance), updatedAt:readDate(a.updatedAt)}));
}
function dataUrl(env) {
  const raw=env.NEXO_NEON_DATA_URL || (env.VITE_NEON_URL || "").replace(".c-2.", ".apirest.c-2.");
  try {
    const u=new URL(raw);
    if(u.protocol!=="https:" || !u.hostname.endsWith(".neon.tech") || !u.hostname.includes(".apirest.") || u.username || u.password || u.search || u.hash) return null;
    return u.toString().replace(/\/$/,"");
  } catch {return null;}
}
async function verifiedOwner(request, env, fetcher) {
  const bearer=request.headers.get("authorization") || "";
  const ledger=new URL(request.url).searchParams.get("ledger");
  if(!bearer.startsWith("Bearer ") || !uuid.test(ledger||"") || !uuid.test(env.NEXO_PLUGGY_OWNER_ID||"")) return false;
  // Claims only prefilter. The Neon Data API verifies the actual JWT and RLS.
  try {
    const jwt=bearer.slice(7);
    if(jwt.split(".").length!==3 || jwt.length>8192) return false;
    const claims=JSON.parse(Buffer.from(jwt.split(".")[1],"base64url").toString("utf8"));
    if(claims.sub!==env.NEXO_PLUGGY_OWNER_ID || typeof claims.exp!=="number" || claims.exp*1000<=Date.now()) return false;
    const base=dataUrl(env);
    if(!base)return false;
    const q=new URLSearchParams({select:"id,scope,owner_user_id",id:"eq."+ledger,scope:"eq.personal",owner_user_id:"eq."+env.NEXO_PLUGGY_OWNER_ID,limit:"1"});
    const res=await fetcher(base+"/rest/v1/finance_ledgers?"+q,{headers:{Authorization:bearer},redirect:"error",signal:AbortSignal.timeout(8000)});
    if(!res.ok)return false;
    const list=await res.json();
    return Array.isArray(list)&&list.length===1&&list[0].id===ledger&&list[0].scope==="personal"&&list[0].owner_user_id===env.NEXO_PLUGGY_OWNER_ID;
  }catch{return false;}
}
let savedKey;
async function providerKey(env,fetcher) {
  const fingerprint=env.NEXO_PLUGGY_CLIENT_ID+"\0"+env.NEXO_PLUGGY_CLIENT_SECRET;
  if(savedKey?.fingerprint===fingerprint&&savedKey.until>Date.now())return savedKey.key;
  const res=await fetcher(PLUGGY+"/auth",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({clientId:env.NEXO_PLUGGY_CLIENT_ID,clientSecret:env.NEXO_PLUGGY_CLIENT_SECRET}),redirect:"error",signal:AbortSignal.timeout(8000)});
  if(!res.ok)throw Error("Provider authentication failed");
  const {apiKey}=await res.json();
  if(typeof apiKey!=="string"||!apiKey)throw Error("Provider authentication failed");
  savedKey={fingerprint,key:apiKey,until:Date.now()+100*60*1000};return apiKey;
}
export async function handleBank(request,env=process.env,fetcher=fetch) {
  if(env.NEXO_BANK_ENABLED!=="true")return response(503,{status:"not_configured"});
  if(request.method!=="GET")return response(405,{status:"unavailable"});
  if(!request.headers.get("authorization")?.startsWith("Bearer "))return response(401,{status:"unauthorized"});
  if(!env.NEXO_PLUGGY_CLIENT_ID||!env.NEXO_PLUGGY_CLIENT_SECRET||!uuid.test(env.NEXO_PLUGGY_ITEM_ID||"")||!uuid.test(env.NEXO_PLUGGY_OWNER_ID||"")||!dataUrl(env))
    return response(503,{status:"not_configured"});
  if(!await verifiedOwner(request,env,fetcher))return response(403,{status:"forbidden"});
  try {
    const key=await providerKey(env,fetcher);
    const get=async path=>{
      const res=await fetcher(PLUGGY+path,{headers:{"X-API-KEY":key},redirect:"error",signal:AbortSignal.timeout(8000)});
      if(!res.ok)throw Error("Provider unavailable");return res.json();
    };
    const itemId=env.NEXO_PLUGGY_ITEM_ID;
    const item=await get("/items/"+itemId);
    if(item.id!==itemId)throw Error("Unexpected connection");
    // Do not expose cached financial data if consent was revoked or sync failed.
    if(item.status!=="UPDATED"||item.executionStatus!=="SUCCESS")return response(409,{status:"connection_pending"});
    const q=new URLSearchParams({itemId,type:"BANK",pageSize:"500"});
    const result=await get("/accounts?"+q);
    if((result.totalPages??1)>1)throw Error("Unexpected account pagination");
    return response(200,{status:"connected",bankUpdatedAt:readDate(item.lastUpdatedAt),
      consultedAt:new Date().toISOString(),accounts:normalizeAccounts(result.results,itemId)});
  }catch{return response(502,{status:"provider_error"});}
}
export default request=>handleBank(request);
