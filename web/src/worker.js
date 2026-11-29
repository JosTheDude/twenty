// twenty.barnav.pizza: static files come from ./public; this Worker only handles the routes below.
//   /auth/github    start "Continue with GitHub"
//   /auth/callback  GitHub sends people back here; we check they follow (or sponsor) OWNER
//   /auth/logout    forget the session
//   /api/me         { login, ok } for the page
//   /download       the latest release zip, for verified visitors only
//
// Config: vars GITHUB_CLIENT_ID and OWNER in wrangler.toml; secrets GITHUB_CLIENT_SECRET and
// SESSION_SECRET via `wrangler secret put`.
// Rate limit: a Cloudflare WAF rule on barnav.pizza caps /auth/*, /api/me and /download at
// 20 requests per 10s per IP (dashboard → Security → WAF → Rate limiting rules).
// The GitHub token is used once at sign-in and never stored.

const SESSION = "tw_session";
const STATE = "tw_state";
const MONTH = 60 * 60 * 24 * 30;
const UA = { "User-Agent": "twenty-site", Accept: "application/vnd.github+json" };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      switch (url.pathname) {
        case "/auth/github": return startAuth(url, env);
        case "/auth/callback": return await finishAuth(req, url, env);
        case "/auth/logout": return redirect("/", cookie(SESSION, "", 0));
        case "/api/me": return json((await readSession(req, env)) ?? { login: null, ok: false });
        case "/download": return await download(req, env);
      }
    } catch (e) {
      console.error(e);
      return new Response("Something went wrong. Please try again.", { status: 502 });
    }
    return new Response("Not found", { status: 404 });
  },
};

function startAuth(url, env) {
  const state = hex(crypto.getRandomValues(new Uint8Array(16)));
  const gh = new URL("https://github.com/login/oauth/authorize");
  gh.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  gh.searchParams.set("redirect_uri", `${url.origin}/auth/callback`);
  gh.searchParams.set("state", state);
  gh.searchParams.set("allow_signup", "true");
  // No scopes: we only read public data (who they are, who they follow).
  return redirect(gh.toString(), cookie(STATE, state, 600, "/auth"));
}

async function finishAuth(req, url, env) {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  // CSRF: the state GitHub hands back must match the one we set in this browser.
  if (!code || !state || state !== getCookie(req, STATE)) return redirect("/?auth=failed#get");

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": UA["User-Agent"] },
    body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/auth/callback` }),
  });
  const { access_token: token } = await tokenRes.json();
  if (!token) return redirect("/?auth=failed#get");
  const auth = { ...UA, Authorization: `Bearer ${token}` };

  const user = await (await fetch("https://api.github.com/user", { headers: auth })).json();
  if (!user.login) return redirect("/?auth=failed#get");
  // The owner can't follow themselves, so they always get in.
  const ok = user.login.toLowerCase() === env.OWNER.toLowerCase()
    || (await follows(user.login, env.OWNER, auth)) || (await sponsors(env.OWNER, auth));

  const value = await sign({ login: user.login, ok, exp: Math.floor(Date.now() / 1000) + MONTH }, env.SESSION_SECRET);
  return redirect("/?auth=done#get", cookie(SESSION, value, MONTH), cookie(STATE, "", 0, "/auth"));
}

// 204 when `login` follows `owner`, 404 when not.
async function follows(login, owner, headers) {
  const res = await fetch(`https://api.github.com/users/${encodeURIComponent(login)}/following/${encodeURIComponent(owner)}`, { headers });
  return res.status === 204;
}

// The $3 path goes through GitHub Sponsors; count anyone currently sponsoring too.
async function sponsors(owner, headers) {
  try {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers,
      body: JSON.stringify({ query: "query($o:String!){ user(login:$o){ viewerIsSponsoring } }", variables: { o: owner } }),
    });
    return (await res.json())?.data?.user?.viewerIsSponsoring === true;
  } catch {
    return false;
  }
}

async function download(req, env) {
  const s = await readSession(req, env);
  if (!s?.ok) return redirect("/?auth=needed#get");
  // Cache the release lookup so visitors don't burn GitHub's unauthenticated rate limit.
  const api = `https://api.github.com/repos/${env.OWNER}/twenty/releases/latest`;
  const cache = caches.default;
  let res = await cache.match(api);
  if (!res) {
    const fresh = await fetch(api, { headers: UA });
    if (!fresh.ok) return redirect(`https://github.com/${env.OWNER}/twenty/releases/latest`);
    res = new Response(await fresh.text(), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=600" } });
    await cache.put(api, res.clone());
  }
  const asset = (await res.json()).assets?.find((a) => a.name.endsWith(".zip"));
  return redirect(asset?.browser_download_url ?? `https://github.com/${env.OWNER}/twenty/releases/latest`);
}

// ── Signed session cookie: base64url(JSON) + "." + HMAC-SHA256 ──
export async function sign(data, secret) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(data)));
  return `${body}.${b64url(await hmac(body, secret))}`;
}

export async function verify(value, secret) {
  const [body, sig] = (value ?? "").split(".");
  if (!body || !sig) return null;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const good = await crypto.subtle.verify("HMAC", key, unb64url(sig), new TextEncoder().encode(body));
  if (!good) return null;
  const data = JSON.parse(new TextDecoder().decode(unb64url(body)));
  return data.exp > Date.now() / 1000 ? data : null;
}

async function readSession(req, env) {
  const s = await verify(getCookie(req, SESSION), env.SESSION_SECRET).catch(() => null);
  return s && { login: s.login, ok: s.ok };
}

async function hmac(text, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}

// ── Small helpers ──
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const json = (data) => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

function getCookie(req, name) {
  const m = (req.headers.get("Cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return m ? m[1] : null;
}

function cookie(name, value, maxAge, path = "/") {
  return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

function redirect(location, ...cookies) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  cookies.forEach((c) => headers.append("Set-Cookie", c));
  return new Response(null, { status: 302, headers });
}
