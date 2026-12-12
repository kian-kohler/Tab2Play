// Tab2Play – Service Worker
// Spotify-Login (OAuth PKCE), Token-Refresh, Suche und Wiedergabe.

const SCOPES = "user-modify-playback-state user-read-playback-state user-read-currently-playing user-read-private";
const API = "https://api.spotify.com/v1";

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handlers = {
    play: () => playSong(msg.song, msg.artist),
    login: () => login().then(() => ({ ok: true })),
    logout: () => chrome.storage.local.remove(TOKEN_KEYS).then(() => ({ ok: true })),
    status: () => getStatus(),
  };
  const h = handlers[msg.type];
  if (!h) return false;
  h().then(sendResponse).catch((e) => sendResponse({ ok: false, error: e.message || String(e) }));
  return true; // async
});

// ---------- Auth ----------

function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function getClientId() {
  const { clientId } = await chrome.storage.local.get("clientId");
  if (!clientId) throw new Error("Keine Spotify Client ID eingetragen. Öffne die Einstellungen der Erweiterung.");
  return clientId;
}

async function login() {
  const clientId = await getClientId();
  const redirectUri = chrome.identity.getRedirectURL();
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(64)));
  const challenge = base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(16)));

  const authUrl = "https://accounts.spotify.com/authorize?" + new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    code_challenge_method: "S256",
    code_challenge: challenge,
    scope: SCOPES,
    state,
  });

  const result = await chrome.identity.launchWebAuthFlow({ url: authUrl, interactive: true });
  const params = new URL(result).searchParams;
  if (params.get("error")) throw new Error("Spotify-Login abgelehnt: " + params.get("error"));
  if (params.get("state") !== state) throw new Error("Login fehlgeschlagen (state stimmt nicht).");

  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: params.get("code"),
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: verifier,
    }),
  });
  if (!res.ok) throw new Error("Token-Abruf fehlgeschlagen: " + (await res.text()));
  await saveTokens(await res.json());
}

async function saveTokens(t) {
  const data = {
    scopes: SCOPES,
    accessToken: t.access_token,
    expiresAt: Date.now() + (t.expires_in - 60) * 1000,
  };
  if (t.refresh_token) data.refreshToken = t.refresh_token;
  await chrome.storage.local.set(data);
}

async function refresh() {
  const { refreshToken } = await chrome.storage.local.get("refreshToken");
  if (!refreshToken) return false;
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: await getClientId(),
    }),
  });
  if (!res.ok) {
    await chrome.storage.local.remove(TOKEN_KEYS);
    return false;
  }
  await saveTokens(await res.json());
  return true;
}

const TOKEN_KEYS = ["accessToken", "refreshToken", "expiresAt", "scopes"];

async function getToken() {
  const { accessToken, expiresAt, scopes } = await chrome.storage.local.get(["accessToken", "expiresAt", "scopes"]);
  if (scopes !== SCOPES) {
    // Berechtigungen wurden geändert → einmal neu einloggen
    await chrome.storage.local.remove(TOKEN_KEYS);
    await login();
    return (await chrome.storage.local.get("accessToken")).accessToken;
  }
  if (accessToken && Date.now() < expiresAt) return accessToken;
  if (await refresh()) return (await chrome.storage.local.get("accessToken")).accessToken;
  await login(); // öffnet das Spotify-Login-Fenster
  return (await chrome.storage.local.get("accessToken")).accessToken;
}

async function api(path, options = {}, retry = true) {
  const token = await getToken();
  const res = await fetch(API + path, {
    ...options,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", ...(options.headers || {}) },
  });
  if (res.status === 401 && retry) {
    await chrome.storage.local.remove(["accessToken", "expiresAt"]);
    return api(path, options, false);
  }
  if (res.status === 403 && retry) {
    let m = "";
    try { m = (await res.clone().json()).error?.message || ""; } catch (_) {}
    if (/scope/i.test(m)) {
      // Token hat zu wenige Rechte → neu einloggen und einmal wiederholen
      await chrome.storage.local.remove(TOKEN_KEYS);
      await login();
      return api(path, options, false);
    }
  }
  return res;
}

// Liest die Fehlermeldung aus einer Spotify-Antwort und übersetzt die häufigen Fälle.
async function explain(res, what) {
  let msg = "";
  try { const j = await res.clone().json(); msg = j.error?.message || j.error_description || ""; } catch (_) {
    try { msg = (await res.text()).slice(0, 200); } catch (_) {}
  }
  let hint = "";
  if (res.status === 403) {
    if (/scope/i.test(msg)) hint = "Der Login hat die nötige Berechtigung nicht erhalten. In den Einstellungen „Trennen“ und neu verbinden.";
    else if (/premium/i.test(msg)) hint = "Spotify Premium fehlt (für Entwickler-Apps braucht der Besitzer der App Premium).";
    else if (/user.*(not|registered)|developer dashboard/i.test(msg)) hint = "Dieser Spotify-Account ist nicht für die App freigeschaltet: im Spotify-Dashboard unter „User Management“ eintragen oder mit dem Account einloggen, der die App angelegt hat.";
    else hint = "Prüfe: Ist der eingeloggte Spotify-Account derselbe, der die App im Dashboard angelegt hat, und hat er Premium?";
  }
  if (res.status === 429) hint = "Zu viele Anfragen – kurz warten.";
  return `${what} fehlgeschlagen (${res.status}${msg ? ": " + msg : ""}). ${hint}`.trim();
}

async function getStatus() {
  const { clientId, refreshToken } = await chrome.storage.local.get(["clientId", "refreshToken"]);
  return { ok: true, clientId: clientId || "", loggedIn: !!refreshToken, redirectUri: chrome.identity.getRedirectURL() };
}

// ---------- Suche & Wiedergabe ----------

const norm = (s) => (s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

async function search(q) {
  const res = await api("/search?" + new URLSearchParams({ q, type: "track", limit: "10" }));
  if (!res.ok) throw new Error(await explain(res, "Spotify-Suche"));
  return (await res.json()).tracks?.items || [];
}

function pickBest(items, song, artist) {
  const s = norm(song), a = norm(artist);
  const score = (t) => {
    let p = 0;
    const tn = norm(t.name), an = t.artists.map((x) => norm(x.name));
    if (an.includes(a)) p += 4; else if (an.some((x) => x.includes(a) || a.includes(x))) p += 2;
    if (tn === s) p += 3; else if (tn.startsWith(s) || tn.includes(s)) p += 1;
    if (/\b(live|karaoke|instrumental|cover|remix)\b/.test(tn) && !/\b(live|remix)\b/.test(s)) p -= 1;
    return p;
  };
  return items.map((t, i) => ({ t, p: score(t) - i * 0.01 })).sort((x, y) => y.p - x.p)[0]?.t;
}

async function findTrack(song, artist) {
  let items = artist ? await search(`track:"${song}" artist:"${artist}"`) : [];
  if (!items.length) items = await search(`${song} ${artist || ""}`.trim());
  if (!items.length) return null;
  return pickBest(items, song, artist);
}

async function playSong(song, artist) {
  if (!song) return { ok: false, error: "Songtitel konnte auf der Seite nicht erkannt werden." };

  const track = await findTrack(song, artist);
  if (!track) return { ok: false, error: `„${song}“ wurde auf Spotify nicht gefunden.` };
  const label = `${track.name} – ${track.artists.map((a) => a.name).join(", ")}`;

  const devRes = await api("/me/player/devices");
  if (!devRes.ok) return { ok: false, error: await explain(devRes, "Geräteabfrage") };
  const devices = (await devRes.json()).devices || [];
  const device = devices.find((d) => d.is_active) || devices.find((d) => d.type === "Computer") || devices[0];
  if (!device) return { ok: false, noDevice: true, uri: track.uri, label, error: "Kein Spotify-Gerät gefunden. Öffne Spotify (App oder Web-Player) und klicke nochmal." };

  const playRes = await api("/me/player/play?device_id=" + encodeURIComponent(device.id), {
    method: "PUT",
    body: JSON.stringify({ uris: [track.uri] }),
  });
  if (playRes.ok || playRes.status === 204) return { ok: true, label, device: device.name };

  let reason = "";
  try { reason = (await playRes.clone().json()).error?.reason || ""; } catch (_) {}
  if (playRes.status === 403) return { ok: false, error: await explain(playRes, "Wiedergabe") };
  if (playRes.status === 404 || reason === "NO_ACTIVE_DEVICE") return { ok: false, noDevice: true, uri: track.uri, label, error: "Spotify-Gerät nicht erreichbar. Öffne Spotify und klicke nochmal." };
  return { ok: false, error: `Wiedergabe fehlgeschlagen (${playRes.status} ${reason}).` };
}
