const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);

function show(text, ok = true) {
  $("msg").textContent = text;
  $("msg").className = ok ? "ok" : "err";
}

async function refresh() {
  const s = await send({ type: "status" });
  $("redirect").textContent = s.redirectUri;
  if (!$("clientId").value) $("clientId").value = s.clientId;
  $("status").textContent = s.loggedIn ? "verbunden ✓" : "nicht verbunden";
}

$("copy").onclick = async () => {
  await navigator.clipboard.writeText($("redirect").textContent);
  show("Redirect URI kopiert.");
};

$("save").onclick = async () => {
  const id = $("clientId").value.trim();
  if (!/^[a-f0-9]{32}$/i.test(id)) return show("Die Client ID sollte 32 Zeichen (0–9, a–f) lang sein.", false);
  await chrome.storage.local.set({ clientId: id });
  await chrome.storage.local.remove(["accessToken", "refreshToken", "expiresAt", "scopes"]);
  show("Gespeichert. Jetzt „Mit Spotify verbinden“ klicken.");
  refresh();
};

$("login").onclick = async () => {
  show("Spotify-Login wird geöffnet …");
  const r = await send({ type: "login" });
  r.ok ? show("Verbunden! Du kannst jetzt auf Ultimate Guitar loslegen.") : show(r.error, false);
  refresh();
};

$("logout").onclick = async () => {
  await send({ type: "logout" });
  show("Verbindung getrennt.");
  refresh();
};

refresh();
