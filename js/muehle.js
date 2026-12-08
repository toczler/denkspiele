// muehle.js – Nine Men's Morris: rules, AI (negamax + alpha-beta, iterative deepening), undo
(() => {
  const POS = [
    [5,5],[50,5],[95,5],[95,50],[95,95],[50,95],[5,95],[5,50],
    [20,20],[50,20],[80,20],[80,50],[80,80],[50,80],[20,80],[20,50],
    [35,35],[50,35],[65,35],[65,50],[65,65],[50,65],[35,65],[35,50]
  ];
  const NAMEN = [
    "a7","d7","g7","g4","g1","d1","a1","a4",
    "b6","d6","f6","f4","f2","d2","b2","b4",
    "c5","d5","e5","e4","e3","d3","c3","c4"
  ];
  const NACHBARN = [
    [1,7],[0,2,9],[1,3],[2,4,11],[3,5],[4,6,13],[5,7],[0,6,15],
    [9,15],[8,10,1,17],[9,11],[10,12,3,19],[11,13],[12,14,5,21],[13,15],[14,8,7,23],
    [17,23],[16,18,9],[17,19],[18,20,11],[19,21],[20,22,13],[21,23],[22,16,15]
  ];
  const MUEHLEN = [
    [0,1,2],[2,3,4],[4,5,6],[6,7,0],
    [8,9,10],[10,11,12],[12,13,14],[14,15,8],
    [16,17,18],[18,19,20],[20,21,22],[22,23,16],
    [1,9,17],[3,11,19],[5,13,21],[7,15,23]
  ];
  const MUEHLEN_AN = Array.from({ length: 24 }, (_, p) => MUEHLEN.filter((m) => m.includes(p)));
  const GEGNER = { W: "B", B: "W" };
  const NAME = { W: "Weiß", B: "Schwarz" };

  // ---------- rules (pure functions on a state) ----------
  // state: { brett: Array(24) of null|"W"|"B", dran (side to move), hand: {W,B} (pieces in hand), ohneSchlag (moves without capture), ende }
  function neuerZustand(){
    return { brett: Array(24).fill(null), dran: "W", hand: { W: 9, B: 9 }, ohneSchlag: 0 };
  }
  const kopie = (z) => ({ brett: z.brett.slice(), dran: z.dran, hand: { ...z.hand }, ohneSchlag: z.ohneSchlag });
  const anzahl = (brett, f) => brett.reduce((n, v) => n + (v === f ? 1 : 0), 0);
  const inMuehle = (brett, p, f) => MUEHLEN_AN[p].some((m) => m.every((q) => brett[q] === f));

  function schlagbar(brett, f){
    const opp = GEGNER[f];
    const alle = [];
    const frei = [];
    for (let i = 0; i < 24; i++){
      if (brett[i] !== opp) continue;
      alle.push(i);
      if (!inMuehle(brett, i, opp)) frei.push(i);
    }
    return frei.length ? frei : alle;
  }

  function zielfelder(z, von){
    const f = z.dran;
    if (anzahl(z.brett, f) === 3){
      const frei = [];
      for (let i = 0; i < 24; i++) if (z.brett[i] === null) frei.push(i);
      return frei;
    }
    return NACHBARN[von].filter((i) => z.brett[i] === null);
  }

  // all legal moves: {von (null = place), nach, schlag (null|index)}
  function zuege(z){
    const f = z.dran;
    const liste = [];
    const mitSchlag = (von, nach) => {
      const b = z.brett.slice();
      if (von !== null) b[von] = null;
      b[nach] = f;
      if (inMuehle(b, nach, f)) schlagbar(b, f).forEach((s) => liste.push({ von, nach, schlag: s }));
      else liste.push({ von, nach, schlag: null });
    };
    if (z.hand[f] > 0){
      for (let i = 0; i < 24; i++) if (z.brett[i] === null) mitSchlag(null, i);
    }else{
      for (let i = 0; i < 24; i++){
        if (z.brett[i] !== f) continue;
        for (const t of zielfelder(z, i)) mitSchlag(i, t);
      }
    }
    return liste;
  }

  function ausfuehren(z, zug){
    const n = kopie(z);
    const f = z.dran;
    if (zug.von === null) n.hand[f]--;
    else n.brett[zug.von] = null;
    n.brett[zug.nach] = f;
    if (zug.schlag !== null) n.brett[zug.schlag] = null;
    const zugphase = z.hand.W === 0 && z.hand.B === 0;
    n.ohneSchlag = zug.schlag !== null ? 0 : (zugphase ? z.ohneSchlag + 1 : 0);
    n.dran = GEGNER[f];
    return n;
  }

  // result from the view of the side to move: null = still running, else {sieger (winner), grund (reason)}
  function ergebnis(z){
    const f = z.dran;
    if (anzahl(z.brett, f) + z.hand[f] < 3) return { sieger: GEGNER[f], grund: `${NAME[f]} hat weniger als 3 Steine.` };
    if (zuege(z).length === 0) return { sieger: GEGNER[f], grund: `${NAME[f]} kann nicht mehr ziehen.` };
    if (z.ohneSchlag >= 100) return { sieger: null, grund: "50 Züge ohne Schlagen." };
    return null;
  }

  const schluessel = (z) => z.brett.map((v) => v || "-").join("") + z.dran + z.hand.W + z.hand.B;

  // ---------- AI ----------
  function bewertung(z, f){
    const o = GEGNER[f];
    const b = z.brett;
    const steine = (anzahl(b, f) + z.hand[f]) - (anzahl(b, o) + z.hand[o]);
    let offen = 0, muehlen = 0;
    for (const m of MUEHLEN){
      let eig = 0, geg = 0, leer = 0;
      for (const p of m){ if (b[p] === f) eig++; else if (b[p] === o) geg++; else leer++; }
      if (eig === 3) muehlen++; else if (geg === 3) muehlen--;
      if (eig === 2 && leer === 1) offen++; else if (geg === 2 && leer === 1) offen--;
    }
    // count mobility already in the placing phase, otherwise you wall yourself in for the moving phase
    let beweglich = 0, blockiert = 0;
    for (let i = 0; i < 24; i++){
      if (!b[i]) continue;
      const frei = NACHBARN[i].filter((n) => !b[n]).length;
      const vz = b[i] === f ? 1 : -1;
      beweglich += vz * frei;
      if (!frei) blockiert += vz;
    }
    const springt = (x) => anzahl(b, x) === 3 && z.hand[x] === 0;   // with 3 pieces (flying) mobility does not matter
    if (springt(f) || springt(o)){ beweglich = 0; blockiert = 0; }
    const zugphase = z.hand[f] === 0 && z.hand[o] === 0;
    return steine * 100 + muehlen * 8 + offen * 12 + beweglich * (zugphase ? 3 : 2) - blockiert * (zugphase ? 6 : 4);
  }

  const SIEG = 100000;
  let knoten = 0, frist = 0, abgebrochen = false;

  function negamax(z, tiefe, alpha, beta, ply){
    if ((++knoten & 1023) === 0 && performance.now() > frist){ abgebrochen = true; return 0; }
    const e = ergebnis(z);
    if (e) return e.sieger === null ? 0 : -(SIEG - ply);
    if (tiefe === 0) return bewertung(z, z.dran);
    const liste = zuege(z);
    liste.sort((a, b) => (b.schlag !== null) - (a.schlag !== null));
    let best = -Infinity;
    for (const zug of liste){
      const w = -negamax(ausfuehren(z, zug), tiefe - 1, -beta, -alpha, ply + 1);
      if (abgebrochen) return 0;
      if (w > best) best = w;
      if (w > alpha) alpha = w;
      if (alpha >= beta) break;
    }
    return best;
  }

  function besterZug(z, maxTiefe, zeitMs){
    const liste = zuege(z);
    // a little randomness between equal moves
    for (let i = liste.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [liste[i], liste[j]] = [liste[j], liste[i]]; }
    let bester = liste[0];
    frist = performance.now() + zeitMs;
    abgebrochen = false;
    for (let tiefe = 1; tiefe <= maxTiefe; tiefe++){
      let alpha = -Infinity, kandidat = null;
      // try the best move of the previous depth first
      liste.sort((a, b) => (b === bester) - (a === bester));
      for (const zug of liste){
        const w = -negamax(ausfuehren(z, zug), tiefe - 1, -Infinity, -alpha, 1);
        if (abgebrochen) break;
        if (w > alpha){ alpha = w; kandidat = zug; }
      }
      if (abgebrochen) break;
      if (kandidat) bester = kandidat;
      if (alpha >= SIEG - 50) break;
    }
    return bester;
  }

  // ---------- game flow + UI ----------
  let z = neuerZustand();
  let verlauf = [];     // earlier states for undo
  let notation = [];
  let stellungen = {};  // repetition counter
  let auswahl = null;   // selected piece (moving phase)
  let halbzug = null;   // {von, nach} waiting for the capture choice
  let letzter = null;
  let vorbei = null;
  let kiDenkt = false;

  const istKi = (f) => $("gegner").value === f;

  function text(zug, f){
    const s = zug.schlag !== null ? "x" + NAMEN[zug.schlag] : "";
    return (f === "W" ? "○ " : "● ") + (zug.von === null ? NAMEN[zug.nach] : NAMEN[zug.von] + "-" + NAMEN[zug.nach]) + s;
  }

  function spieleZug(zug){
    verlauf.push({ z, notation: notation.slice(), stellungen: { ...stellungen }, letzter });
    notation.push(text(zug, z.dran));
    z = ausfuehren(z, zug);
    letzter = zug;
    const k = schluessel(z);
    stellungen[k] = (stellungen[k] || 0) + 1;
    auswahl = null;
    halbzug = null;
    pruefeEnde();
    zeichne();
    planeKi();
  }

  function pruefeEnde(){
    vorbei = ergebnis(z);
    if (!vorbei && stellungen[schluessel(z)] >= 3) vorbei = { sieger: null, grund: "Dreimal dieselbe Stellung." };
    if (!vorbei) return;
    const titel = vorbei.sieger ? `${NAME[vorbei.sieger]} gewinnt` : "Remis";
    setTimeout(() => zeigeOverlay(titel, vorbei.grund, [{ text: "Neues Spiel", onClick: neuesSpiel }, { text: "Brett ansehen" }]), 400);
  }

  function planeKi(){
    if (vorbei || !istKi(z.dran) || kiDenkt) return;
    kiDenkt = true;
    zeichne();
    setTimeout(() => {
      const stufe = Number($("staerke").value);
      const zeit = stufe >= 6 ? 1500 : stufe >= 3 ? 600 : 150;
      const zug = besterZug(z, stufe, zeit);
      kiDenkt = false;
      if (zug) spieleZug(zug);
    }, 250);
  }

  function klick(i){
    if (vorbei || kiDenkt || istKi(z.dran)) return;
    const f = z.dran;
    const moeglich = zuege(z);

    if (halbzug){
      const zug = moeglich.find((m) => m.von === halbzug.von && m.nach === halbzug.nach && m.schlag === i);
      if (zug) spieleZug(zug);
      else setzeHinweis($("hinweis"), "Wähle einen orange markierten Stein zum Entfernen.", "fehler");
      return;
    }

    let von = null;
    if (z.hand[f] === 0){
      if (z.brett[i] === f){ auswahl = auswahl === i ? null : i; zeichne(); return; }
      if (auswahl === null){ setzeHinweis($("hinweis"), "Wähle zuerst einen eigenen Stein.", "fehler"); return; }
      von = auswahl;
    }
    const passend = moeglich.filter((m) => m.von === von && m.nach === i);
    if (!passend.length){ setzeHinweis($("hinweis"), "Dort geht es nicht.", "fehler"); return; }
    if (passend[0].schlag === null){ spieleZug(passend[0]); return; }
    if (passend.length === 1){ spieleZug(passend[0]); return; }
    // mill closed: show the piece provisionally, then choose the capture
    halbzug = { von, nach: i };
    zeichne();
  }

  function zeichne(){
    const svg = $("brett");
    const ns = "http://www.w3.org/2000/svg";
    const el = (tag, attr) => { const e = document.createElementNS(ns, tag); for (const k in attr) e.setAttribute(k, attr[k]); return e; };
    svg.innerHTML = "";
    svg.appendChild(el("rect", { x: 0, y: 0, width: 100, height: 100, rx: 4, class: "flaeche" }));
    [[5, 90], [20, 60], [35, 30]].forEach(([o, s]) => svg.appendChild(el("rect", { x: o, y: o, width: s, height: s, class: "linie" })));
    [[50,5,50,35],[50,65,50,95],[5,50,35,50],[65,50,95,50]].forEach(([x1,y1,x2,y2]) => svg.appendChild(el("line", { x1, y1, x2, y2, class: "linie" })));
    POS.forEach(([x, y]) => svg.appendChild(el("circle", { cx: x, cy: y, r: 1.1, class: "punkt" })));

    // board for display (with the provisional piece while a capture is pending)
    const b = z.brett.slice();
    if (halbzug){ if (halbzug.von !== null) b[halbzug.von] = null; b[halbzug.nach] = z.dran; }

    for (const m of MUEHLEN){
      if (b[m[0]] && m.every((p) => b[p] === b[m[0]])){
        const [a, , c] = m;
        svg.appendChild(el("line", { x1: POS[a][0], y1: POS[a][1], x2: POS[c][0], y2: POS[c][1], class: "muehle" }));
      }
    }
    b.forEach((v, i) => {
      if (v) svg.appendChild(el("circle", { cx: POS[i][0], cy: POS[i][1], r: 4.2, class: "stein " + v }));
    });

    const ring = (i, art, r = 5.4) => svg.appendChild(el("circle", { cx: POS[i][0], cy: POS[i][1], r, class: "markiert " + art }));
    if (letzter){ if (letzter.von !== null) ring(letzter.von, "letzt", 2.2); ring(letzter.nach, "letzt"); }
    if (auswahl !== null){
      ring(auswahl, "wahl");
      zielfelder(z, auswahl).forEach((t) => ring(t, "ziel", 2.6));
    }
    if (halbzug) schlagbar(b, z.dran).forEach((s) => ring(s, "schlag"));

    POS.forEach(([x, y], i) => {
      const f = el("circle", { cx: x, cy: y, r: 6, class: "feld" });
      f.addEventListener("click", () => klick(i));
      svg.appendChild(f);
    });

    // sidebar
    for (const f of ["W", "B"]){
      $("zahl" + f).textContent = z.hand[f];
      $("brett" + f).textContent = anzahl(z.brett, f);
      $("vorrat" + f).innerHTML = `<span class="${f}"></span>`.repeat(z.hand[f]);
    }
    let s;
    if (vorbei) s = vorbei.sieger ? `${NAME[vorbei.sieger]} hat gewonnen` : "Remis";
    else if (kiDenkt) s = `${NAME[z.dran]} (Computer) denkt …`;
    else if (halbzug) s = `Mühle! ${NAME[z.dran]} entfernt einen Stein`;
    else if (z.hand[z.dran] > 0) s = `${NAME[z.dran]} setzt`;
    else s = `${NAME[z.dran]} zieht` + (anzahl(z.brett, z.dran) === 3 ? " (darf springen)" : "");
    $("status").textContent = s;
    if (!halbzug) setzeHinweis($("hinweis"), vorbei ? vorbei.grund : "");

    const zl = $("zuege");
    if (!notation.length) zl.innerHTML = '<div class="muted">Noch keine Züge</div>';
    else{
      const zeilen = [];
      for (let i = 0; i < notation.length; i += 2) zeilen.push(`<div>${i / 2 + 1}. ${notation[i]} ${notation[i + 1] || ""}</div>`);
      zl.innerHTML = zeilen.join("");
      zl.scrollTop = zl.scrollHeight;
    }
    $("zurueck").disabled = !verlauf.length || kiDenkt;
  }

  function zurueck(){
    if (kiDenkt || !verlauf.length) return;
    // against the computer: go back to your own move
    do{
      const v = verlauf.pop();
      z = v.z; notation = v.notation; stellungen = v.stellungen; letzter = v.letzter;
    }while (verlauf.length && istKi(z.dran));
    auswahl = null; halbzug = null; vorbei = null;
    zeichne();
    planeKi();
  }

  function neuesSpiel(){
    z = neuerZustand();
    verlauf = []; notation = []; stellungen = {}; auswahl = null; halbzug = null; letzter = null; vorbei = null;
    zeichne();
    planeKi();
  }

  $("neu").addEventListener("click", neuesSpiel);
  $("zurueck").addEventListener("click", zurueck);
  $("gegner").addEventListener("change", () => { zeichne(); planeKi(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && halbzug === null){ auswahl = null; zeichne(); } });

  neuesSpiel();

  // for tests
  window.__muehle = { zuege, ausfuehren, ergebnis, besterZug, neuerZustand };
})();
