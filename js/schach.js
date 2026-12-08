// schach.js – chess UI: rules via chess.js, computer moves via schach-engine.js (worker or main thread)
(() => {
  const FIG = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
  const STUFEN = [
    { name: "Anfänger", tiefe: 1, zeit: 200, rauschen: 180 },
    { name: "Leicht", tiefe: 2, zeit: 300, rauschen: 50 },
    { name: "Mittel", tiefe: 4, zeit: 700, rauschen: 12 },
    { name: "Stark", tiefe: 8, zeit: 1500, rauschen: 0 },
    { name: "Meister", tiefe: 30, zeit: 4000, rauschen: 0 }
  ];
  const LINIEN = "abcdefgh";
  const DE = { N: "S", B: "L", R: "T", Q: "D", K: "K" };
  const deutsch = (san) => san.replace(/^[NBRQK]/, (x) => DE[x]).replace(/=([NBRQ])/, (m, x) => "=" + DE[x]);

  const spiel = new Chess();
  let ansicht = null;       // index in the history while browsing (null = current position)
  let auswahl = null;
  let gedreht = false;
  let tipp = null;
  let denkt = false;
  let auftrag = 0;
  let wertung = null;       // from White's view (pawn units) or mate

  // ---------- engine: worker if possible, otherwise main thread ----------
  let worker = null;
  const offen = new Map();
  try{
    worker = new Worker("js/schach-engine.js");
    worker.onmessage = (e) => { const r = offen.get(e.data.id); if (r){ offen.delete(e.data.id); r(e.data); } };
    worker.onerror = () => { worker = null; offen.forEach((r, id) => { offen.delete(id); r(null); }); };
  }catch(_){ worker = null; }

  function rechne(fen, stufe){
    const frueher = fenVerlauf();
    const id = ++auftrag;
    if (worker){
      return new Promise((resolve) => {
        offen.set(id, (r) => resolve(r ? { ...r, id } : direkt()));
        worker.postMessage({ id, fen, stufe, frueher });
      });
    }
    return direkt();
    function direkt(){
      return new Promise((resolve) => setTimeout(() => resolve({ ...SchachEngine.suche(fen, stufe, frueher), id }), 30));
    }
  }

  function fenVerlauf(){
    const c = new Chess();
    const liste = [c.fen()];
    for (const m of spiel.history()){ c.move(m); liste.push(c.fen()); }
    liste.pop();
    return liste;
  }

  // ---------- helpers ----------
  const meineFarbe = () => $("farbe").value;
  const istComputer = (f) => meineFarbe() !== "beide" && meineFarbe() !== f;
  const sichtSpiel = () => {
    if (ansicht === null) return spiel;
    const c = new Chess();
    spiel.history().slice(0, ansicht).forEach((m) => c.move(m));
    return c;
  };

  function speichere(){ Speicher.speichere("schach.partie", { pgn: spiel.pgn(), farbe: meineFarbe(), stufe: $("stufe").value }); }

  // ---------- drawing ----------
  function zeichne(){
    const s = sichtSpiel();
    const hist = spiel.history({ verbose: true });
    const letzter = ansicht === null ? hist[hist.length - 1] : hist[ansicht - 1];
    const ziele = new Map();
    if (auswahl) spiel.moves({ square: auswahl, verbose: true }).forEach((m) => ziele.set(m.to, m));
    const html = [];
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++){
      const rr = gedreht ? r : 7 - r, cc = gedreht ? 7 - c : c;
      const feld = LINIEN[cc] + (rr + 1);
      const hell = (rr + cc) % 2 === 1;
      const fig = s.get(feld);
      const kl = ["f", hell ? "h" : "d"];
      if (letzter && (letzter.from === feld || letzter.to === feld)) kl.push("letzt");
      if (auswahl === feld) kl.push("wahl");
      if (tipp && (tipp.slice(0, 2) === feld || tipp.slice(2, 4) === feld)) kl.push("tipp");
      if (ziele.has(feld)){ kl.push("ziel"); if (fig) kl.push("belegt"); }
      if (fig && fig.type === "k" && fig.color === s.turn() && s.in_check()) kl.push("schach");
      let inhalt = "";
      if (c === 0) inhalt += `<span class="koord rang">${rr + 1}</span>`;
      if (r === 7) inhalt += `<span class="koord linie">${LINIEN[cc]}</span>`;
      if (fig) inhalt += `<span class="fig ${fig.color}">${FIG[fig.type]}</span>`;
      html.push(`<div class="${kl.join(" ")}" data-feld="${feld}">${inhalt}</div>`);
    }
    $("brett").innerHTML = html.join("");
    $("brett").classList.toggle("blind", $("blind").checked);

    // move list
    const san = spiel.history();
    const zl = [];
    for (let i = 0; i < san.length; i += 2){
      zl.push(`<span class="nr">${i / 2 + 1}.</span>`);
      zl.push(`<span data-i="${i + 1}" class="${aktiv(i + 1) ? "an" : ""}">${deutsch(san[i])}</span>`);
      zl.push(san[i + 1] ? `<span data-i="${i + 2}" class="${aktiv(i + 2) ? "an" : ""}">${deutsch(san[i + 1])}</span>` : "<span></span>");
    }
    $("zugliste").innerHTML = zl.join("") || '<span class="muted" style="grid-column:1/-1">Noch keine Züge</span>';
    $("zugliste").scrollTop = $("zugliste").scrollHeight;
    if (document.activeElement !== $("pgn")) $("pgn").value = spiel.pgn();

    // status
    const wer = spiel.turn() === "w" ? "Weiß" : "Schwarz";
    let st;
    if (spiel.in_checkmate()) st = `Schachmatt – ${spiel.turn() === "w" ? "Schwarz" : "Weiß"} gewinnt`;
    else if (spiel.in_stalemate()) st = "Patt – Remis";
    else if (spiel.in_threefold_repetition()) st = "Dreifache Wiederholung – Remis";
    else if (spiel.insufficient_material()) st = "Zu wenig Material – Remis";
    else if (spiel.in_draw()) st = "50-Züge-Regel – Remis";
    else if (denkt) st = `${wer} (Computer) denkt …`;
    else st = `${wer} ist am Zug${spiel.in_check() ? " – Schach!" : ""}`;
    if (ansicht !== null) st += ` · Ansicht Zug ${ansicht}`;
    $("status").textContent = st;

    // evaluation
    const zeig = $("zeigeEval").checked;
    $("evalbalken").hidden = !zeig;
    if (zeig && wertung){
      const text = wertung.matt !== null ? `Matt in ${Math.abs(wertung.matt)} für ${wertung.matt > 0 ? "Weiß" : "Schwarz"}` : (wertung.cp > 0 ? "+" : "") + (wertung.cp / 100).toFixed(2);
      $("evalText").textContent = text;
      const anteil = wertung.matt !== null ? (wertung.matt > 0 ? 100 : 0) : 50 + 50 * Math.tanh(wertung.cp / 600);
      $("evalWeiss").style.height = anteil + "%";
    }else $("evalText").textContent = "";
    $("evalbalken").style.transform = gedreht ? "rotate(180deg)" : "";
    $("zurueck").disabled = denkt || !san.length;
  }
  const aktiv = (i) => (ansicht === null ? spiel.history().length : ansicht) === i;

  // ---------- moves ----------
  function nachZug(){
    auswahl = null; tipp = null; ansicht = null;
    speichere();
    zeichne();
    if (spiel.game_over()){
      setTimeout(() => zeigeOverlay("Partie beendet", $("status").textContent, [{ text: "Neue Partie", onClick: neuePartie }, { text: "Brett ansehen" }]), 300);
      return;
    }
    if ($("zeigeEval").checked) bewerten();
    computerZug();
  }

  async function bewerten(){
    const fen = spiel.fen();
    const r = await rechne(fen, { tiefe: 30, zeit: 700 });
    if (spiel.fen() !== fen || !r) return;
    const vz = spiel.turn() === "w" ? 1 : -1;
    wertung = { cp: r.wert * vz, matt: r.matt !== null ? r.matt * vz : null };
    zeichne();
  }

  async function computerZug(){
    if (denkt || spiel.game_over() || !istComputer(spiel.turn())) return;
    denkt = true;
    zeichne();
    const fen = spiel.fen();
    const [r] = await Promise.all([rechne(fen, STUFEN[Number($("stufe").value)]), warte(350)]);
    denkt = false;
    if (!r || spiel.fen() !== fen || !r.zug){ zeichne(); return; }
    spiel.move({ from: r.zug.slice(0, 2), to: r.zug.slice(2, 4), promotion: r.zug[4] || "q" });
    nachZug();
  }

  function waehleUmwandlung(farbe){
    return new Promise((resolve) => {
      zeigeOverlay("Umwandlung", "In welche Figur?", ["q", "r", "b", "n"].map((t) => ({ text: FIG[t], onClick: () => resolve(t) })));
      document.querySelectorAll("#overlay .zeile").forEach((z) => z.classList.add("umwandlung"));
      document.querySelectorAll("#overlay .fig, #overlay button").forEach((b) => { b.style.color = farbe === "w" ? "#fff" : "#111"; b.style.background = farbe === "w" ? "#6b7280" : "#e5e7eb"; });
    });
  }

  async function klick(feld){
    if (ansicht !== null){ ansicht = null; zeichne(); return; }
    if (denkt || spiel.game_over() || istComputer(spiel.turn())) return;
    const fig = spiel.get(feld);
    if (auswahl){
      const ziele = spiel.moves({ square: auswahl, verbose: true }).filter((m) => m.to === feld);
      if (ziele.length){
        let promotion;
        if (ziele[0].flags.includes("p")) promotion = await waehleUmwandlung(spiel.turn());
        spiel.move({ from: auswahl, to: feld, promotion });
        nachZug();
        return;
      }
    }
    auswahl = fig && fig.color === spiel.turn() && auswahl !== feld ? feld : null;
    zeichne();
  }

  // text input: convert German piece letters, case-insensitive
  function eingabeZug(){
    const roh = $("zugEingabe").value.trim();
    if (!roh) return;
    if (denkt || spiel.game_over() || istComputer(spiel.turn())) return;
    let t = roh.replace(/0/g, "O").replace(/^([KDTLS])/, (m) => ({ K: "K", D: "Q", T: "R", L: "B", S: "N" })[m]);
    t = t.replace(/=([DTLS])/, (m, x) => "=" + ({ D: "Q", T: "R", L: "B", S: "N" })[x]);
    let zug = spiel.move(t, { sloppy: true });
    if (!zug && /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(t)) zug = spiel.move({ from: t.slice(0, 2).toLowerCase(), to: t.slice(2, 4).toLowerCase(), promotion: (t[4] || "q").toLowerCase() });
    if (!zug){ setzeHinweis($("hinweis"), `„${roh}“ ist kein legaler Zug.`, "fehler"); return; }
    setzeHinweis($("hinweis"), "");
    $("zugEingabe").value = "";
    nachZug();
  }

  async function zeigeTipp(){
    if (denkt || spiel.game_over()) return;
    setzeHinweis($("hinweis"), "Suche besten Zug …");
    const fen = spiel.fen();
    const r = await rechne(fen, { tiefe: 30, zeit: 1500 });
    if (!r || spiel.fen() !== fen) return;
    tipp = r.zug;
    const c = new Chess(fen);
    const m = c.move({ from: r.zug.slice(0, 2), to: r.zug.slice(2, 4), promotion: r.zug[4] || "q" });
    setzeHinweis($("hinweis"), `Tipp: ${m ? deutsch(m.san) : r.zug}` + (r.matt !== null && r.matt > 0 ? ` (Matt in ${r.matt})` : ""), "gut");
    zeichne();
  }

  function zurueck(){
    if (denkt) return;
    spiel.undo();
    if (istComputer(spiel.turn()) && spiel.history().length) spiel.undo();
    auswahl = null; tipp = null; ansicht = null; wertung = null;
    speichere();
    zeichne();
    computerZug();
  }

  function neuePartie(){
    auftrag++;
    denkt = false;
    spiel.reset();
    auswahl = null; tipp = null; ansicht = null; wertung = null;
    gedreht = meineFarbe() === "b";
    setzeHinweis($("hinweis"), "");
    speichere();
    zeichne();
    computerZug();
  }

  function blaettern(ziel){
    const n = spiel.history().length;
    ansicht = Math.max(0, Math.min(n, ziel));
    if (ansicht === n) ansicht = null;
    auswahl = null;
    zeichne();
  }

  // ---------- wiring ----------
  $("brett").addEventListener("click", (e) => { const f = e.target.closest(".f"); if (f) klick(f.dataset.feld); });
  $("neu").addEventListener("click", neuePartie);
  $("zurueck").addEventListener("click", zurueck);
  $("tipp").addEventListener("click", zeigeTipp);
  $("drehen").addEventListener("click", () => { gedreht = !gedreht; zeichne(); });
  $("farbe").addEventListener("change", () => { gedreht = meineFarbe() === "b"; speichere(); zeichne(); computerZug(); });
  $("stufe").addEventListener("change", speichere);
  $("zeigeEval").addEventListener("change", () => { zeichne(); if ($("zeigeEval").checked) bewerten(); });
  $("blind").addEventListener("change", () => { zeichne(); if ($("blind").checked) $("zugEingabe").focus(); });
  $("zugOk").addEventListener("click", eingabeZug);
  $("zugEingabe").addEventListener("keydown", (e) => { if (e.key === "Enter") eingabeZug(); });
  $("zugliste").addEventListener("click", (e) => { const i = e.target.dataset?.i; if (i) blaettern(Number(i)); });
  $("anfang").addEventListener("click", () => blaettern(0));
  $("vor1").addEventListener("click", () => blaettern((ansicht ?? spiel.history().length) - 1));
  $("nach1").addEventListener("click", () => blaettern((ansicht ?? spiel.history().length) + 1));
  $("ende").addEventListener("click", () => blaettern(spiel.history().length));
  $("pgnKopieren").addEventListener("click", () => { navigator.clipboard?.writeText(spiel.pgn()).then(() => setzeHinweis($("hinweis"), "PGN kopiert.", "gut")).catch(() => {}); });
  $("pgnLaden").addEventListener("click", () => {
    const text = $("pgn").value.trim();
    const probe = new Chess();
    if (!probe.load_pgn(text, { sloppy: true })){ setzeHinweis($("hinweis"), "PGN konnte nicht gelesen werden.", "fehler"); return; }
    auftrag++; denkt = false;
    spiel.load_pgn(text, { sloppy: true });
    $("farbe").value = "beide";
    nachZug();
    setzeHinweis($("hinweis"), "Partie geladen – du spielst jetzt beide Seiten. Mit ◀ ▶ nachspielen.", "gut");
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
    if (e.key === "ArrowLeft") blaettern((ansicht ?? spiel.history().length) - 1);
    if (e.key === "ArrowRight") blaettern((ansicht ?? spiel.history().length) + 1);
  });

  // continue the saved game
  const alt = Speicher.lade("schach.partie");
  if (alt){
    $("farbe").value = alt.farbe || "w";
    $("stufe").value = alt.stufe || "2";
    if (alt.pgn) spiel.load_pgn(alt.pgn);
  }
  gedreht = meineFarbe() === "b";
  zeichne();
  computerZug();
})();
