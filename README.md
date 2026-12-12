# Tab2Play
> Ultimate-Guitar-Tab öffnen → ein Klick → Song läuft in Spotify.

Chrome-Erweiterung: Auf jeder Tab-/Akkordseite von **Ultimate Guitar** erscheint oben rechts ein grüner Button. Ein Klick (oder `Alt+P`) sucht den Song auf Spotify und spielt ihn **direkt auf deinem Spotify-Gerät** ab (Desktop-App, Web-Player, Handy, Lautsprecher …).

## Voraussetzungen

- Chrome, Edge, Brave o. Ä. (Chromium-basiert)
- **Spotify Premium** (die Spotify-API steuert die Wiedergabe nur mit Premium; seit Feb. 2026 braucht man Premium auch für eigene Entwickler-Apps)
- Funktioniert nur auf der **Website** von Ultimate Guitar, nicht in der UG-App

## Installation (ca. 5 Minuten)

1. Repo herunterladen (Code → Download ZIP) und entpacken – oder `git clone`.
2. In Chrome `chrome://extensions` öffnen → oben rechts **Entwicklermodus** an → **Entpackte Erweiterung laden** → den Ordner `extension/` wählen.
3. Auf das Erweiterungs-Icon klicken → die Einstellungsseite öffnet sich.
4. Unter [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) eine App anlegen:
   - Name/Beschreibung beliebig, „Web API“ anhaken
   - **Redirect URI:** `https://mcnfninappdbalhahpiaojmbndokcoko.chromiumapp.org/`
     (steht auch auf der Einstellungsseite zum Kopieren – die Extension-ID ist über den `key` im Manifest fest)
5. **Client ID** aus dem Dashboard in die Einstellungsseite einfügen → Speichern → **Mit Spotify verbinden**.
6. Spotify irgendwo öffnen, einen Tab auf Ultimate Guitar aufrufen, grünen Button drücken. 🎸

## Wie es funktioniert

| Datei | Aufgabe |
|---|---|
| `content.js` | Liest Songtitel + Künstler aus dem Seitentitel (Fallback: URL), blendet den Button ein |
| `background.js` | Spotify-Login (OAuth PKCE, kein Secret nötig), Token-Refresh, Suche (`/v1/search`), Wiedergabe (`/v1/me/player/play`) |
| `options.html/js` | Einstellungen: Client ID, Login/Logout |

- Bester Treffer: Künstler- und Titelabgleich, Live-/Karaoke-/Cover-Versionen werden abgewertet.
- Gerätewahl: aktives Gerät → sonst Computer → sonst erstes verfügbares.
- Die Tokens bleiben lokal in `chrome.storage.local`.

## Bekannte Grenzen

- Wenn Ultimate Guitar das Format des Seitentitels ändert, greift die Erkennung über die URL (`/tab/künstler/song-chords-123`).
- Ist gar kein Spotify-Gerät offen, bietet der Button einen Link zum Öffnen der Spotify-App an; danach einfach nochmal klicken.
- Spotify-Entwickler-Apps im Development Mode sind auf wenige freigeschaltete Nutzer beschränkt – für den Eigengebrauch kein Problem.

## Rechtliches (kurz, keine Rechtsberatung)

Die Erweiterung kopiert oder speichert keine Inhalte von Ultimate Guitar. Sie liest nur lokal im eigenen Browser den Seitentitel und blendet einen Button ein – ähnlich wie viele Erweiterungen im Chrome Web Store. Spotify wird über die offizielle Web-API für den privaten, nicht kommerziellen Gebrauch genutzt. Vor einer Veröffentlichung im Web Store sollten die Nutzungsbedingungen beider Dienste geprüft werden.

## Lizenz

[MIT](LICENSE). Ultimate Guitar und Spotify sind Marken ihrer jeweiligen Inhaber; Tab2Play ist mit keinem der beiden Dienste verbunden.
