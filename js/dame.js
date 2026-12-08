// dame.js – international draughts (10×10) with correct capture rules and AI
(() => {
  // cell = r*10+c; values: 0 empty, 1 white man, 2 white king, -1 black man, -2 black king
  const RICHTUNGEN = [[-1,-1],[-1,1],[1,-1],[1,1]];
  const farbe = (v) => v > 0 ? "w" : v < 0 ? "s" : null;
  const NAME = { w: "Weiß", s: "Schwarz" };
  const nummer = (i) => Math.floor(i / 10) * 5 + Math.floor((i % 10) / 2) + 1;
  const imBrett = (r, c) => r >= 0 && r < 10 && c >= 0 && c < 10;

  function startStellung(){
    const b = new Array(100).fill(0);
    for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++){
      if ((r + c) % 2 === 0) continue;
      if (r < 4) b[r * 10 + c] = -1;
      if (r > 5) b[r * 10 + c] = 1;
    }
    return { b, dran: "w", ruhig: 0 };
  }

  // ---------- move generator ----------
  // move: { weg: [start, ..., target], geschlagen: [captured cells] }
  function schlaege(b, start){
    const stein = b[start];
    const eigen = farbe(stein);
    const dame = Math.abs(stein) === 2;
    const ergebnis = [];
    const geschlagen = new Set();

    const frei = (i) => b[i] === 0 || i === start;   // the start cell is empty during the move

    function suche(pos, weg, liste){
      const r = Math.floor(pos / 10), c = pos % 10;
      let weiter = false;
      for (const [dr, dc] of RICHTUNGEN){
        if (dame){
          let rr = r + dr, cc = c + dc;
          while (imBrett(rr, cc) && frei(rr * 10 + cc)){ rr += dr; cc += dc; }
          if (!imBrett(rr, cc)) continue;
          const opfer = rr * 10 + cc;
          if (farbe(b[opfer]) === eigen || farbe(b[opfer]) === null || geschlagen.has(opfer)) continue;
          rr += dr; cc += dc;
          while (imBrett(rr, cc) && frei(rr * 10 + cc)){
            const ziel = rr * 10 + cc;
            weiter = true;
            geschlagen.add(opfer);
            suche(ziel, [...weg, ziel], [...liste, opfer]);
            geschlagen.delete(opfer);
            rr += dr; cc += dc;
          }
        }else{
          const mr = r + dr, mc = c + dc, zr = r + 2 * dr, zc = c + 2 * dc;
          if (!imBrett(zr, zc)) continue;
          const opfer = mr * 10 + mc, ziel = zr * 10 + zc;
          if (farbe(b[opfer]) === eigen || farbe(b[opfer]) === null || geschlagen.has(opfer) || !frei(ziel)) continue;
          weiter = true;
          geschlagen.add(opfer);
          suche(ziel, [...weg, ziel], [...liste, opfer]);
          geschlagen.delete(opfer);
        }
      }
      if (!weiter && liste.length) ergebnis.push({ weg, geschlagen: liste });
    }
    suche(start, [start], []);
    return ergebnis;
  }

  function zuege(z){
    const { b, dran } = z;
    let schlagZuege = [];
    const ruhig = [];
    for (let i = 0; i < 100; i++){
      if (farbe(b[i]) !== dran) continue;
      schlagZuege.push(...schlaege(b, i));
      if (schlagZuege.length) continue;
      const r = Math.floor(i / 10), c = i % 10;
      const dame = Math.abs(b[i]) === 2;
      const vor = dran === "w" ? -1 : 1;
      for (const [dr, dc] of RICHTUNGEN){
        if (!dame && dr !== vor) continue;
        let rr = r + dr, cc = c + dc;
        while (imBrett(rr, cc) && b[rr * 10 + cc] === 0){
          ruhig.push({ weg: [i, rr * 10 + cc], geschlagen: [] });
          if (!dame) break;
          rr += dr; cc += dc;
        }
      }
    }
    if (schlagZuege.length){
      const max = Math.max(...schlagZuege.map((m) => m.geschlagen.length));
      // remove duplicate paths (a king can produce the same path with the same captures in several ways)
      const gesehen = new Set();
      return schlagZuege.filter((m) => {
        if (m.geschlagen.length !== max) return false;
        const k = m.weg.join(",") + "|" + m.geschlagen.slice().sort().join(",");
        if (gesehen.has(k)) return false;
        gesehen.add(k);
        return true;
      });
    }
    return ruhig;
  }

  function ausfuehren(z, m){
    const b = z.b.slice();
    const von = m.weg[0], nach = m.weg[m.weg.length - 1];
    let stein = b[von];
    b[von] = 0;
    m.geschlagen.forEach((g) => { b[g] = 0; });
    const reihe = Math.floor(nach / 10);
    if (stein === 1 && reihe === 0) stein = 2;
    if (stein === -1 && reihe === 9) stein = -2;
    b[nach] = stein;
    const damenzug = Math.abs(z.b[von]) === 2 && !m.geschlagen.length;
    return { b, dran: z.dran === "w" ? "s" : "w", ruhig: damenzug ? z.ruhig + 1 : 0 };
  }

  const schluessel = (z) => z.b.join("") + z.dran;

  // ---------- AI ----------
  function bewertung(z){
    let w = 0;
    let steineW = 0, steineS = 0;
    for (let i = 0; i < 100; i++){
      const v = z.b[i];
      if (!v) continue;
      const r = Math.floor(i / 10), c = i % 10;
      const mitte = (c >= 3 && c <= 6) ? 4 : 0;
      if (v === 1){ w += 100 + (9 - r) * 3 + mitte + (r === 9 ? 6 : 0); steineW++; }
      else if (v === -1){ w -= 100 + r * 3 + mitte + (r === 0 ? 6 : 0); steineS++; }
      else if (v === 2){ w += 320; steineW++; }
      else { w -= 320; steineS++; }
    }
    // in the endgame, trading pieces pays off for the stronger side
    if (steineW + steineS < 12) w = w * 1.2;
    return z.dran === "w" ? w : -w;
  }

  const SIEG = 100000;
  let knoten = 0, frist = 0, abgebrochen = false;

  function negamax(z, tiefe, alpha, beta, ply){
    if ((++knoten & 511) === 0 && performance.now() > frist){ abgebrochen = true; return 0; }
    const liste = zuege(z);
    if (!liste.length) return -(SIEG - ply);
    // do not cut capture sequences short (light quiescence search)
    if (tiefe <= 0 && !liste[0].geschlagen.length) return bewertung(z);
    if (tiefe <= -6) return bewertung(z);
    let best = -Infinity;
    for (const m of liste){
      const w = -negamax(ausfuehren(z, m), tiefe - 1, -beta, -alpha, ply + 1);
      if (abgebrochen) return 0;
      if (w > best) best = w;
      if (w > alpha) alpha = w;
      if (alpha >= beta) break;
    }
    return best;
  }

  function besterZug(z, maxTiefe, zeitMs){
    const liste = zuege(z);
    if (liste.length === 1) return liste[0];
    for (let i = liste.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [liste[i], liste[j]] = [liste[j], liste[i]]; }
    let bester = liste[0];
    frist = performance.now() + zeitMs;
    abgebrochen = false;
    for (let tiefe = 1; tiefe <= maxTiefe; tiefe++){
      liste.sort((a, b) => (b === bester) - (a === bester));
      let alpha = -Infinity, kandidat = null;
      for (const m of liste){
        const w = -negamax(ausfuehren(z, m), tiefe - 1, -Infinity, -alpha, 1);
        if (abgebrochen) break;
        if (w > alpha){ alpha = w; kandidat = m; }
      }
      if (abgebrochen) break;
      if (kandidat) bester = kandidat;
      if (Math.abs(alpha) >= SIEG - 100) break;
    }
    return bester;
  }

  // ---------- game + UI ----------
  let z = startStellung();
  let verlauf = [];
  let notation = [];
  let stellungen = {};
  let weg = [];          // partial path clicked so far
  let letzter = null;
  let vorbei = null;
  let kiDenkt = false;

  const istKi = (f) => $("gegner").value === f;

  function ende(){
    if (!zuege(z).length) return { sieger: z.dran === "w" ? "s" : "w", grund: `${NAME[z.dran]} kann nicht mehr ziehen.` };
    if (stellungen[schluessel(z)] >= 3) return { sieger: null, grund: "Dreimal dieselbe Stellung." };
    if (z.ruhig >= 50) return { sieger: null, grund: "25 Damenzüge je Seite ohne Schlag." };
    return null;
  }

  function spiele(m){
    verlauf.push({ z, notation: notation.slice(), stellungen: { ...stellungen }, letzter });
    const trenner = m.geschlagen.length ? "x" : "-";
    notation.push(m.geschlagen.length > 1
      ? nummer(m.weg[0]) + "x" + nummer(m.weg[m.weg.length - 1]) + ` (${m.geschlagen.length})`
      : m.weg.map(nummer).join(trenner));
    z = ausfuehren(z, m);
    const k = schluessel(z);
    stellungen[k] = (stellungen[k] || 0) + 1;
    letzter = m;
    weg = [];
    vorbei = ende();
    zeichne();
    if (vorbei){
      const titel = vorbei.sieger ? `${NAME[vorbei.sieger]} gewinnt` : "Remis";
      setTimeout(() => zeigeOverlay(titel, vorbei.grund, [{ text: "Neues Spiel", onClick: neuesSpiel }, { text: "Brett ansehen" }]), 400);
    }
    planeKi();
  }

  function planeKi(){
    if (vorbei || kiDenkt || !istKi(z.dran)) return;
    kiDenkt = true;
    zeichne();
    setTimeout(() => {
      const stufe = Number($("staerke").value);
      const zeit = stufe >= 10 ? 2000 : stufe >= 4 ? 700 : 100;
      const m = besterZug(z, stufe, zeit);
      kiDenkt = false;
      if (m) spiele(m);
    }, 200);
  }

  const passendeZuege = () => zuege(z).filter((m) => weg.every((f, i) => m.weg[i] === f));

  function klick(i){
    if (vorbei || kiDenkt || istKi(z.dran)) return;
    const alle = zuege(z);
    // own piece → select again (unless a multiple capture is in progress)
    if (farbe(z.b[i]) === z.dran && weg.length <= 1){
      if (!alle.some((m) => m.weg[0] === i)){
        setzeHinweis($("hinweis"), alle[0]?.geschlagen.length ? "Schlagpflicht! Orange Steine müssen schlagen." : "Dieser Stein kann nicht ziehen.", "fehler");
        weg = [];
      }else{
        weg = weg[0] === i ? [] : [i];
        setzeHinweis($("hinweis"), "");
      }
      zeichne();
      return;
    }
    if (!weg.length) return;
    const neu = [...weg, i];
    const kandidaten = alle.filter((m) => neu.every((f, k) => m.weg[k] === f));
    if (!kandidaten.length){ setzeHinweis($("hinweis"), "Dorthin geht es nicht.", "fehler"); return; }
    weg = neu;
    const fertig = kandidaten.filter((m) => m.weg.length === weg.length);
    if (fertig.length && kandidaten.length === fertig.length){ spiele(fertig[0]); return; }
    setzeHinweis($("hinweis"), "Weiter schlagen …");
    zeichne();
  }

  function zeichne(){
    const el = $("brett");
    const zeigeNr = $("nummern").checked;
    const alle = vorbei ? [] : zuege(z);
    const pflicht = alle.length && alle[0].geschlagen.length ? new Set(alle.map((m) => m.weg[0])) : new Set();
    const passend = weg.length ? passendeZuege() : [];
    const ziele = new Set(passend.map((m) => m.weg[weg.length]).filter((x) => x !== undefined));
    const vorlaeufigWeg = new Set();
    // pieces already jumped in the current multiple capture are drawn half transparent
    if (weg.length > 1 && passend.length) passend[0].geschlagen.slice(0, weg.length - 1).forEach((g) => vorlaeufigWeg.add(g));
    const letzteFelder = new Set(letzter ? letzter.weg : []);
    const html = [];
    for (let i = 0; i < 100; i++){
      const r = Math.floor(i / 10), c = i % 10;
      if ((r + c) % 2 === 0){ html.push('<div class="f h"></div>'); continue; }
      const kl = ["f", "d"];
      if (weg.includes(i)) kl.push("wahl");
      if (ziele.has(i)) kl.push("ziel");
      if (!weg.length && pflicht.has(i) && !istKi(z.dran)) kl.push("muss");
      if (letzteFelder.has(i)) kl.push("letzt");
      if (vorlaeufigWeg.has(i)) kl.push("weg");
      let stein = "";
      let v = z.b[i];
      if (weg.length > 1 && i === weg[0]) v = 0;
      if (weg.length > 1 && i === weg[weg.length - 1]) v = z.b[weg[0]];
      if (v) stein = `<div class="stein ${farbe(v)}">${Math.abs(v) === 2 ? "♛" : ""}</div>`;
      html.push(`<div class="${kl.join(" ")}" data-i="${i}">${zeigeNr ? `<span class="nr">${nummer(i)}</span>` : ""}${stein}</div>`);
    }
    el.innerHTML = html.join("");

    $("anzW").textContent = z.b.filter((v) => v > 0).length;
    $("anzS").textContent = z.b.filter((v) => v < 0).length;
    let s;
    if (vorbei) s = vorbei.sieger ? `${NAME[vorbei.sieger]} hat gewonnen` : "Remis";
    else if (kiDenkt) s = `${NAME[z.dran]} (Computer) denkt …`;
    else s = `${NAME[z.dran]} ist am Zug` + (pflicht.size ? " – Schlagpflicht" : "");
    $("status").textContent = s;
    if (vorbei) setzeHinweis($("hinweis"), vorbei.grund);

    const zl = $("zuege");
    if (!notation.length) zl.innerHTML = '<div class="muted">Noch keine Züge</div>';
    else{
      const zeilen = [];
      for (let k = 0; k < notation.length; k += 2) zeilen.push(`<div>${k / 2 + 1}. ${notation[k]}  ${notation[k + 1] || ""}</div>`);
      zl.innerHTML = zeilen.join("");
      zl.scrollTop = zl.scrollHeight;
    }
    $("zurueck").disabled = !verlauf.length || kiDenkt;
  }

  function zurueck(){
    if (kiDenkt || !verlauf.length) return;
    do{
      const v = verlauf.pop();
      z = v.z; notation = v.notation; stellungen = v.stellungen; letzter = v.letzter;
    }while (verlauf.length && istKi(z.dran));
    weg = []; vorbei = null;
    setzeHinweis($("hinweis"), "");
    zeichne();
    planeKi();
  }

  function neuesSpiel(){
    z = startStellung();
    verlauf = []; notation = []; stellungen = {}; weg = []; letzter = null; vorbei = null;
    setzeHinweis($("hinweis"), "");
    zeichne();
    planeKi();
  }

  $("brett").addEventListener("click", (e) => {
    const f = e.target.closest(".f.d");
    if (f) klick(Number(f.dataset.i));
  });
  $("neu").addEventListener("click", neuesSpiel);
  $("zurueck").addEventListener("click", zurueck);
  $("nummern").addEventListener("change", zeichne);
  $("gegner").addEventListener("change", () => { zeichne(); planeKi(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape"){ weg = []; zeichne(); } });

  neuesSpiel();
  window.__dame = { zuege, ausfuehren, besterZug, startStellung };
})();
