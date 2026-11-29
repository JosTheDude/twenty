// Run with `bun test` from web/.
import { expect, test } from "bun:test";
import worker, { sign, verify } from "./worker.js";

const env = { SESSION_SECRET: "test-secret", GITHUB_CLIENT_ID: "abc", OWNER: "JosTheDude" };
const future = () => Math.floor(Date.now() / 1000) + 60;

test("session round-trips", async () => {
  const v = await sign({ login: "octocat", ok: true, exp: future() }, env.SESSION_SECRET);
  expect(await verify(v, env.SESSION_SECRET)).toMatchObject({ login: "octocat", ok: true });
});

test("tampered, wrong-key and expired sessions are rejected", async () => {
  const v = await sign({ login: "octocat", ok: false, exp: future() }, env.SESSION_SECRET);
  const [, sig] = v.split(".");
  const forged = btoa(JSON.stringify({ login: "octocat", ok: true, exp: future() })).replace(/=+$/, "") + "." + sig;
  expect(await verify(forged, env.SESSION_SECRET)).toBeNull();
  expect(await verify(v, "other-secret")).toBeNull();
  expect(await verify(await sign({ login: "a", ok: true, exp: 1 }, env.SESSION_SECRET), env.SESSION_SECRET)).toBeNull();
});

test("download needs a verified session", async () => {
  const res = await worker.fetch(new Request("https://twenty.barnav.pizza/download"), env);
  expect(res.status).toBe(302);
  expect(res.headers.get("Location")).toContain("auth=needed");
});

test("callback rejects a state that doesn't match the cookie", async () => {
  const req = new Request("https://twenty.barnav.pizza/auth/callback?code=x&state=evil", { headers: { Cookie: "tw_state=good" } });
  const res = await worker.fetch(req, env);
  expect(res.headers.get("Location")).toContain("auth=failed");
});

test("sign-in starts with a state cookie and no scopes", async () => {
  const res = await worker.fetch(new Request("https://twenty.barnav.pizza/auth/github"), env);
  const loc = new URL(res.headers.get("Location"));
  expect(loc.searchParams.get("state")).toHaveLength(32);
  expect(loc.searchParams.has("scope")).toBe(false);
  expect(res.headers.get("Set-Cookie")).toContain(`tw_state=${loc.searchParams.get("state")}`);
});

test("the owner is let in without a follow check", async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes("access_token")) return Response.json({ access_token: "t" });
    if (String(url).endsWith("/user")) return Response.json({ login: "josthedude" });
    return new Response(null, { status: 404 }); // not following, not sponsoring
  };
  try {
    const req = new Request("https://twenty.barnav.pizza/auth/callback?code=x&state=s", { headers: { Cookie: "tw_state=s" } });
    const res = await worker.fetch(req, env);
    const session = decodeURIComponent(res.headers.getSetCookie().find((c) => c.startsWith("tw_session=")).split(";")[0].slice(11));
    expect(await verify(session, env.SESSION_SECRET)).toMatchObject({ login: "josthedude", ok: true });
    expect(calls.some((u) => u.includes("/following/"))).toBe(false);
  } finally {
    globalThis.fetch = realFetch;
  }
});
