// kugelschub.js – Kugelschub (hex marble pushing): standard start position, inline and broadside moves, pushes, AI
(() => {
  const R = 4;
  const GROESSE = 30;
  // 6 directions (axial); the first 3 are the "positive" line directions
  const RICHT = [[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
  const PFEIL = ["→","↘","↙","←","↖","↗"];
  const GEGNER = { W: "B", B: "W" };
  const NAME = { W: "Weiß", B: "Schwarz" };

  // number the cells
  const FELDER = [];
  const INDEX = new Map();
  for (let r = -R; r <= R; r++){
    for (let q = Math.max(-R, -R - r); q <= Math.min(R, R - r); q++){
      INDEX.set(q + "," + r, FELDER.length);
      FELDER.push([q, r]);
    }
  }
  const N = FELDER.length; // 61
  // neighbour[i][d] = cell index or -1 (off the board)
  const NACHBAR = FELDER.map(([q, r]) => RICHT.map(([dq, dr]) => INDEX.get((q + dq) + "," + (r + dr)) ?? -1));
  const MITTE = FELDER.map(([q, r]) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)));
  const pixel = (i) => { const [q, r] = FELDER[i]; return [GROESSE * Math.sqrt(3) * (q + r / 2), GROESSE * 1.5 * r]; };

  function startStellung(){
    const b = new Array(N).fill(null);
    FELDER.forEach(([q, r], i) => {
      if (r === -4 || r === -3 || (r === -2 && q >= 0 && q <= 2)) b[i] = "B";
      if (r === 4 || r === 3 || (r === 2 && q >= -2 && q <= 0)) b[i] = "W";
    });
    return { b, dran: "B", raus: { W: 0, B: 0 } };
  }

  // ---------- move generator ----------
  // move: { kugeln: [cells in line order], d: direction, schub: number of pushed opponent marbles, raus: pushed off? }
  function zuegeFuer(z, gruppe, linie){
    // linie = direction index of the group (null for a single marble)
    const f = z.dran;
    const ergebnis = [];
    for (let d = 0; d < 6; d++){
      const inline = linie === null || d === linie || d === (linie + 3) % 6;
      if (inline){
        // front marble in the direction of the move
        const vorne = (linie !== null && d === (linie + 3) % 6) ? gruppe[0] : gruppe[gruppe.length - 1];
        let p = NACHBAR[vorne][d];
        if (p === -1) continue;                         // never push an own marble off
        if (z.b[p] === null){ ergebnis.push({ kugeln: gruppe, d, schub: 0, raus: false }); continue; }
        if (z.b[p] === f) continue;
        let gegner = 0;
        while (p !== -1 && z.b[p] === GEGNER[f]){ gegner++; p = NACHBAR[p][d]; }
        if (gegner >= gruppe.length) continue;          // no majority
        if (p !== -1 && z.b[p] !== null) continue;      // blocked behind
        ergebnis.push({ kugeln: gruppe, d, schub: gegner, raus: p === -1 });
      }else{
        if (gruppe.every((k) => { const p = NACHBAR[k][d]; return p !== -1 && z.b[p] === null; }))
          ergebnis.push({ kugeln: gruppe, d, schub: 0, raus: false });
      }
    }
    return ergebnis;
  }

  function zuege(z){
    const f = z.dran;
    const liste = [];
    for (let i = 0; i < N; i++){
      if (z.b[i] !== f) continue;
      liste.push(...zuegeFuer(z, [i], null));
      for (let l = 0; l < 3; l++){
        const a = NACHBAR[i][l];
        if (a === -1 || z.b[a] !== f) continue;
        liste.push(...zuegeFuer(z, [i, a], l));
        const c = NACHBAR[a][l];
        if (c !== -1 && z.b[c] === f) liste.push(...zuegeFuer(z, [i, a, c], l));
      }
    }
    return liste;
  }

  function ausfuehren(z, m){
    const b = z.b.slice();
    const f = z.dran;
    const raus = { ...z.raus };
    if (m.schub){
      // move the opponent chain in front of the group (back to front)
      const vorne = m.kugeln.includes(NACHBAR[m.kugeln[0]][m.d]) ? m.kugeln[m.kugeln.length - 1] : m.kugeln[0];
      const kette = [];
      let p = NACHBAR[vorne][m.d];
      for (let k = 0; k < m.schub; k++){ kette.push(p); p = NACHBAR[p][m.d]; }
      if (p === -1) raus[GEGNER[f]]++;
      else b[p] = GEGNER[f];
      for (const k of kette) b[k] = null;
      for (let k = 1; k < kette.length; k++) b[kette[k]] = GEGNER[f];
    }
    m.kugeln.forEach((k) => { b[k] = null; });
    m.kugeln.forEach((k) => { b[NACHBAR[k][m.d]] = f; });
    return { b, dran: GEGNER[f], raus };
  }

  // ---------- AI ----------
  function bewertung(z){
    const f = z.dran, o = GEGNER[f];
    let w = (z.raus[o] - z.raus[f]) * 1000;
    for (let i = 0; i < N; i++){
      const v = z.b[i];
      if (!v) continue;
      let wert = (4 - MITTE[i]) * 12;           // hold the centre
      if (MITTE[i] === 4) wert -= 25;           // the edge is dangerous
      for (let d = 0; d < 3; d++){              // cohesion
        const n = NACHBAR[i][d];
        if (n !== -1 && z.b[n] === v) wert += 4;
      }
      w += v === f ? wert : -wert;
    }
    return w;
  }

  const SIEG = 1e6;
  let knoten = 0, frist = 0, abgebrochen = false;

  function sortiere(liste){
    // pushes first (especially off the board), then large groups
    return liste.sort((a, b) => (b.raus - a.raus) * 100 + (b.schub - a.schub) * 10 + (b.kugeln.length - a.kugeln.length));
  }

  function negamax(z, tiefe, alpha, beta, ply){
    if ((++knoten & 255) === 0 && performance.now() > frist){ abgebrochen = true; return 0; }
    if (z.raus[z.dran] >= 6) return -(SIEG - ply);
    if (tiefe === 0) return bewertung(z);
    let best = -Infinity;
    for (const m of sortiere(zuege(z))){
      const w = -negamax(ausfuehren(z, m), tiefe - 1, -beta, -alpha, ply + 1);
      if (abgebrochen) return 0;
      if (w > best) best = w;
      if (w > alpha) alpha = w;
      if (alpha >= beta) break;
    }
    return best;
  }

  const schluessel = (z) => z.b.map((v) => v || "-").join("") + z.dran;

  // gesehen: Map position → count; moves back into known positions score lower (prevents endless loops)
  function besterZug(z, maxTiefe, zeitMs, gesehen = null){
    const liste = zuege(z);
    for (let i = liste.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [liste[i], liste[j]] = [liste[j], liste[i]]; }
    sortiere(liste);
    let bester = liste[0];
    frist = performance.now() + zeitMs;
    abgebrochen = false;
    for (let tiefe = 1; tiefe <= maxTiefe; tiefe++){
      liste.sort((a, b) => (b === bester) - (a === bester));
      let alpha = -Infinity, kandidat = null;
      for (const m of liste){
        const n = ausfuehren(z, m);
        let w = -negamax(n, tiefe - 1, -Infinity, -alpha, 1);
        if (gesehen && gesehen.has(schluessel(n))) w -= 40 * gesehen.get(schluessel(n));
        if (abgebrochen) break;
        if (w > alpha){ alpha = w; kandidat = m; }
      }
      if (abgebrochen) break;
      if (kandidat) bester = kandidat;
    }
    return bester;
  }

  // ---------- game + UI ----------
  let z = startStellung();
  let verlauf = [];
  let notation = [];
  let stellungen = new Map();
  let auswahl = [];
  let letzter = null;
  let vorbei = null;
  let kiDenkt = false;
  const istKi = (f) => $("gegner").value === f;

  // cell names in the usual notation: rows A (bottom) to I (top), columns 1–9
  function feldname(i){
    const [q, r] = FELDER[i];
    return "ABCDEFGHI"[4 - r] + (q + 5);
  }

  // build a group from the selection: sorted along one line, or null
  function gruppeAus(felder){
    if (felder.length === 1) return { gruppe: felder.slice(), linie: null };
    for (let l = 0; l < 3; l++){
      for (const s of felder){
        const kette = [s];
        let p = s;
        while (kette.length < felder.length){ p = NACHBAR[p][l]; if (p === -1 || !felder.includes(p)) break; kette.push(p); }
        if (kette.length === felder.length) return { gruppe: kette, linie: l };
      }
    }
    return null;
  }

  function moeglicheZuege(){
    const g = gruppeAus(auswahl);
    if (!g) return [];
    return zuegeFuer(z, g.gruppe, g.linie);
  }

  function spiele(m){
    verlauf.push({ z, notation: notation.slice(), letzter, stellungen: new Map(stellungen) });
    notation.push((z.dran === "W" ? "○ " : "● ") + m.kugeln.map(feldname).join("") + " " + PFEIL[m.d] + (m.raus ? " ✖" : m.schub ? " ⇥" : ""));
    z = ausfuehren(z, m);
    stellungen.set(schluessel(z), (stellungen.get(schluessel(z)) || 0) + 1);
    letzter = m.kugeln.map((k) => NACHBAR[k][m.d]);
    auswahl = [];
    if (z.raus.W >= 6 || z.raus.B >= 6){
      const sieger = z.raus.W >= 6 ? "B" : "W";
      vorbei = { sieger, grund: `${NAME[sieger]} hat 6 Kugeln hinausgeschoben.` };
      setTimeout(() => zeigeOverlay(`${NAME[sieger]} gewinnt`, vorbei.grund, [{ text: "Neues Spiel", onClick: neuesSpiel }, { text: "Brett ansehen" }]), 500);
    }else if (stellungen.get(schluessel(z)) >= 3){
      vorbei = { sieger: null, grund: "Dreimal dieselbe Stellung." };
      setTimeout(() => zeigeOverlay("Remis", vorbei.grund, [{ text: "Neues Spiel", onClick: neuesSpiel }, { text: "Brett ansehen" }]), 500);
    }
    zeichne();
    planeKi();
  }

  function planeKi(){
    if (vorbei || kiDenkt || !istKi(z.dran)) return;
    kiDenkt = true;
    zeichne();
    setTimeout(() => {
      const stufe = Number($("staerke").value);
      const zeit = stufe >= 4 ? 2500 : stufe >= 2 ? 900 : 200;
      const m = besterZug(z, stufe, zeit, stellungen);
      kiDenkt = false;
      if (m) spiele(m);
    }, 200);
  }

  function klickKugel(i){
    if (vorbei || kiDenkt || istKi(z.dran)) return;
    if (z.b[i] !== z.dran){ setzeHinweis($("hinweis"), "Das ist keine eigene Kugel.", "fehler"); return; }
    if (auswahl.includes(i)) auswahl = auswahl.filter((k) => k !== i);
    else{
      const neu = [...auswahl, i];
      if (neu.length <= 3 && gruppeAus(neu)) auswahl = neu;
      else auswahl = [i];
    }
    setzeHinweis($("hinweis"), auswahl.length && !moeglicheZuege().length ? "Diese Gruppe kann nicht ziehen." : "");
    zeichne();
  }

  function zeichne(){
    const svg = $("brett");
    const ns = "http://www.w3.org/2000/svg";
    const el = (tag, attr, kinder = []) => { const e = document.createElementNS(ns, tag); for (const k in attr) e.setAttribute(k, attr[k]); kinder.forEach((c) => e.appendChild(c)); return e; };
    svg.innerHTML = `<defs>
      <radialGradient id="gradW" cx="35%" cy="30%"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cfd4dc"/></radialGradient>
      <radialGradient id="gradB" cx="35%" cy="30%"><stop offset="0" stop-color="#4b5563"/><stop offset="1" stop-color="#0b0f17"/></radialGradient>
    </defs>`;
    const ecke = 5 * GROESSE * Math.sqrt(3) * 1.02;
    const pts = [];
    for (let k = 0; k < 6; k++){ const a = Math.PI / 3 * k; pts.push(`${ecke * Math.cos(a)},${ecke * Math.sin(a)}`); }
    svg.appendChild(el("polygon", { points: pts.join(" "), class: "platte" }));
    for (let i = 0; i < N; i++){
      const [x, y] = pixel(i);
      svg.appendChild(el("circle", { cx: x, cy: y, r: GROESSE * 0.78, class: "loch" }));
    }
    (letzter || []).forEach((i) => { const [x, y] = pixel(i); svg.appendChild(el("circle", { cx: x, cy: y, r: GROESSE * 0.95, class: "letzt" })); });
    for (let i = 0; i < N; i++){
      if (!z.b[i]) continue;
      const [x, y] = pixel(i);
      const k = el("circle", { cx: x, cy: y, r: GROESSE * 0.8, class: `kugel ${z.b[i]}` + (auswahl.includes(i) ? " wahl" : "") });
      k.addEventListener("click", () => klickKugel(i));
      svg.appendChild(k);
    }
    // arrows for possible moves
    if (auswahl.length && !kiDenkt && !vorbei){
      const pos = auswahl.map(pixel);
      const mx = pos.reduce((s, p) => s + p[0], 0) / pos.length;
      const my = pos.reduce((s, p) => s + p[1], 0) / pos.length;
      for (const m of moeglicheZuege()){
        const [dq, dr] = RICHT[m.d];
        const dx = GROESSE * Math.sqrt(3) * (dq + dr / 2), dy = GROESSE * 1.5 * dr;
        const weit = auswahl.length === 1 ? 1 : 1.25 + (auswahl.length - 1) * 0.35;
        const g = el("g", { class: "pfeil" + (m.schub ? " schub" : "") }, [
          el("circle", { cx: mx + dx * weit, cy: my + dy * weit, r: 13 }),
          el("text", { x: mx + dx * weit, y: my + dy * weit })
        ]);
        g.lastChild.textContent = PFEIL[m.d];
        g.addEventListener("click", () => spiele(m));
        svg.appendChild(g);
      }
    }
    // sidebar
    for (const f of ["W", "B"]){
      $("raus" + f).textContent = z.raus[f];
      $("rinne" + f).innerHTML = `<span class="${f}"></span>`.repeat(z.raus[f]);
    }
    let s;
    if (vorbei) s = vorbei.sieger ? `${NAME[vorbei.sieger]} hat gewonnen` : "Remis";
    else if (kiDenkt) s = `${NAME[z.dran]} (Computer) denkt …`;
    else s = `${NAME[z.dran]} ist am Zug`;
    $("status").textContent = s;
    const zl = $("zuege");
    zl.innerHTML = notation.length ? notation.map((n, k) => `<div>${k + 1}. ${n}</div>`).join("") : '<div class="muted">Noch keine Züge</div>';
    zl.scrollTop = zl.scrollHeight;
    $("zurueck").disabled = !verlauf.length || kiDenkt;
  }

  function zurueck(){
    if (kiDenkt || !verlauf.length) return;
    do{ const v = verlauf.pop(); z = v.z; notation = v.notation; letzter = v.letzter; stellungen = v.stellungen; }
    while (verlauf.length && istKi(z.dran));
    auswahl = []; vorbei = null;
    zeichne();
    planeKi();
  }

  function neuesSpiel(){
    z = startStellung();
    verlauf = []; notation = []; auswahl = []; letzter = null; vorbei = null; stellungen = new Map();
    setzeHinweis($("hinweis"), "");
    zeichne();
    planeKi();
  }

  $("neu").addEventListener("click", neuesSpiel);
  $("zurueck").addEventListener("click", zurueck);
  $("gegner").addEventListener("change", () => { zeichne(); planeKi(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape"){ auswahl = []; zeichne(); } });

  neuesSpiel();
  window.__kugelschub = { zuege, ausfuehren, besterZug, startStellung, schluessel, FELDER, INDEX };
})();
