import { test } from "node:test";
import assert from "node:assert/strict";
// Google is never called: fetch is replaced below. Vercel's OIDC token comes from the env, as in local dev.
process.env.VERCEL_OIDC_TOKEN = "vercel-oidc";
process.env.GCP_PROJECT_NUMBER = "123456789";
process.env.GCP_WORKLOAD_POOL_ID = "vercel";
process.env.GCP_WORKLOAD_PROVIDER_ID = "vercel";
process.env.GCP_SERVICE_ACCOUNT_EMAIL = "arpo-workspace@nextview360aps.iam.gserviceaccount.com";

type Call = { method: string; url: string; body: unknown };
const calls: Call[] = [];
const users: Record<string, { orgUnitPath: string; isAdmin?: boolean; suspended?: boolean }> = {
  "sofie@nextview360.dk": { orgUnitPath: "/Medarbejdere" },
  "lasse@nextview360.dk": { orgUnitPath: "/", isAdmin: true },
  "ekstern@nextview360.dk": { orgUnitPath: "/Andre" },
};
globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method ?? "GET";
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body instanceof URLSearchParams ? Object.fromEntries(init.body) : null;
  calls.push({ method, url, body });
  const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status });
  if (url === "https://sts.googleapis.com/v1/token") {
    const b = body as Record<string, string>;
    const ok = b.subject_token === "vercel-oidc" && b.audience === "//iam.googleapis.com/projects/123456789/locations/global/workloadIdentityPools/vercel/providers/vercel";
    return ok ? json(200, { access_token: "federated" }) : json(400, { error: "invalid_grant" });
  }
  if (url.startsWith("https://iamcredentials.googleapis.com/")) {
    const ok = url.includes("arpo-workspace%40nextview360aps.iam.gserviceaccount.com:generateAccessToken") && (init?.headers as Record<string, string>).Authorization === "Bearer federated";
    const scope = (body as { scope: string[] }).scope;
    return ok && scope.length === 1 && scope[0] === "https://www.googleapis.com/auth/admin.directory.user" ? json(200, { accessToken: "sa" }) : json(403, { error: { status: "PERMISSION_DENIED" } });
  }
  if ((init?.headers as Record<string, string>).Authorization !== "Bearer sa") return json(401, {});
  // The list (?domain=…&query=email:…): every account the role may see.
  if (method === "GET" && url.includes("/users?")) {
    const q = decodeURIComponent(new URL(url).searchParams.get("query") ?? "").replace(/^email:/, "");
    return json(200, users[q] ? { users: [{ primaryEmail: q, ...users[q] }] } : {});
  }
  const m = url.match(/\/users\/([^/]+)(\/signOut)?$/);
  const email = m ? decodeURIComponent(m[1]) : "";
  if (method === "POST" && !m) return users[(body as { primaryEmail: string }).primaryEmail] ? json(409, {}) : json(200, {});
  // Like a custom admin role: 403, not 404, on a direct look-up of an account that doesn't exist.
  if (!users[email]) return json(email.startsWith("rolle-") || email === "mangler@nextview360.dk" ? 403 : 404, {});
  if (method === "GET") return json(200, { primaryEmail: email, ...users[email] });
  if (method === "PUT") return Object.assign(users[email], body as object), json(200, {});
  return new Response(null, { status: 204 });
}) as typeof fetch;

import * as gw from "./google-workspace";

const withUnit = async (ou: string | undefined, run: () => Promise<void>) => {
  process.env.GOOGLE_WORKSPACE_OU = ou ?? "";
  try {
    await run();
  } finally {
    delete process.env.GOOGLE_WORKSPACE_OU;
  }
};

test("creates an account with a password they must change", async () => {
  const { password } = await gw.createWorkspaceUser({ email: "Ny@nextview360.dk", givenName: "Ny", familyName: "Person" });
  assert.equal(password.length, 16);
  const c = calls.find((x) => x.method === "POST" && x.url.endsWith("/users"))!;
  assert.deepEqual({ ...(c.body as object), password: "-" }, { primaryEmail: "ny@nextview360.dk", name: { givenName: "Ny", familyName: "Person" }, password: "-", changePasswordAtNextLogin: true, orgUnitPath: "/" });
});

test("with GOOGLE_WORKSPACE_OU: new accounts go there, and nothing outside it is touched", () =>
  withUnit("Medarbejdere", async () => {
    await gw.createWorkspaceUser({ email: "ny2@nextview360.dk", givenName: "Ny", familyName: "To" });
    assert.equal((calls.findLast((x) => x.method === "POST" && x.url.endsWith("/users"))!.body as { orgUnitPath: string }).orgUnitPath, "/Medarbejdere");
    await assert.rejects(gw.resetWorkspacePassword("ekstern@nextview360.dk"), /ligger ikke i/);
  }));

test("never another domain, never an existing account", async () => {
  await assert.rejects(gw.createWorkspaceUser({ email: "x@gmail.com", givenName: "X", familyName: "" }), /@nextview360\.dk/);
  await assert.rejects(gw.createWorkspaceUser({ email: "sofie@nextview360.dk", givenName: "S", familyName: "" }), /findes allerede/);
});

test("never touches an admin", async () => {
  await assert.rejects(gw.resetWorkspacePassword("lasse@nextview360.dk"), /administrator/);
  await assert.rejects(gw.setWorkspaceSuspended("lasse@nextview360.dk", true), /administrator/);
  assert.equal(await gw.suspendWorkspaceUser("lasse@nextview360.dk"), "skipped");
  assert.equal(users["lasse@nextview360.dk"].suspended, undefined);
  assert.ok(!calls.some((c) => c.method !== "GET" && c.url.includes("lasse")));
});

test("resets, signs out, closes and opens an employee's account", async () => {
  const { password } = await gw.resetWorkspacePassword("sofie@nextview360.dk");
  assert.equal(password.length, 16);
  await gw.signOutWorkspaceUser("sofie@nextview360.dk");
  assert.ok(calls.some((c) => c.method === "POST" && c.url.endsWith("/sofie%40nextview360.dk/signOut")));
  assert.equal(await gw.suspendWorkspaceUser("sofie@nextview360.dk"), "suspended");
  assert.equal(users["sofie@nextview360.dk"].suspended, true);
  assert.deepEqual(await gw.workspaceState("sofie@nextview360.dk"), { state: "suspended" });
  await gw.setWorkspaceSuspended("sofie@nextview360.dk", false);
  assert.equal(users["sofie@nextview360.dk"].suspended, false);
});

test("a 403 on the look-up is checked against the list: not there = no account yet", async () => {
  assert.deepEqual(await gw.workspaceState("mangler@nextview360.dk"), { state: "missing" });
});
