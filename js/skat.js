// skat.js – Skat against two computer players: bidding, skat/hand, discarding, declaring, trick play, scoring + trainer
(() => {
  // ---------- cards ----------
  const FARBEN = ["C", "S", "H", "D"];                         // clubs, spades, hearts, diamonds
  const SYM = { C: "♣", S: "♠", H: "♥", D: "♦" };
  const FARBNAME = { C: "Kreuz", S: "Pik", H: "Herz", D: "Karo", G: "Grand", N: "Null" };
  const GRUNDWERT = { D: 9, H: 10, S: 11, C: 12, G: 24 };
  const RAENGE = ["7", "8", "9", "D", "K", "10", "A", "B"];
  const AUGEN = { "7": 0, "8": 0, "9": 0, D: 3, K: 4, "10": 10, A: 11, B: 2 };
  const FARB_ORDNUNG = ["7", "8", "9", "D", "K", "10", "A"];   // without jacks, ascending
  const NULL_ORDNUNG = ["7", "8", "9", "10", "B", "D", "K", "A"];
  const BUBEN_ORDNUNG = { D: 1, H: 2, S: 3, C: 4 };
  const REIZWERTE = [18, 20, 22, 23, 24, 27, 30, 33, 35, 36, 40, 44, 45, 46, 48, 50, 54, 55, 59, 60, 63, 66, 70, 72, 77, 80, 81, 84, 88, 90, 96, 99, 100, 108, 110, 117, 120, 121, 126, 130, 132, 135, 140, 143, 144, 150, 153, 154, 156, 160, 162, 165, 168, 170, 176, 180, 187, 192, 198, 204, 216, 240, 264];
  const NAMEN = ["Du", "Links", "Rechts"];

  const alleKarten = () => FARBEN.flatMap((f) => RAENGE.map((r) => ({ f, r, id: f + r })));
  const mischen = (a) => { for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const augenVon = (karten) => karten.reduce((s, k) => s + AUGEN[k.r], 0);

  // art (game type): "C"|"S"|"H"|"D" suit game, "G" grand, "N" null
  const istTrumpf = (k, art) => art !== "N" && (k.r === "B" || k.f === art);
  const effFarbe = (k, art) => istTrumpf(k, art) ? "T" : k.f;

  function staerke(k, art){
    if (art === "N") return NULL_ORDNUNG.indexOf(k.r);
    if (k.r === "B") return 100 + BUBEN_ORDNUNG[k.f];
    return (istTrumpf(k, art) ? 50 : 0) + FARB_ORDNUNG.indexOf(k.r);
  }

  // trick: [{s: player, k: card}], returns the index of the winner within the trick
  function stichGewinner(stich, art){
    let best = 0;
    for (let i = 1; i < stich.length; i++){
      const a = stich[i].k, b = stich[best].k;
      const fa = effFarbe(a, art), fb = effFarbe(b, art);
      if (fa === fb ? staerke(a, art) > staerke(b, art) : fa === "T") best = i;
    }
    return best;
  }

  function erlaubt(hand, stich, art){
    if (!stich.length) return hand;
    const f = effFarbe(stich[0].k, art);
    const gleich = hand.filter((k) => effFarbe(k, art) === f);
    return gleich.length ? gleich : hand;
  }

  // matadors "with/without" from the declarer's cards (skat included)
  function spitzen(karten, art){
    const reihe = ["CB", "SB", "HB", "DB"];
    if (art !== "G") ["A", "10", "K", "D", "9", "8", "7"].forEach((r) => reihe.push(art + r));
    const ids = new Set(karten.map((k) => k.id));
    const mit = ids.has(reihe[0]);
    let n = 0;
    while (n < reihe.length && ids.has(reihe[n]) === mit) n++;
    return { n, mit };
  }

  function spielwert(art, { karten, hand, schneider = false, schwarz = false }){
    if (art === "N") return hand ? 35 : 23;
    const sp = spitzen(karten, art).n;
    return GRUNDWERT[art] * (sp + 1 + (hand ? 1 : 0) + (schneider ? 1 : 0) + (schwarz ? 1 : 0));
  }

  function sortiere(hand, art){
    const fOrd = { C: 0, S: 1, H: 2, D: 3 };
    return hand.slice().sort((a, b) => {
      const ta = istTrumpf(a, art || "G"), tb = istTrumpf(b, art || "G");
      if (ta !== tb) return ta ? -1 : 1;
      if (ta && tb) return staerke(b, art || "G") - staerke(a, art || "G");
      if (a.f !== b.f) return fOrd[a.f] - fOrd[b.f];
      return staerke(b, art || "G") - staerke(a, art || "G");
    });
  }

  // ---------- AI: hand evaluation ----------
  function bewerteFarbspiel(hand, art){
    const trumpf = hand.filter((k) => istTrumpf(k, art));
    let s = trumpf.length;
    const bub = { C: 1.5, S: 1.2, H: 0.8, D: 0.5 };
    trumpf.forEach((k) => {
      if (k.r === "B") s += bub[k.f];
      else if (k.r === "A") s += 0.6;
      else if (k.r === "10") s += 0.4;
    });
    for (const f of FARBEN){
      if (f === art) continue;
      const farbe = hand.filter((k) => k.f === f && k.r !== "B");
      const hat = (r) => farbe.some((k) => k.r === r);
      if (!farbe.length){ if (trumpf.length >= 5) s += 0.5; continue; }
      if (hat("A")) s += 1.2;
      if (hat("10") && hat("A")) s += 0.8;
      else if (hat("10") && hat("K")) s += 0.3;
      if (!hat("A") && farbe.length >= 3) s -= 0.4;
    }
    return s;
  }

  function bewerteGrand(hand){
    const bub = { C: 2.5, S: 2.2, H: 1.8, D: 1.5 };
    let s = 0;
    hand.forEach((k) => { if (k.r === "B") s += bub[k.f]; });
    for (const f of FARBEN){
      const farbe = hand.filter((k) => k.f === f && k.r !== "B");
      const hat = (r) => farbe.some((k) => k.r === r);
      if (hat("A")){
        s += 1.5;
        if (hat("10")){ s += 1.2; s += Math.max(0, farbe.length - 2) * 0.5; }
      }else if (farbe.length >= 2) s -= 0.6;
    }
    return s;
  }

  function nullSicher(hand){
    // a suit counts as safe if its k-th lowest card has rank 2k at most (7, then ≤9, ...)
    let unsicher = 0;
    for (const f of FARBEN){
      const idx = hand.filter((k) => k.f === f).map((k) => NULL_ORDNUNG.indexOf(k.r)).sort((a, b) => a - b);
      if (idx.some((v, k) => v > 2 * k)) unsicher++;
    }
    return unsicher;
  }

  // best game to declare for a hand: {art, staerke (strength)}
  function besteAnsage(hand){
    const kandidaten = FARBEN.map((f) => ({ art: f, s: bewerteFarbspiel(hand, f) - 9 }));
    kandidaten.push({ art: "G", s: bewerteGrand(hand) - 8.8 });
    if (hand.length === 10 || hand.length === 12){
      const u = nullSicher(hand);
      if (u === 0) kandidaten.push({ art: "N", s: 0.5 });
    }
    kandidaten.sort((a, b) => b.s - a.s);
    // a playable grand is worth more than a suit game – declare grand then
    const grand = kandidaten.find((k) => k.art === "G");
    if (grand.s >= 0 && kandidaten[0].art !== "N") return grand;
    return kandidaten[0];
  }

  function kiMaxGebot(hand){
    const a = besteAnsage(hand);
    if (a.s < -1.1) return 0;     // a little optimism: the skat usually helps
    if (a.art === "N") return 23;
    return spielwert(a.art, { karten: hand, hand: false });
  }

  // ---------- game state ----------
  let geber = Speicher.lade("skat.geber", 2);
  let sp = null;               // current game
  let letzterStich = null;
  let wartet = null;           // promise resolver for human input
  let laufNr = 0;              // invalidates older async flows

  const pause = (ms) => warte(document.hidden ? 0 : ms);

  function neuesSpiel(){
    laufNr++;
    wartet = null;
    geber = (geber + 1) % 3;
    Speicher.speichere("skat.geber", geber);
    const stapel = mischen(alleKarten());
    sp = {
      haende: [stapel.slice(0, 10), stapel.slice(10, 20), stapel.slice(20, 30)],
      skat: stapel.slice(30, 32),
      vorhand: (geber + 1) % 3,
      phase: "reizen",
      gebot: 0,
      allein: null,
      art: null,
      hand: false,
      gedrueckt: [],
      stich: [],
      stiche: [[], [], []],
      dran: null,
      gespielt: [],
      blank: [new Set(), new Set(), new Set()],  // suits each player is known to be void in
      reizText: ["", "", ""]
    };
    letzterStich = null;
    $("aktion").innerHTML = "";
    setzeHinweis($("hinweis"), "");
    zeichne();
    ablauf(laufNr);
  }

  // human choice via buttons in the action panel
  function frage(text, knoepfe){
    return new Promise((resolve) => {
      const a = $("aktion");
      a.innerHTML = text ? `<span class="text">${text}</span>` : "";
      knoepfe.forEach((k, i) => {
        const b = document.createElement("button");
        b.className = "btn" + (k.prim || i === 0 ? " prim" : "");
        b.textContent = k.text;
        if (k.titel) b.title = k.titel;
        b.addEventListener("click", () => { a.innerHTML = ""; resolve(k.wert); });
        a.appendChild(b);
      });
    });
  }

  // one bidding duel: sager bids, hoerer answers. Returns {sieger (winner), gebot (bid)}.
  async function reizduell(sager, hoerer, ab, nr){
    let gebot = ab;
    let idx = REIZWERTE.findIndex((w) => w > ab);
    while (idx >= 0 && idx < REIZWERTE.length){
      const wert = REIZWERTE[idx];
      // bidder bids
      let sagt;
      if (sager === 0) sagt = await frage(`Reizen gegen ${NAMEN[hoerer]}:`, [{ text: `${wert} sagen`, wert: true }, { text: "Passe", wert: false }]);
      else{ await pause(500); sagt = kiMaxGebot(sp.haende[sager]) >= wert; }
      if (nr !== laufNr) return null;
      sp.reizText[sager] = sagt ? `sagt ${wert}` : "passe";
      zeichne();
      if (!sagt) return { sieger: hoerer, gebot };
      // listener holds
      let haelt;
      if (hoerer === 0) haelt = await frage(`${NAMEN[sager]} sagt ${wert}.`, [{ text: "Ja (halten)", wert: true }, { text: "Passe", wert: false }]);
      else{ await pause(500); haelt = kiMaxGebot(sp.haende[hoerer]) >= wert; }
      if (nr !== laufNr) return null;
      sp.reizText[hoerer] = haelt ? "ja" : "passe";
      zeichne();
      if (!haelt) return { sieger: sager, gebot: wert };
      gebot = wert;
      idx++;
    }
    return { sieger: hoerer, gebot };
  }

  async function ablauf(nr){
    const v = sp.vorhand, m = (v + 1) % 3, h = (v + 2) % 3;
    // 1. middle hand bids to forehand
    const r1 = await reizduell(m, v, 0, nr);
    if (!r1) return;
    // 2. rear hand bids to the winner
    const r2 = await reizduell(h, r1.sieger, r1.gebot, nr);
    if (!r2) return;
    let allein = r2.sieger, gebot = r2.gebot;
    if (gebot === 0){
      // nobody bid: forehand may play for 18
      let spielt;
      if (allein === 0) spielt = await frage("Niemand hat gereizt. Für 18 spielen?", [{ text: "Spielen", wert: true }, { text: "Einpassen", wert: false }]);
      else spielt = kiMaxGebot(sp.haende[allein]) >= 18;
      if (nr !== laufNr) return;
      if (!spielt){
        sp.phase = "ende";
        $("status").textContent = "Eingepasst – alle haben gepasst.";
        traegeEin({ allein: null, text: "eingepasst", wert: 0 });
        zeichne();
        await frage("Eingepasst.", [{ text: "Neues Spiel geben", wert: 1 }]);
        if (nr === laufNr) neuesSpiel();
        return;
      }
      gebot = 18;
    }
    sp.allein = allein;
    sp.gebot = gebot;
    sp.reizText = ["", "", ""];
    sp.phase = "ansage";
    zeichne();

    if (allein === 0) await menschSagtAn(nr);
    else await kiSagtAn(allein);
    if (nr !== laufNr) return;

    sp.phase = "spiel";
    sp.dran = sp.vorhand;
    sp.startKarten = [...sp.haende[allein], ...sp.gedrueckt];   // for matadors
    zeichne();
    await stichspiel(nr);
  }

  async function menschSagtAn(nr){
    $("status").textContent = `Du spielst (gereizt bis ${sp.gebot}).`;
    const hand = await frage("Skat aufnehmen oder Hand spielen?", [{ text: "Skat aufnehmen", wert: false }, { text: "Hand spielen", wert: true }]);
    if (nr !== laufNr) return;
    sp.hand = hand;
    if (!hand){
      sp.haende[0].push(...sp.skat);
      sp.phase = "druecken";
      sp.auswahl = new Set();
      zeichne();
      await new Promise((resolve) => { wartet = resolve; zeigeDrueckKnopf(); });
      if (nr !== laufNr) return;
      sp.gedrueckt = sp.haende[0].filter((k) => sp.auswahl.has(k.id));
      sp.haende[0] = sp.haende[0].filter((k) => !sp.auswahl.has(k.id));
    }else{
      sp.gedrueckt = sp.skat.slice();
    }
    sp.phase = "ansage";
    zeichne();
    const karten = [...sp.haende[0], ...sp.gedrueckt];
    const knoepfe = ["D", "H", "S", "C", "G", "N"].map((art) => {
      const w = spielwert(art, { karten, hand: sp.hand });
      const sp_ = art === "N" ? "" : ` · ${spitzen(karten, art).mit ? "mit" : "ohne"} ${spitzen(karten, art).n}`;
      return { text: `${art === "G" || art === "N" ? FARBNAME[art] : SYM[art] + " " + FARBNAME[art]} (${w})`, titel: `Spielwert ${w}${sp_}` + (w < sp.gebot ? " – reicht nicht für das Reizgebot!" : ""), wert: art, prim: false };
    });
    const art = await frage("Spiel ansagen:", knoepfe);
    if (nr !== laufNr) return;
    sp.art = art;
  }

  async function kiSagtAn(s){
    await pause(500);
    const handVorher = sp.haende[s];
    // play hand (without the skat) if the cards are already very strong
    const vorher = besteAnsage(handVorher);
    if (vorher.s > 3 && vorher.art !== "N"){
      sp.hand = true;
      sp.gedrueckt = sp.skat.slice();
      sp.art = vorher.art;
    }else{
      const zwoelf = [...handVorher, ...sp.skat];
      let bestes = null;
      for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++){
        const rest = zwoelf.filter((_, k) => k !== i && k !== j);
        const a = besteAnsage(rest);
        // discarded points count for the declarer; discarding trumps is bad
        let wert = a.s + (AUGEN[zwoelf[i].r] + AUGEN[zwoelf[j].r]) * 0.04;
        if (a.art !== "N" && (istTrumpf(zwoelf[i], a.art) || istTrumpf(zwoelf[j], a.art))) wert -= 1;
        if (a.art !== "N" && spielwert(a.art, { karten: zwoelf, hand: false }) < sp.gebot) wert -= 5;
        if (!bestes || wert > bestes.wert) bestes = { wert, art: a.art, rest, weg: [zwoelf[i], zwoelf[j]] };
      }
      sp.haende[s] = bestes.rest;
      sp.gedrueckt = bestes.weg;
      sp.art = bestes.art;
      if (sp.art === "N" && sp.gebot > 23) sp.art = besteFarbe(bestes.rest);
    }
    zeichne();
  }

  function besteFarbe(hand){
    return FARBEN.map((f) => ({ f, s: bewerteFarbspiel(hand, f) })).sort((a, b) => b.s - a.s)[0].f;
  }

  function zeigeDrueckKnopf(){
    const n = sp.auswahl.size;
    const a = $("aktion");
    a.innerHTML = `<span class="text">Zwei Karten drücken (${n}/2)</span>`;
    const b = document.createElement("button");
    b.className = "btn prim";
    b.textContent = "Drücken";
    b.disabled = n !== 2;
    b.addEventListener("click", () => { a.innerHTML = ""; const w = wartet; wartet = null; w?.(); });
    a.appendChild(b);
  }

  // ---------- trick play ----------
  async function stichspiel(nr){
    for (let runde = 0; runde < 10; runde++){
      sp.stich = [];
      for (let n = 0; n < 3; n++){
        const s = sp.dran;
        zeichne();
        let karte;
        if (s === 0){
          karte = await new Promise((resolve) => { wartet = resolve; zeichne(); });
          if (nr !== laufNr) return;
        }else{
          await pause(650);
          if (nr !== laufNr) return;
          karte = kiKarte(s);
        }
        spieleKarte(s, karte);
        sp.dran = (s + 1) % 3;
      }
      zeichne();
      await pause(900);
      if (nr !== laufNr) return;
      const g = sp.stich[stichGewinner(sp.stich, sp.art)].s;
      sp.stiche[g].push(...sp.stich.map((x) => x.k));
      letzterStich = { karten: sp.stich, gewinner: g };
      sp.stich = [];
      sp.dran = g;
      // null: declarer takes a trick → lost at once
      if (sp.art === "N" && g === sp.allein) break;
      zeichne();
    }
    abrechnen();
  }

  function spieleKarte(s, karte){
    if (sp.stich.length){
      const f = effFarbe(sp.stich[0].k, sp.art);
      if (effFarbe(karte, sp.art) !== f) sp.blank[s].add(f);
    }
    sp.haende[s] = sp.haende[s].filter((k) => k.id !== karte.id);
    sp.stich.push({ s, k: karte });
    sp.gespielt.push(karte.id);
  }

  // is the card the highest unplayed card of its (effective) suit?
  function hoechsteNoch(karte, eigene){
    const art = sp.art;
    const f = effFarbe(karte, art);
    const weg = new Set([...sp.gespielt, ...eigene.map((k) => k.id), ...sp.stich.map((x) => x.k.id)]);
    if (sp.allein !== null && sp.dran === sp.allein) sp.gedrueckt.forEach((k) => weg.add(k.id));
    return alleKarten().every((k) => weg.has(k.id) || effFarbe(k, art) !== f || staerke(k, art) < staerke(karte, art));
  }

  function kiKarte(s){
    const art = sp.art;
    const hand = sp.haende[s];
    const legal = erlaubt(hand, sp.stich, art);
    if (legal.length === 1) return legal[0];
    const allein = s === sp.allein;
    const partner = (x) => x !== null && (x === s || (!allein && x !== sp.allein));
    const nachAugen = (a, b) => AUGEN[a.r] - AUGEN[b.r] || staerke(a, art) - staerke(b, art);
    const pos = sp.stich.length;

    if (art === "N"){
      if (allein){
        if (!pos) return legal.slice().sort((a, b) => staerke(a, art) - staerke(b, art))[0];
        const best = sp.stich[stichGewinner(sp.stich, art)].k;
        const drunter = legal.filter((k) => effFarbe(k, art) !== effFarbe(best, art) || staerke(k, art) < staerke(best, art));
        if (drunter.length) return drunter.sort((a, b) => staerke(b, art) - staerke(a, art))[0];
        return legal.sort((a, b) => staerke(a, art) - staerke(b, art))[0];
      }
      // defenders: force the declarer to trump
      const alleinHat = sp.stich.find((x) => x.s === sp.allein);
      if (alleinHat && stichGewinner(sp.stich, art) === sp.stich.indexOf(alleinHat)){
        const drunter = legal.filter((k) => effFarbe(k, art) !== effFarbe(alleinHat.k, art) || staerke(k, art) < staerke(alleinHat.k, art));
        if (drunter.length) return drunter.sort((a, b) => staerke(b, art) - staerke(a, art))[0];
      }
      return legal.slice().sort((a, b) => staerke(a, art) - staerke(b, art))[0];
    }

    // trump and grand games
    if (!pos){
      const sicher = legal.filter((k) => hoechsteNoch(k, hand));
      const trumpf = legal.filter((k) => istTrumpf(k, art));
      const gegnerHabenTrumpf = alleKarten().some((k) => istTrumpf(k, art) && !sp.gespielt.includes(k.id) && !hand.some((h) => h.id === k.id) && !sp.gedrueckt.some((g) => allein && g.id === k.id));
      if (allein){
        const sichererTrumpf = sicher.filter((k) => istTrumpf(k, art));
        if (gegnerHabenTrumpf && sichererTrumpf.length) return sichererTrumpf.sort((a, b) => staerke(a, art) - staerke(b, art))[0];
        if (gegnerHabenTrumpf && trumpf.length >= 3) return trumpf.sort((a, b) => staerke(a, art) - staerke(b, art))[0];
        const sicherFarbe = sicher.filter((k) => !istTrumpf(k, art));
        if (sicherFarbe.length) return sicherFarbe.sort((a, b) => AUGEN[b.r] - AUGEN[a.r])[0];
        if (trumpf.length && gegnerHabenTrumpf) return trumpf.sort((a, b) => staerke(b, art) - staerke(a, art))[0];
      }else{
        const gegnerBlank = sp.blank[sp.allein];
        const sicherFarbe = sicher.filter((k) => !istTrumpf(k, art) && !(gegnerBlank.has(k.f) && !gegnerBlank.has("T")));
        if (sicherFarbe.length) return sicherFarbe.sort((a, b) => AUGEN[b.r] - AUGEN[a.r])[0];
      }
      // otherwise: lead a low card from the longest side suit, never lead a ten without the ace
      const neben = legal.filter((k) => !istTrumpf(k, art));
      const pool = neben.length ? neben : legal;
      const laenge = (f) => pool.filter((k) => k.f === f).length;
      return pool.slice().sort((a, b) => (AUGEN[a.r] >= 10) - (AUGEN[b.r] >= 10) || laenge(b.f) - laenge(a.f) || nachAugen(a, b))[0];
    }

    const gIdx = stichGewinner(sp.stich, art);
    const fuehrt = sp.stich[gIdx];
    const letzter = pos === 2;
    const sticht = (k) => stichGewinner([...sp.stich, { s, k }], art) === pos;
    const gewinner = legal.filter(sticht);

    if (partner(fuehrt.s)){
      // partner is winning the trick: add points when safe
      const sicher = letzter || hoechsteNoch(fuehrt.k, hand);
      if (sicher){
        const ohneBuben = legal.filter((k) => k.r !== "B");
        return (ohneBuben.length ? ohneBuben : legal).slice().sort((a, b) => AUGEN[b.r] - AUGEN[a.r] || staerke(a, art) - staerke(b, art))[0];
      }
      return legal.slice().sort(nachAugen)[0];
    }
    if (gewinner.length){
      const stichAugen = augenVon(sp.stich.map((x) => x.k));
      if (letzter) return gewinner.sort((a, b) => staerke(a, art) - staerke(b, art) + (AUGEN[b.r] - AUGEN[a.r]) * 0.01)[0];
      const sicher = gewinner.filter((k) => hoechsteNoch(k, hand));
      if (sicher.length) return sicher.sort((a, b) => staerke(a, art) - staerke(b, art))[0];
      if (stichAugen >= 10) return gewinner.sort((a, b) => staerke(b, art) - staerke(a, art))[0];
    }
    // discard: few points, no trumps
    return legal.slice().sort((a, b) => (istTrumpf(a, art) - istTrumpf(b, art)) || nachAugen(a, b))[0];
  }

  // ---------- scoring ----------
  function abrechnen(){
    const a = sp.allein;
    const alleinKarten = [...sp.stiche[a], ...sp.gedrueckt];
    const augenA = augenVon(alleinKarten);
    const augenG = 120 - augenA;
    const spitzenKarten = sp.startKarten;
    let gewonnen, wert, text;
    if (sp.art === "N"){
      gewonnen = sp.stiche[a].length === 0;
      wert = spielwert("N", { hand: sp.hand });
      text = `${sp.hand ? "Null Hand" : "Null"}`;
    }else{
      const stichA = sp.stiche[a].length / 3;
      const schwarz = stichA === 10 || stichA === 0;
      const schneider = augenA >= 90 || augenA <= 30;
      gewonnen = augenA >= 61;
      wert = spielwert(sp.art, { karten: spitzenKarten, hand: sp.hand, schneider, schwarz });
      const sz = spitzen(spitzenKarten, sp.art);
      text = `${FARBNAME[sp.art]}${sp.hand ? " Hand" : ""} ${sz.mit ? "mit" : "ohne"} ${sz.n}${schneider ? ", Schneider" : ""}${schwarz ? ", Schwarz" : ""}`;
    }
    let ueberreizt = false;
    if (wert < sp.gebot){
      ueberreizt = true;
      gewonnen = false;
      const g = sp.art === "N" ? wert : GRUNDWERT[sp.art];
      wert = Math.ceil(sp.gebot / g) * g;
    }
    const punkte = gewonnen ? wert : -2 * wert;
    traegeEin({ allein: a, text, wert: punkte });
    sp.phase = "ende";
    zeichne();
    const wer = a === 0 ? "Du hast" : `${NAMEN[a]} hat`;
    const augenText = sp.art === "N" ? (gewonnen ? "Keinen Stich gemacht." : "Einen Stich bekommen.") : `${augenA} : ${augenG} Augen.`;
    const skatText = `Skat: ${sp.gedrueckt.map(kurz).join(" ")}`;
    zeigeOverlay(
      `${wer} ${gewonnen ? "gewonnen" : "verloren"}`,
      `${text} – ${augenText}${ueberreizt ? ` Überreizt (Gebot ${sp.gebot})!` : ""} ${punkte > 0 ? "+" : ""}${punkte} Punkte. ${skatText}`,
      [{ text: "Nächstes Spiel", onClick: neuesSpiel }, { text: "Tisch ansehen" }]
    );
  }

  const kurz = (k) => SYM[k.f] + (k.r === "B" ? "B" : k.r);

  function liste(){ return Speicher.lade("skat.liste", []); }
  function traegeEin(e){
    const l = liste();
    l.push({ ...e, datum: new Date().toISOString() });
    Speicher.speichere("skat.liste", l.slice(-200));
    zeigeListe();
  }
  function zeigeListe(){
    const l = liste();
    const summe = [0, 0, 0];
    const zeilen = l.map((e, i) => {
      if (e.allein !== null) summe[e.allein] += e.wert;
      return `<tr><td>${i + 1}. ${e.text}</td>${[0, 1, 2].map((s) => `<td>${e.allein === s ? (e.wert > 0 ? "+" : "") + e.wert : ""}</td>`).join("")}</tr>`;
    });
    $("liste").innerHTML = `<tr><th>Spiel</th><th>Du</th><th>Links</th><th>Rechts</th></tr>` +
      zeilen.slice(-30).join("") +
      `<tr><th>Summe</th>${summe.map((v) => `<th>${v}</th>`).join("")}</tr>`;
  }

  // ---------- display ----------
  function karteHtml(k, extra = ""){
    const rot = k.f === "H" || k.f === "D" ? " rot" : "";
    return `<div class="karte-k${rot} ${extra}"><span>${k.r}</span><span class="sym">${SYM[k.f]}</span></div>`;
  }

  function zeichne(){
    if (!sp) return;
    const art = sp.art;
    // other players
    for (const s of [1, 2]){
      const el = $("platz" + s);
      el.classList.toggle("dran", sp.dran === s && sp.phase === "spiel");
      el.querySelector(".rolle").textContent = rolle(s);
      el.querySelector(".rueckseiten").innerHTML = '<div class="karte-k ruecken"></div>'.repeat(sp.haende[s].length);
    }
    $("platz0").querySelector(".rolle").textContent = rolle(0);
    $("platz0").classList.toggle("dran", sp.dran === 0 && sp.phase === "spiel");

    // own hand
    const hand = sortiere(sp.haende[0], art && art !== "N" ? art : (art === "N" ? "N" : null));
    const legal = sp.phase === "spiel" && sp.dran === 0 && wartet ? new Set(erlaubt(sp.haende[0], sp.stich, art).map((k) => k.id)) : null;
    $("hand").innerHTML = "";
    hand.forEach((k) => {
      const b = document.createElement("button");
      b.className = "karte-k" + (k.f === "H" || k.f === "D" ? " rot" : "") + (sp.auswahl?.has(k.id) && sp.phase === "druecken" ? " gewaehlt" : "");
      b.innerHTML = `<span>${k.r}</span><span class="sym">${SYM[k.f]}</span>`;
      if (sp.phase === "spiel") b.disabled = !legal || !legal.has(k.id);
      else if (sp.phase !== "druecken") b.disabled = true;
      b.addEventListener("click", () => klickKarte(k));
      $("hand").appendChild(b);
    });

    // trick (position per player)
    $("stich").innerHTML = sp.stich.map((x) => karteHtml(x.k, "s" + x.s)).join("");

    // info line
    let info = `Geber: ${NAMEN[geber]} · Vorhand: ${NAMEN[sp.vorhand]}`;
    if (sp.allein !== null && art) info = `${NAMEN[sp.allein]} spielt ${FARBNAME[art]}${art !== "G" && art !== "N" ? " " + SYM[art] : ""}${sp.hand ? " Hand" : ""} · gereizt ${sp.gebot}`;
    else if (sp.allein !== null) info = `${NAMEN[sp.allein]} spielt · gereizt ${sp.gebot}`;
    $("spielInfo").textContent = info;

    // status
    let st = "";
    if (sp.phase === "reizen") st = "Reizen …";
    else if (sp.phase === "druecken") st = "Wähle zwei Karten für den Skat.";
    else if (sp.phase === "ansage") st = sp.allein === 0 ? "Sag dein Spiel an." : `${NAMEN[sp.allein]} sagt an …`;
    else if (sp.phase === "spiel") st = sp.dran === 0 ? "Du bist dran." : `${NAMEN[sp.dran]} ist dran …`;
    else if (sp.phase === "ende") st = "Spiel beendet.";
    $("status").textContent = st;

    // card points
    if (sp.phase === "spiel" || sp.phase === "ende"){
      if ($("mitzaehlen").checked && sp.phase !== "ende") $("augen").textContent = "Augen verdeckt – zähl selbst mit!";
      else if (sp.allein !== null && art !== "N"){
        const a = augenVon(sp.stiche[sp.allein]);
        const g = augenVon(sp.stiche.filter((_, i) => i !== sp.allein).flat());
        $("augen").textContent = `Augen Alleinspieler: ${a}${sp.allein === 0 ? ` (+${augenVon(sp.gedrueckt)} im Skat)` : ""} · Gegenspieler: ${g}`;
      }else $("augen").textContent = art === "N" ? `Stiche Alleinspieler: ${sp.stiche[sp.allein].length / 3}` : "";
    }else $("augen").textContent = "";
    $("letzterStich").disabled = !letzterStich;
  }

  function rolle(s){
    if (!sp) return "";
    if (sp.phase === "reizen") return sp.reizText[s] || (s === sp.vorhand ? "Vorhand" : s === (sp.vorhand + 1) % 3 ? "Mittelhand" : "Hinterhand");
    if (sp.allein === null) return "";
    const stiche = sp.stiche[s].length / 3;
    return (s === sp.allein ? "Alleinspieler" : "Gegenspieler") + (sp.phase === "spiel" || sp.phase === "ende" ? ` · ${stiche} Stich${stiche === 1 ? "" : "e"}` : "");
  }

  function klickKarte(k){
    if (sp.phase === "druecken"){
      if (sp.auswahl.has(k.id)) sp.auswahl.delete(k.id);
      else if (sp.auswahl.size < 2) sp.auswahl.add(k.id);
      zeichne();
      zeigeDrueckKnopf();
      return;
    }
    if (sp.phase === "spiel" && sp.dran === 0 && wartet){
      const legal = erlaubt(sp.haende[0], sp.stich, sp.art);
      if (!legal.some((x) => x.id === k.id)){ setzeHinweis($("hinweis"), "Du musst bedienen.", "fehler"); return; }
      setzeHinweis($("hinweis"), "");
      const w = wartet; wartet = null;
      w(k);
    }
  }

  // ---------- trainer ----------
  const trainer = Speicher.lade("skat.trainer", { richtig: 0, gesamt: 0 });
  function trainerZaehlen(ok){
    trainer.gesamt++; if (ok) trainer.richtig++;
    Speicher.speichere("skat.trainer", trainer);
    $("trainerStand").textContent = `Trainer: ${trainer.richtig} von ${trainer.gesamt} richtig (${Math.round(trainer.richtig / trainer.gesamt * 100)} %)`;
  }
  const zufallsKarten = (n) => mischen(alleKarten()).slice(0, n);
  const artName = (art) => art === "G" || art === "N" ? FARBNAME[art] : `${FARBNAME[art]} (${SYM[art]})`;
  const zufallsArt = (mitNull = true) => { const a = ["C", "S", "H", "D", "G"].concat(mitNull ? ["N"] : []); return a[Math.floor(Math.random() * a.length)]; };

  let qAugen;
  function neuAugen(){
    qAugen = zufallsKarten(3 + Math.floor(Math.random() * 4));
    $("qAugenKarten").innerHTML = qAugen.map((k) => karteHtml(k, "klein")).join("");
    $("qAugenEingabe").value = "";
    setzeHinweis($("qAugenErg"), "");
  }
  function pruefeAugen(){
    const soll = augenVon(qAugen);
    const ok = Number($("qAugenEingabe").value) === soll;
    setzeHinweis($("qAugenErg"), ok ? "Richtig!" : `Leider nein – es sind ${soll} Augen.`, ok ? "gut" : "fehler");
    trainerZaehlen(ok);
    if (ok) setTimeout(neuAugen, 900);
  }

  let qTrumpf;
  function neuTrumpf(){
    qTrumpf = { art: zufallsArt(), k: zufallsKarten(1)[0] };
    $("qTrumpfSpiel").textContent = `Spiel: ${artName(qTrumpf.art)}`;
    $("qTrumpfKarte").innerHTML = karteHtml(qTrumpf.k);
    setzeHinweis($("qTrumpfErg"), "");
  }
  function pruefeTrumpf(antwort){
    const soll = istTrumpf(qTrumpf.k, qTrumpf.art);
    const ok = antwort === soll;
    setzeHinweis($("qTrumpfErg"), ok ? "Richtig!" : `Falsch – ${soll ? "ist Trumpf" : "kein Trumpf"}.`, ok ? "gut" : "fehler");
    trainerZaehlen(ok);
    setTimeout(neuTrumpf, 900);
  }

  let qWert;
  function neuWert(){
    const art = zufallsArt(false);
    const karten = zufallsKarten(12);
    const hand = Math.random() < 0.25;
    const schneider = Math.random() < 0.25;
    qWert = { art, karten, hand, schneider, soll: spielwert(art, { karten, hand, schneider }) };
    $("qWertText").textContent = `${artName(art)}${hand ? " Hand" : ""}${schneider ? ", Schneider" : ""} – Karten des Alleinspielers (inkl. Skat):`;
    $("qWertKarten").innerHTML = sortiere(karten, art).map((k) => karteHtml(k, "klein")).join("");
    $("qWertEingabe").value = "";
    setzeHinweis($("qWertErg"), "");
  }
  function pruefeWert(){
    const ok = Number($("qWertEingabe").value) === qWert.soll;
    const sz = spitzen(qWert.karten, qWert.art);
    const stufen = sz.n + 1 + (qWert.hand ? 1 : 0) + (qWert.schneider ? 1 : 0);
    setzeHinweis($("qWertErg"), ok ? "Richtig!" : `Richtig wäre ${qWert.soll}: ${sz.mit ? "mit" : "ohne"} ${sz.n}, Spiel ${stufen} × ${GRUNDWERT[qWert.art]}.`, ok ? "gut" : "fehler");
    trainerZaehlen(ok);
  }

  let qStich;
  function neuStich(){
    const art = zufallsArt();
    const k = zufallsKarten(3);
    qStich = { art, stich: k.map((x, i) => ({ s: i, k: x })) };
    $("qStichSpiel").textContent = `Spiel: ${artName(art)} – erste Karte ist ausgespielt`;
    $("qStichKarten").innerHTML = k.map((x) => karteHtml(x, "klein")).join("");
    $("qStichKnoepfe").innerHTML = "";
    ["1. Karte", "2. Karte", "3. Karte"].forEach((t, i) => {
      const b = document.createElement("button");
      b.className = "btn"; b.textContent = t;
      b.addEventListener("click", () => {
        const soll = stichGewinner(qStich.stich, qStich.art);
        const ok = soll === i;
        setzeHinweis($("qStichErg"), ok ? "Richtig!" : `Falsch – die ${soll + 1}. Karte gewinnt.`, ok ? "gut" : "fehler");
        trainerZaehlen(ok);
        setTimeout(neuStich, 1100);
      });
      $("qStichKnoepfe").appendChild(b);
    });
    setzeHinweis($("qStichErg"), "");
  }

  // ---------- wiring ----------
  document.querySelectorAll("[data-reiter]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("[data-reiter]").forEach((x) => x.classList.toggle("an", x === b));
    ["spiel", "trainer", "regeln"].forEach((r) => { $("r-" + r).hidden = r !== b.dataset.reiter; });
  }));
  $("neu").addEventListener("click", neuesSpiel);
  $("letzterStich").addEventListener("click", () => {
    if (!letzterStich) return;
    zeigeOverlay("Letzter Stich", letzterStich.karten.map((x) => `${NAMEN[x.s]}: ${kurz(x.k)}`).join(" · ") + ` → ${NAMEN[letzterStich.gewinner]}`);
  });
  $("mitzaehlen").addEventListener("change", zeichne);
  $("listeLeeren").addEventListener("click", () => { if (confirm("Spielliste wirklich leeren?")){ Speicher.speichere("skat.liste", []); zeigeListe(); } });
  $("qAugenPruefen").addEventListener("click", pruefeAugen);
  $("qAugenEingabe").addEventListener("keydown", (e) => { if (e.key === "Enter") pruefeAugen(); });
  $("qAugenNeu").addEventListener("click", neuAugen);
  $("qTrumpfJa").addEventListener("click", () => pruefeTrumpf(true));
  $("qTrumpfNein").addEventListener("click", () => pruefeTrumpf(false));
  $("qWertPruefen").addEventListener("click", pruefeWert);
  $("qWertEingabe").addEventListener("keydown", (e) => { if (e.key === "Enter") pruefeWert(); });
  $("qWertNeu").addEventListener("click", neuWert);

  zeigeListe();
  neuAugen(); neuTrumpf(); neuWert(); neuStich();
  neuesSpiel();

  window.__skat = { stichGewinner, erlaubt, spitzen, spielwert, kiMaxGebot, besteAnsage, alleKarten, istTrumpf,
    zustand: () => sp, kiKarte, setzeSpiel: (x) => { sp = x; } };
})();
