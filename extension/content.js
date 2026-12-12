// Tab2Play – Content Script
// Erkennt Songtitel + Künstler auf Ultimate-Guitar-Tabseiten und blendet einen Play-Button ein.

(() => {
  const TYPE_WORDS = /\s+(chords?|tabs?|bass|ukulele|guitar|pro|power|drums?|official|video|solo|intro|&|and)$/i;

  function cleanSong(s) {
    s = s.replace(/^\(\d+\)\s*/, "")              // Benachrichtigungszähler "(1) "
         .replace(/^official\s+/i, "")              // "Official Wanted Dead Or Alive"
         .replace(/\(ver(sion)?\s*\d+\)/gi, " ")
         .replace(/\s+/g, " ").trim();
    let prev;
    do { prev = s; s = s.replace(TYPE_WORDS, "").trim(); } while (s !== prev);
    return s;
  }

  const BY_RE = /^(.*)\s+by\s+(.+?)(?:\s*(?:@|\||–|-)\s*Ultimate.*)?$/i;

  function parse(text) {
    const m = (text || "").replace(/\s+/g, " ").trim().match(BY_RE);
    if (!m) return null;
    const song = cleanSong(m[1]);
    const artist = m[2].replace(/\s*(?:@|\|).*$/, "").trim();
    return song && artist ? { song: titleCase(song), artist } : null;
  }

  function fromHeading() {
    // Überschrift der Seite, z. B. "Official Wanted Dead Or Alive Tab by Bon Jovi"
    for (const h of document.querySelectorAll("h1")) {
      const r = parse(h.textContent);
      if (r) return r;
    }
    return null;
  }

  const titleCase = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(\-])\p{L}/gu, (m) => m.toUpperCase()) : s);

  function fromTitle() {
    // z. B. "(1) WONDERWALL CHORDS (ver 2) by Oasis @ Ultimate-Guitar.Com"
    return parse(document.title);
  }

  function fromUrl() {
    // z. B. /tab/oasis/wonderwall-chords-27596
    const m = location.pathname.match(/^\/tab\/([^/]+)\/([^/?#]+)/);
    if (!m) return null;
    const unslug = (x) => decodeURIComponent(x).replace(/-\d+$/, "").replace(/-/g, " ").trim();
    const song = cleanSong(unslug(m[2]).replace(/\s+ver\s+\d+$/i, ""));
    return song ? { song: titleCase(song.toUpperCase()), artist: titleCase(unslug(m[1]).toUpperCase()) } : null;
  }

  const isTabPage = () => /^\/tab\//.test(location.pathname);
  const getSongInfo = () => fromHeading() || fromTitle() || fromUrl();

  // ---------- UI (Shadow DOM, damit UG-Styles nicht reinfunken) ----------

  let host, btn, label, toastEl;

  function buildUi() {
    host = document.createElement("div");
    host.id = "ug-spotify-host";
    host.style.cssText = "position:fixed;top:84px;right:18px;z-index:2147483646;";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host { all: initial; }
        .wrap { display:flex; flex-direction:column; align-items:flex-end; gap:8px; font-family: system-ui, -apple-system, Segoe UI, sans-serif; }
        button {
          display:flex; align-items:center; gap:8px; border:0; cursor:pointer;
          background:#1DB954; color:#fff; font: 600 14px/1 system-ui, sans-serif;
          padding:10px 14px; border-radius:999px; box-shadow:0 4px 14px rgba(0,0,0,.3);
          max-width:320px; transition: transform .1s, background .15s;
        }
        button:hover { background:#1ed760; transform: scale(1.03); }
        button:disabled { opacity:.7; cursor:wait; }
        svg { flex:none; }
        .lbl { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .toast {
          background:#181818; color:#fff; font:13px/1.4 system-ui, sans-serif; padding:10px 12px;
          border-radius:10px; max-width:300px; box-shadow:0 4px 14px rgba(0,0,0,.35); display:none;
        }
        .toast.err { border-left:4px solid #e22134; }
        .toast.ok { border-left:4px solid #1DB954; }
        .toast a { color:#1ed760; }
      </style>
      <div class="wrap">
        <button title="In Spotify abspielen (Alt+P)">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24zm5.5 17.3a.75.75 0 0 1-1 .25c-2.8-1.7-6.4-2.1-10.6-1.2a.75.75 0 1 1-.3-1.5c4.6-1 8.6-.6 11.7 1.3.4.2.5.7.2 1.1zm1.5-3.3a.9.9 0 0 1-1.3.3c-3.2-2-8.1-2.6-11.9-1.4a.9.9 0 1 1-.5-1.8c4.3-1.3 9.7-.7 13.4 1.6.4.3.5.9.3 1.3zm.1-3.4C15.3 8.3 8.9 8.1 5.2 9.2a1.1 1.1 0 1 1-.6-2.1c4.2-1.3 11.3-1 15.7 1.6a1.1 1.1 0 0 1-1.2 1.9z"/></svg>
          <span class="lbl">In Spotify abspielen</span>
        </button>
        <div class="toast"></div>
      </div>`;
    btn = root.querySelector("button");
    label = root.querySelector(".lbl");
    toastEl = root.querySelector(".toast");
    btn.addEventListener("click", play);
    document.documentElement.appendChild(host);
  }

  let toastTimer;
  function toast(html, kind = "ok", ms = 4000) {
    toastEl.className = "toast " + kind;
    toastEl.innerHTML = html;
    toastEl.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.style.display = "none"), ms);
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  async function play() {
    const info = getSongInfo();
    if (!info) return toast("Songtitel konnte auf dieser Seite nicht erkannt werden.", "err");
    btn.disabled = true;
    label.textContent = "Suche …";
    try {
      const r = await chrome.runtime.sendMessage({ type: "play", song: info.song, artist: info.artist });
      if (r?.ok) {
        toast(`▶ ${esc(r.label)}<br><small>auf ${esc(r.device)}</small>`, "ok");
      } else if (r?.noDevice && r.uri) {
        toast(`${esc(r.error)}<br><a href="${esc(r.uri)}">Spotify-App öffnen</a>`, "err", 9000);
      } else {
        toast(esc(r?.error || "Unbekannter Fehler."), "err", 7000);
      }
    } catch (e) {
      toast("Erweiterung nicht erreichbar – Seite neu laden. (" + esc(e.message) + ")", "err", 7000);
    } finally {
      btn.disabled = false;
      update();
    }
  }

  function update() {
    const show = isTabPage();
    if (show && !host) buildUi();
    if (!host) return;
    host.style.display = show ? "" : "none";
    const info = show && getSongInfo();
    if (info && !btn.disabled) {
      label.textContent = `${info.song} abspielen`;
      btn.title = `„${info.song}“ von ${info.artist} in Spotify abspielen (Alt+P)`;
    }
  }

  // UG lädt Seiten teils ohne Reload nach → URL/Titel beobachten
  let lastKey = "";
  setInterval(() => {
    const key = location.href + "|" + document.title;
    if (key !== lastKey) { lastKey = key; update(); }
  }, 800);

  document.addEventListener("keydown", (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyP" && isTabPage() && btn) {
      e.preventDefault();
      play();
    }
  });

  update();
})();
