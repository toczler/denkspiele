# Denkspiele

Sechs klassische Denkspiele, die komplett im Browser laufen: Schach, Skat, Dame (international), Mühle, Kugelschub
und Tonfolge. Jedes Spiel hat einen Computergegner oder eine Bestenliste. Reines HTML, CSS und JavaScript: kein
Bauschritt, kein Server, keine Konten, keine Anfragen an fremde Server.

**Online spielen:** https://toczler.github.io/denkspiele/

| Spiel | Kurz |
|---|---|
| **Schach** | eigene Engine im Web Worker, fünf Stufen, Tipps, Bewertung, PGN, Zugeingabe mit deutschen Kürzeln, **Blindschach** |
| **Skat** | gegen zwei Computer: Reizen, Skat/Hand, Drücken, Ansage, Abrechnung mit Spitzen, Spielliste, **Trainer** |
| **Dame** | international 10×10: Mehrheitsregel, fliegende Damen, Mehrfachschlag Feld für Feld, Feldnummern 1–50, Remisregeln |
| **Mühle** | Setzen, Ziehen, Springen; KI mit Alpha-Beta in drei Stufen; Remis bei Wiederholung oder 50 Zügen ohne Schlag |
| **Kugelschub** | Sechseckbrett, 14 Kugeln je Seite, 1–3 Kugeln in Reihe oder seitwärts ziehen, mit Überzahl schieben; wer zuerst sechs gegnerische Kugeln hinausschiebt, gewinnt |
| **Tonfolge** | Farb- und Tonfolge merken: klassisch, rückwärts oder neu gemischt; Bestenliste je Modus |

**Lokal:** `index.html` im Browser öffnen. Für Schach besser über einen kleinen Server
(`python3 -m http.server 8765`, dann http://localhost:8765/), weil manche Browser Web Worker bei `file://` sperren.

Spielstände liegen nur im Browser (`localStorage`, Präfix `denkspiele:`).

Ausführlich (englisch): [README.md](README.md). Lizenz: MIT, `vendor/chess.js` unter BSD 2-Clause.
