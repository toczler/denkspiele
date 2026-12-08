// schach-engine.js – small chess engine (0x88 board, alpha-beta, quiescence search, Zobrist table)
// Runs as a Web Worker (postMessage {fen, stufe}) or directly: SchachEngine.suche(fen, stufe)
(function(global){
  "use strict";
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6, SCHWARZ = 8;
  const WERT = [0, 100, 320, 330, 500, 900, 0];
  const N_DIR = [-33, -31, -18, -14, 14, 18, 31, 33];
  const B_DIR = [-17, -15, 15, 17];
  const R_DIR = [-16, -1, 1, 16];
  const K_DIR = [-17, -16, -15, -1, 1, 15, 16, 17];

  // piece-square tables (Simplified Evaluation Function), from White's view, a8 = index 0
  const PST = {
    1: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    2: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    3: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    4: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    5: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
    6: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
    7: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50]
  };
  const idx64 = (sq, weiss) => { const r = sq >> 4, f = sq & 7; return weiss ? r * 8 + f : (7 - r) * 8 + f; };

  // Zobrist
  let seed = 1234567;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; };
  const Z = []; for (let i = 0; i < 16 * 128; i++) Z.push(rnd());
  const Z_SEITE = rnd(); const Z_ROCH = [rnd(), rnd(), rnd(), rnd()]; const Z_EP = []; for (let i = 0; i < 128; i++) Z_EP.push(rnd());

  function Stellung(fen){
    this.b = new Int8Array(128);
    const [brett, seite, roch, ep] = fen.split(" ");
    let sq = 0;
    for (const ch of brett){
      if (ch === "/") { sq += 8; continue; }
      if (ch >= "1" && ch <= "8"){ sq += Number(ch); continue; }
      const t = "pnbrqk".indexOf(ch.toLowerCase()) + 1;
      this.b[sq++] = t + (ch === ch.toLowerCase() ? SCHWARZ : 0);
    }
    this.seite = seite === "w" ? 0 : SCHWARZ;
    this.roch = (roch.includes("K") ? 1 : 0) | (roch.includes("Q") ? 2 : 0) | (roch.includes("k") ? 4 : 0) | (roch.includes("q") ? 8 : 0);
    this.ep = ep && ep !== "-" ? (8 - Number(ep[1])) * 16 + (ep.charCodeAt(0) - 97) : -1;
    this.koenig = [0, 0];
    for (let s = 0; s < 128; s++){ if (s & 0x88) continue; if (this.b[s] === K) this.koenig[0] = s; if (this.b[s] === K + SCHWARZ) this.koenig[1] = s; }
    this.hash = this.berechneHash();
    this.verlauf = [];
  }

  Stellung.prototype.berechneHash = function(){
    let h = 0;
    for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.b[s]) h ^= Z[this.b[s] * 128 + s];
    if (this.seite) h ^= Z_SEITE;
    for (let i = 0; i < 4; i++) if (this.roch & (1 << i)) h ^= Z_ROCH[i];
    if (this.ep >= 0) h ^= Z_EP[this.ep];
    return h >>> 0;
  };

  Stellung.prototype.angegriffen = function(sq, von){ // von: 0 White, 8 Black
    const b = this.b;
    const bauer = P + von;
    if (von === 0){ if (!((sq + 15) & 0x88) && b[sq + 15] === bauer) return true; if (!((sq + 17) & 0x88) && b[sq + 17] === bauer) return true; }
    else { if (!((sq - 15) & 0x88) && b[sq - 15] === bauer) return true; if (!((sq - 17) & 0x88) && b[sq - 17] === bauer) return true; }
    for (const d of N_DIR){ const t = sq + d; if (!(t & 0x88) && b[t] === N + von) return true; }
    for (const d of K_DIR){ const t = sq + d; if (!(t & 0x88) && b[t] === K + von) return true; }
    for (const d of B_DIR){ let t = sq + d; while (!(t & 0x88)){ const v = b[t]; if (v){ if (v === B + von || v === Q + von) return true; break; } t += d; } }
    for (const d of R_DIR){ let t = sq + d; while (!(t & 0x88)){ const v = b[t]; if (v){ if (v === R + von || v === Q + von) return true; break; } t += d; } }
    return false;
  };

  Stellung.prototype.imSchach = function(){
    const s = this.seite;
    return this.angegriffen(this.koenig[s ? 1 : 0], s ^ SCHWARZ);
  };

  // move: number = from | to<<7 | promotion<<14 | flags<<17 (1 = castling, 2 = en passant, 4 = double pawn step)
  const zug = (von, nach, umw = 0, fl = 0) => von | (nach << 7) | (umw << 14) | (fl << 17);
  const VON = (m) => m & 127, NACH = (m) => (m >> 7) & 127, UMW = (m) => (m >> 14) & 7, FL = (m) => (m >> 17) & 7;

  Stellung.prototype.zuege = function(nurSchlaege){
    const b = this.b, s = this.seite, gegner = s ^ SCHWARZ, liste = [];
    for (let sq = 0; sq < 128; sq++){
      if (sq & 0x88){ sq += 7; continue; }
      const v = b[sq];
      if (!v || (v & SCHWARZ) !== s) continue;
      const t = v & 7;
      if (t === P){
        const vor = s ? 16 : -16, startReihe = s ? 1 : 6, umwReihe = s ? 7 : 0;
        const z1 = sq + vor;
        if (!nurSchlaege && !(z1 & 0x88) && !b[z1]){
          if ((z1 >> 4) === umwReihe) for (const u of [Q, R, B, N]) liste.push(zug(sq, z1, u));
          else{
            liste.push(zug(sq, z1));
            const z2 = z1 + vor;
            if ((sq >> 4) === startReihe && !b[z2]) liste.push(zug(sq, z2, 0, 4));
          }
        }
        for (const d of [vor - 1, vor + 1]){
          const z = sq + d;
          if (z & 0x88) continue;
          if (b[z] && (b[z] & SCHWARZ) === gegner){
            if ((z >> 4) === umwReihe) for (const u of [Q, R, B, N]) liste.push(zug(sq, z, u));
            else liste.push(zug(sq, z));
          }else if (z === this.ep) liste.push(zug(sq, z, 0, 2));
        }
        if (nurSchlaege && (z1 >> 4) === umwReihe && !(z1 & 0x88) && !b[z1]) liste.push(zug(sq, z1, Q));
      }else if (t === N || t === K){
        for (const d of (t === N ? N_DIR : K_DIR)){
          const z = sq + d;
          if (z & 0x88) continue;
          if (!b[z]){ if (!nurSchlaege) liste.push(zug(sq, z)); }
          else if ((b[z] & SCHWARZ) === gegner) liste.push(zug(sq, z));
        }
        if (t === K && !nurSchlaege){
          const kr = s ? 4 : 1, lr = s ? 8 : 2, basis = s ? 4 : 116;
          if (sq === basis && (this.roch & kr) && !b[basis + 1] && !b[basis + 2] && !this.angegriffen(basis, gegner) && !this.angegriffen(basis + 1, gegner) && !this.angegriffen(basis + 2, gegner)) liste.push(zug(sq, basis + 2, 0, 1));
          if (sq === basis && (this.roch & lr) && !b[basis - 1] && !b[basis - 2] && !b[basis - 3] && !this.angegriffen(basis, gegner) && !this.angegriffen(basis - 1, gegner) && !this.angegriffen(basis - 2, gegner)) liste.push(zug(sq, basis - 2, 0, 1));
        }
      }else{
        const dirs = t === B ? B_DIR : t === R ? R_DIR : K_DIR;
        for (const d of dirs){
          let z = sq + d;
          while (!(z & 0x88)){
            if (!b[z]){ if (!nurSchlaege) liste.push(zug(sq, z)); }
            else { if ((b[z] & SCHWARZ) === gegner) liste.push(zug(sq, z)); break; }
            z += d;
          }
        }
      }
    }
    return liste;
  };

  const ROCH_MASKE = new Int8Array(128).fill(15);
  ROCH_MASKE[116] = 15 & ~3; ROCH_MASKE[119] = 15 & ~1; ROCH_MASKE[112] = 15 & ~2;
  ROCH_MASKE[4] = 15 & ~12; ROCH_MASKE[7] = 15 & ~4; ROCH_MASKE[0] = 15 & ~8;

  Stellung.prototype.ziehe = function(m){
    const b = this.b, von = VON(m), nach = NACH(m), fl = FL(m), u = UMW(m);
    const fig = b[von], s = this.seite;
    let geschlagen = b[nach], epFeld = -1;
    this.verlauf.push([m, geschlagen, this.roch, this.ep, this.hash]);
    let h = this.hash ^ Z[fig * 128 + von];
    if (geschlagen) h ^= Z[geschlagen * 128 + nach];
    if (fl & 2){ epFeld = nach + (s ? -16 : 16); h ^= Z[b[epFeld] * 128 + epFeld]; b[epFeld] = 0; }
    b[nach] = u ? u + s : fig;
    b[von] = 0;
    h ^= Z[b[nach] * 128 + nach];
    if (fl & 1){
      const [rv, rn] = nach > von ? [nach + 1, nach - 1] : [nach - 2, nach + 1];
      h ^= Z[b[rv] * 128 + rv] ^ Z[b[rv] * 128 + rn];
      b[rn] = b[rv]; b[rv] = 0;
    }
    if ((fig & 7) === K) this.koenig[s ? 1 : 0] = nach;
    for (let i = 0; i < 4; i++) if (this.roch & (1 << i)) h ^= Z_ROCH[i];
    this.roch &= ROCH_MASKE[von] & ROCH_MASKE[nach];
    for (let i = 0; i < 4; i++) if (this.roch & (1 << i)) h ^= Z_ROCH[i];
    if (this.ep >= 0) h ^= Z_EP[this.ep];
    this.ep = (fl & 4) ? (von + nach) >> 1 : -1;
    if (this.ep >= 0) h ^= Z_EP[this.ep];
    this.seite ^= SCHWARZ;
    h ^= Z_SEITE;
    this.hash = h >>> 0;
  };

  Stellung.prototype.zurueck = function(){
    const [m, geschlagen, roch, ep, hash] = this.verlauf.pop();
    this.seite ^= SCHWARZ;
    const b = this.b, von = VON(m), nach = NACH(m), fl = FL(m), s = this.seite;
    const fig = UMW(m) ? P + s : b[nach];
    b[von] = fig;
    b[nach] = geschlagen;
    if (fl & 2) b[nach + (s ? -16 : 16)] = P + (s ^ SCHWARZ);
    if (fl & 1){
      const [rv, rn] = nach > von ? [nach + 1, nach - 1] : [nach - 2, nach + 1];
      b[rv] = b[rn]; b[rn] = 0;
    }
    if ((fig & 7) === K) this.koenig[s ? 1 : 0] = von;
    this.roch = roch; this.ep = ep; this.hash = hash;
  };

  Stellung.prototype.bewerte = function(){
    const b = this.b;
    let mat = [0, 0], pos = [0, 0], figurMat = 0;
    for (let sq = 0; sq < 128; sq++){
      if (sq & 0x88){ sq += 7; continue; }
      const v = b[sq]; if (!v) continue;
      const t = v & 7; if (t !== P && t !== K) figurMat += WERT[t];
    }
    const endspiel = figurMat <= 2600;
    for (let sq = 0; sq < 128; sq++){
      if (sq & 0x88){ sq += 7; continue; }
      const v = b[sq]; if (!v) continue;
      const t = v & 7, c = v & SCHWARZ ? 1 : 0;
      mat[c] += WERT[t];
      const tab = t === K && endspiel ? PST[7] : PST[t];
      pos[c] += tab[idx64(sq, c === 0)];
    }
    const w = mat[0] - mat[1] + pos[0] - pos[1];
    return this.seite ? -w : w;
  };

  // ---------- search ----------
  const MATT = 30000;
  const TT_GROESSE = 1 << 18;
  let ttHash = new Uint32Array(TT_GROESSE), ttZug = new Int32Array(TT_GROESSE), ttTiefe = new Int8Array(TT_GROESSE), ttWert = new Int16Array(TT_GROESSE), ttArt = new Int8Array(TT_GROESSE);
  let knoten = 0, frist = 0, abbruch = false, killer = [], rauschen = 0;

  function mvvLva(st, m){
    const ziel = st.b[NACH(m)];
    if (ziel) return 10 * WERT[ziel & 7] - WERT[st.b[VON(m)] & 7] + 10000;
    if (UMW(m)) return 9000;
    return 0;
  }

  function ruhe(st, alpha, beta, ply){
    knoten++;
    let stand = st.bewerte();
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const liste = st.zuege(true);
    liste.sort((a, b) => mvvLva(st, b) - mvvLva(st, a));
    for (const m of liste){
      st.ziehe(m);
      if (st.angegriffen(st.koenig[st.seite ? 0 : 1], st.seite)){ st.zurueck(); continue; }
      const w = -ruhe(st, -beta, -alpha, ply + 1);
      st.zurueck();
      if (w >= beta) return w;
      if (w > alpha) alpha = w;
    }
    return alpha;
  }

  function sucheKnoten(st, tiefe, alpha, beta, ply, wiederholung){
    if ((++knoten & 2047) === 0 && Date.now() > frist) abbruch = true;
    if (abbruch) return 0;
    if (ply > 0 && wiederholung.has(st.hash)) return 0;
    const imSchach = st.imSchach();
    if (imSchach) tiefe++;
    if (tiefe <= 0) return ruhe(st, alpha, beta, ply);

    const ti = st.hash & (TT_GROESSE - 1);
    let ttM = 0;
    if (ttHash[ti] === st.hash){
      ttM = ttZug[ti];
      if (ply > 0 && ttTiefe[ti] >= tiefe){
        const w = ttWert[ti];
        if (ttArt[ti] === 0) return w;
        if (ttArt[ti] === 1 && w >= beta) return w;
        if (ttArt[ti] === 2 && w <= alpha) return w;
      }
    }

    const liste = st.zuege(false);
    const k = killer[ply] || [];
    const prio = (m) => m === ttM ? 1e6 : mvvLva(st, m) || (m === k[0] ? 8000 : m === k[1] ? 7000 : 0);
    const pr = liste.map((m) => [prio(m), m]).sort((a, b) => b[0] - a[0]);
    const alphaStart = alpha;
    let best = -MATT - 1, bestM = 0, legal = 0;
    wiederholung.add(st.hash);
    for (const [, m] of pr){
      st.ziehe(m);
      if (st.angegriffen(st.koenig[st.seite ? 0 : 1], st.seite)){ st.zurueck(); continue; }
      legal++;
      let w;
      if (ply === 0 && rauschen){
        // widen the window by the noise range: only exact scores get noise, bad moves stay bad
        w = -sucheKnoten(st, tiefe - 1, -beta, -(alpha - rauschen), ply + 1, wiederholung);
      }else if (legal > 1){
        w = -sucheKnoten(st, tiefe - 1, -alpha - 1, -alpha, ply + 1, wiederholung);
        if (w > alpha && w < beta) w = -sucheKnoten(st, tiefe - 1, -beta, -alpha, ply + 1, wiederholung);
      }else w = -sucheKnoten(st, tiefe - 1, -beta, -alpha, ply + 1, wiederholung);
      if (ply === 0 && rauschen) w += Math.round((Math.random() * 2 - 1) * rauschen);
      st.zurueck();
      if (abbruch){ wiederholung.delete(st.hash); return 0; }
      if (w > best){ best = w; bestM = m; }
      if (w > alpha) alpha = w;
      if (alpha >= beta){
        if (!st.b[NACH(m)]){ killer[ply] = [m, k[0]]; }
        break;
      }
    }
    wiederholung.delete(st.hash);
    if (!legal) return imSchach ? -MATT + ply : 0;
    ttHash[ti] = st.hash; ttZug[ti] = bestM; ttTiefe[ti] = tiefe; ttWert[ti] = Math.max(-32000, Math.min(32000, best));
    ttArt[ti] = best <= alphaStart ? 2 : best >= beta ? 1 : 0;
    if (ply === 0) wurzelZug = bestM;
    return best;
  }
  let wurzelZug = 0;

  function zugText(m){
    const f = (sq) => String.fromCharCode(97 + (sq & 7)) + (8 - (sq >> 4));
    return f(VON(m)) + f(NACH(m)) + (UMW(m) ? " nbrq"[UMW(m) - 1] : "");
  }

  // stufe (level): {tiefe (depth), zeit (time), rauschen (noise)}; verlaufHashes: optional repetition list
  function suche(fen, stufe, frueher = []){
    const st = new Stellung(fen);
    killer = [];
    knoten = 0;
    abbruch = false;
    rauschen = stufe.rauschen || 0;
    frist = Date.now() + (stufe.zeit || 1000);
    const wiederholung = new Set(frueher.map((f) => new Stellung(f).hash));
    let bester = null, wert = 0, tiefeErreicht = 0;
    for (let t = 1; t <= (stufe.tiefe || 6); t++){
      wurzelZug = 0;
      const w = sucheKnoten(st, t, -MATT - 1, MATT + 1, 0, wiederholung);
      if (abbruch && bester) break;
      if (wurzelZug){ bester = wurzelZug; wert = w; tiefeErreicht = t; }
      if (abbruch) break;
      if (Math.abs(w) > MATT - 100) break;
    }
    if (!bester){
      // emergency: first legal move
      for (const m of st.zuege(false)){ st.ziehe(m); const ok = !st.angegriffen(st.koenig[st.seite ? 0 : 1], st.seite); st.zurueck(); if (ok){ bester = m; break; } }
    }
    const matt = Math.abs(wert) > MATT - 100 ? Math.sign(wert) * Math.ceil((MATT - Math.abs(wert)) / 2) : null;
    return { zug: bester ? zugText(bester) : null, wert, matt, tiefe: tiefeErreicht, knoten };
  }

  // perft for tests
  function perft(fen, tiefe){
    const st = new Stellung(fen);
    const lauf = (d) => {
      if (d === 0) return 1;
      let n = 0;
      for (const m of st.zuege(false)){
        st.ziehe(m);
        if (!st.angegriffen(st.koenig[st.seite ? 0 : 1], st.seite)) n += lauf(d - 1);
        st.zurueck();
      }
      return n;
    };
    return lauf(tiefe);
  }

  const api = { suche, perft };
  global.SchachEngine = api;

  // worker mode
  if (typeof document === "undefined" && typeof self !== "undefined" && typeof postMessage === "function"){
    self.onmessage = (e) => {
      const { id, fen, stufe, frueher } = e.data;
      postMessage({ id, ...suche(fen, stufe, frueher) });
    };
  }
  if (typeof module !== "undefined") module.exports = api;
})(typeof self !== "undefined" ? self : this);
