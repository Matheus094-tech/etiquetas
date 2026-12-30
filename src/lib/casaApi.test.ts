import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const authMock = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
}));
const databaseMock = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@neon/neon-js/supabase", () => ({
  createClient: vi.fn(() => ({ auth: authMock, ...databaseMock })),
}));
const fakeSession = {
  access_token: "opaque-session-token",
  expires_at: Math.floor(Date.now() / 1000) + 900,
  user: { id: "user-123", email: "matheus@users.casa-nexo.example" },
};
// The authentication adapter exposes an opaque session token. The Data API
// must receive a separate JWT from /auth/token. This is synthetic, never live.
function makeJwt(sub = "user-123", exp = Math.floor(Date.now() / 1000) + 900) {
  return "test." + btoa(JSON.stringify({ sub, exp })).replace(/=/g, "")
    .replace(/\+/g, "-").replace(/\//g, "_") + ".test";
}
let jwt: string;
const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<ReturnType<typeof response>>>();
const authUrl = "https://ep-test.neonauth.c-2.sa-east-1.aws.neon.tech/casa_nexo/auth";
const restUrl = "https://ep-test.apirest.c-2.sa-east-1.aws.neon.tech/casa_nexo/rest/v1";
const houseQuery = restUrl + "/houses?select=id,name,created_at&order=created_at.asc";
function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
    json: async () => body,
  };
}
beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  vi.stubEnv("VITE_NEON_URL", "https://ep-test.c-2.sa-east-1.aws.neon.tech/casa_nexo");
  authMock.getSession.mockReset().mockResolvedValue({ data: { session: fakeSession }, error: null });
  authMock.signInWithPassword.mockReset().mockResolvedValue({ data: { session: fakeSession }, error: null });
  authMock.signUp.mockReset().mockResolvedValue({ data: { user: fakeSession.user }, error: null });
  authMock.signOut.mockReset().mockResolvedValue({ error: null });
  databaseMock.from.mockReset();
  databaseMock.rpc.mockReset().mockImplementation(async (name: string) => {
    if (name === "check_household_activation") return { data: true, error: null };
    throw new Error("Unexpected RPC: " + name);
  });
  jwt = makeJwt();
  fetchMock.mockReset().mockImplementation(async (url) => {
    if (url === authUrl + "/token") return response({ token: jwt });
    if (url === houseQuery) return response([{ id: "casa-1", name: "Nossa Casa" }]);
    throw new Error("Unexpected HTTP request: " + url);
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  vi.unstubAllEnvs();
});
describe("Casa Nexo no Neon", () => {
  it("restaura sessão com JWT do Neon", async () => {
    const { getSession, restoreSession } = await import("./casaApi");
    expect(getSession()).toBeNull();
    await restoreSession();
    expect(getSession()?.user.id).toBe("user-123");
    expect(getSession()?.access_token).toBe(jwt);
    expect(getSession()?.access_token).not.toBe(fakeSession.access_token);
    expect(fetchMock).toHaveBeenCalledWith(authUrl + "/token", {
      credentials: "include", cache: "no-store",
    });
  });
  it("recupera o alias técnico após a sessão de uma ativação parcial", async () => {
    const email = "matheus.setup.b01e85eb717de90d8603850a@users.casa-nexo.example";
    authMock.getSession.mockResolvedValueOnce({ data: {
      session: { ...fakeSession, user: { ...fakeSession.user, email } },
      user: { ...fakeSession.user, email },
    }, error: null });
    const { restoreSession } = await import("./casaApi");
    await restoreSession();
    expect(localStorage.getItem("casa-nexo-neon-identity-v1-matheus")).toBe(email);
  });
  it("faz login usando o provedor Neon Auth", async () => {
    const { login } = await import("./casaApi");
    await login("matheus@users.casa-nexo.example", "senha-temporaria");
    expect(authMock.signInWithPassword).toHaveBeenCalledWith({
      email: "matheus@users.casa-nexo.example", password: "senha-temporaria",
    });
  });
  it("consulta as Casas pela Data API com o JWT do morador", async () => {
    const { getHouses } = await import("./casaApi");
    expect((await getHouses())[0].name).toBe("Nossa Casa");
    expect(fetchMock).toHaveBeenCalledWith(houseQuery, expect.objectContaining({
      method: "GET", headers: expect.objectContaining({ Authorization: "Bearer " + jwt }),
    }));
    expect(databaseMock.from).not.toHaveBeenCalled();
  });
  it("mantém API REST protegida por JWT sem chave Supabase", async () => {
    const { apiRequest, restoreSession } = await import("./casaApi");
    await restoreSession();
    fetchMock.mockResolvedValueOnce(response([]));
    await apiRequest("GET", "products?select=id");
    const [url, options] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toContain(".apirest.c-2.sa-east-1.aws.neon.tech/casa_nexo/rest/v1/products");
    expect((options.headers as Record<string, string>).Authorization).toBe("Bearer " + jwt);
    expect((options.headers as Record<string, string>)).not.toHaveProperty("apikey");
  });
  it("não movimenta quantidade nula", async () => {
    const { changeStock } = await import("./casaApi");
    await expect(changeStock("lote", 0, "ajuste")).rejects.toThrow("Quantidade inválida");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("envia fotos apenas pelo endpoint autenticado da Netlify", async () => {
    const path = "11111111-1111-4111-8111-111111111111/products/22222222-2222-4222-8222-222222222222-33333333-3333-4333-8333-333333333333.jpg";
    const { uploadProductPhoto, signedProductPhoto, restoreSession } = await import("./casaApi");
    await restoreSession();
    fetchMock.mockResolvedValueOnce(response({ path }, 201))
      .mockResolvedValueOnce(response([]));
    await expect(uploadProductPhoto("house", "product", new File(["x"], "x.jpg", { type: "image/jpeg" })))
      .resolves.toBe(path);
    const [url, options] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toContain("/.netlify/functions/product-photo");
    expect((options.headers as Record<string, string>).Authorization).toBe("Bearer " + jwt);
    await expect(signedProductPhoto("other/path")).rejects.toThrow("inválido");
  });
  it("bloqueia a troca de senha sem sessão ou senha forte e diferente", async () => {
    const { changePassword, restoreSession } = await import("./casaApi");
    await expect(changePassword("senha-antiga", "senha-nova-forte")).rejects.toThrow("Entre na sua conta");
    await restoreSession();
    fetchMock.mockClear();
    await expect(changePassword("senha-antiga", "curta")).rejects.toThrow("12 caracteres");
    await expect(changePassword("senha-antiga-longa", "senha-antiga-longa")).rejects.toThrow("12 caracteres");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("altera a senha pelo Neon e encerra sessões anteriores", async () => {
    const { changePassword, restoreSession, getSession } = await import("./casaApi");
    await restoreSession();
    fetchMock.mockResolvedValueOnce(response({}));
    await changePassword("senha-antiga", "senha-nova-forte");
    expect(fetchMock).toHaveBeenCalledWith(authUrl + "/change-password", expect.objectContaining({
      method: "POST", credentials: "include", cache: "no-store",
      body: JSON.stringify({ currentPassword: "senha-antiga", newPassword: "senha-nova-forte", revokeOtherSessions: true }),
    }));
    expect(authMock.signOut).toHaveBeenCalled();
    expect(getSession()).toBeNull();
  });
  it("mantém sessão quando o endpoint de troca ainda não está disponível", async () => {
    const { changePassword, restoreSession, getSession } = await import("./casaApi");
    await restoreSession();
    fetchMock.mockResolvedValueOnce(response({}, 404));
    await expect(changePassword("senha-antiga", "senha-nova-forte")).rejects.toThrow("não está disponível");
    expect(getSession()?.access_token).toBe(jwt);
    expect(authMock.signOut).not.toHaveBeenCalled();
  });
  it("recusa JWT de outra identidade ou vencido", async () => {
    const { restoreSession, getSession } = await import("./casaApi");
    for (const token of [makeJwt("other-user"), makeJwt("user-123", 1)]) {
      fetchMock.mockResolvedValueOnce(response({ token }));
      await restoreSession();
      expect(getSession()).toBeNull();
    }
  });
  it("verifica estado de segurança no servidor e recusa status inesperado", async () => {
    const { getPasswordAccessState, restoreSession } = await import("./casaApi");
    await restoreSession();
    fetchMock.mockResolvedValueOnce(response("change_required"))
      .mockResolvedValueOnce(response("unknown"));
    expect(await getPasswordAccessState()).toBe("change_required");
    expect(fetchMock).toHaveBeenCalledWith(restUrl + "/rpc/password_access_state", expect.objectContaining({
      method: "POST", body: "{}", headers: expect.objectContaining({ Authorization: "Bearer " + jwt }),
    }));
    await expect(getPasswordAccessState()).rejects.toThrow("segurança da conta");
  });
  it("solicita JWT anônimo apenas para consulta de identidade antes do login", async () => {
    const neonModule = await import("@neon/neon-js/supabase");
    await import("./casaApi");
    expect(neonModule.createClient).toHaveBeenCalledWith(
      "https://ep-test.c-2.sa-east-1.aws.neon.tech/casa_nexo",
      { auth: { allowAnonymous: true } },
    );
  });

  it("faz login pelo apelido em dispositivo novo, sem código de ativação", async () => {
    const alias = "matheus.setup.aaaaaaaaaaaaaaaaaaaaaaaa@users.casa-nexo.example";
    databaseMock.rpc.mockResolvedValueOnce({ data: alias, error: null });
    const { loginHousehold } = await import("./casaApi");
    await loginHousehold("MATHEUS", "senhaPrivada1234!");
    expect(databaseMock.rpc).toHaveBeenCalledWith("household_login_email", { p_username: "matheus" });
    expect(authMock.signInWithPassword).toHaveBeenCalledWith({
      email: alias, password: "senhaPrivada1234!",
    });
    expect(localStorage.getItem("casa-nexo-neon-identity-v1-matheus")).toBe(alias);
    expect(JSON.stringify(localStorage)).not.toContain("senhaPrivada1234!");
  });
  it("não cria contas quando a senha de ativação é fraca", async () => {
    const { activateHouseholdAccount } = await import("./casaApi");
    await expect(activateHouseholdAccount("matheus", "codigo_teste", "abc"))
      .rejects.toThrow("12 a 128 caracteres");
    expect(authMock.signUp).not.toHaveBeenCalled();
  });
  it("não resolve usuários fora da lista fechada de moradores", async () => {
    const { lookupHouseholdEmail } = await import("./casaApi");
    await expect(lookupHouseholdEmail("intruso")).rejects.toThrow("Usuário inválido");
  });

  it("registra a senha no Neon e vincula a Casa somente após confirmação pelo banco", async () => {
    fetchMock.mockResolvedValueOnce(response({ token: jwt }))
      .mockResolvedValueOnce(response([]))
      .mockResolvedValueOnce(response("casa-123"));
    const digest = new Uint8Array(32).fill(0xab);
    vi.stubGlobal("crypto", { subtle: { digest: vi.fn().mockResolvedValue(digest.buffer) } });

    const { activateHouseholdAccount } = await import("./casaApi");
    await activateHouseholdAccount("matheus", "codigo-ficticio", "SenhaLongaPrivada123!");
    expect(authMock.signUp).toHaveBeenCalledWith(expect.objectContaining({
      email: "matheus.setup.abababababababababababab@users.casa-nexo.example",
      password: "SenhaLongaPrivada123!",
    }));
    expect(databaseMock.rpc).toHaveBeenCalledWith("check_household_activation", {
      p_username: "matheus", p_code: "codigo-ficticio",
    });
    expect(fetchMock).toHaveBeenCalledWith(restUrl + "/rpc/claim_household_activation", expect.objectContaining({
      method: "POST", body: JSON.stringify({ p_username: "matheus", p_code: "codigo-ficticio" }),
      headers: expect.objectContaining({ Authorization: "Bearer " + jwt }),
    }));
    expect(localStorage.getItem("casa-nexo-neon-identity-v1-matheus"))
      .toBe("matheus.setup.abababababababababababab@users.casa-nexo.example");
    expect(JSON.stringify(localStorage)).not.toContain("SenhaLongaPrivada123!");
    expect(JSON.stringify(localStorage)).not.toContain("codigo-ficticio");
  });
  it("não reivindica outra Casa quando a consulta autenticada já retorna uma Casa", async () => {
    const digest = new Uint8Array(32).fill(0xab);
    vi.stubGlobal("crypto", { subtle: { digest: vi.fn().mockResolvedValue(digest.buffer) } });
    const { activateHouseholdAccount } = await import("./casaApi");
    await activateHouseholdAccount("matheus", "codigo-ficticio", "SenhaLongaPrivada123!");
    expect(fetchMock).toHaveBeenCalledWith(houseQuery, expect.objectContaining({ method: "GET" }));
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith("/claim_household_activation"))).toBe(false);
    expect(databaseMock.rpc).toHaveBeenCalledWith("check_household_activation", {
      p_username: "matheus", p_code: "codigo-ficticio",
    });
    expect(localStorage.getItem("casa-nexo-neon-identity-v1-matheus"))
      .toBe("matheus.setup.abababababababababababab@users.casa-nexo.example");
  });
  it("recusa código utilizado ou expirado antes de criar conta", async () => {
    databaseMock.rpc.mockResolvedValueOnce({ data: false, error: null });
    const { activateHouseholdAccount } = await import("./casaApi");
    await expect(activateHouseholdAccount("stephany", "codigo-expirado", "SenhaLongaPrivada123!"))
      .rejects.toThrow("inválida, utilizada ou expirada");
    expect(authMock.signUp).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("não mantém sessão após logout", async () => {
    const { getSession, login, logout } = await import("./casaApi");
    await login("matheus@users.casa-nexo.example", "senha");
    expect(getSession()).not.toBeNull();
    await logout();
    expect(getSession()).toBeNull();
  });
});
