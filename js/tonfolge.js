// tonfolge.js – colour and tone memory game with three modes and a local high score list
(() => {
  // green E4, red A4, yellow C#5, blue E5 (A major chord)
  const FREQ = [329.63, 440.0, 554.37, 659.25];
  const TASTEN = { q:0, w:1, a:2, s:3, "7":0, "8":1, "4":2, "5":3 };
  const MODI = { normal: "Klassisch", rueckwaerts: "Rückwärts", neu: "Neu gemischt" };

  const pads = [...document.querySelectorAll(".pad")];
  let folge = [];
  let eingabe = 0;
  let zustand = "bereit"; // bereit (ready) | vorspielen (playing the sequence) | eingabe (input) | aus (over)
  let lauf = 0;           // cancels a running playback when a new game starts

  const modus = () => $("modus").value;

  function tempo(){
    const basis = Number($("tempo").value);
    const n = folge.length;
    const faktor = n >= 14 ? 0.7 : n >= 10 ? 0.8 : n >= 6 ? 0.9 : 1;
    return Math.round(basis * faktor);
  }

  function leuchte(i, ms){
    pads[i].classList.add("an");
    if ($("ton").checked) Ton.spiele(FREQ[i], ms, "triangle", 0.12);
    setTimeout(() => pads[i].classList.remove("an"), ms);
  }

  function setze(statusText, mitte){
    $("status").textContent = statusText;
    if (mitte !== undefined) $("mitteText").textContent = mitte;
    $("runde").textContent = String(folge.length);
    $("brett").classList.toggle("gesperrt", zustand !== "eingabe");
  }

  async function vorspielen(){
    const meinLauf = ++lauf;
    zustand = "vorspielen";
    setze("Merken …", "zuhören");
    await warte(500);
    const t = tempo();
    for (const p of folge){
      if (meinLauf !== lauf) return;
      leuchte(p, Math.round(t * 0.55));
      await warte(t);
    }
    if (meinLauf !== lauf) return;
    zustand = "eingabe";
    eingabe = 0;
    setze(modus() === "rueckwaerts" ? "Dein Zug – rückwärts!" : "Dein Zug", "du");
  }

  function neueRunde(){
    if (modus() === "neu"){
      const laenge = folge.length + 1;
      folge = Array.from({ length: laenge }, () => Math.floor(Math.random() * 4));
    }else{
      folge.push(Math.floor(Math.random() * 4));
    }
    vorspielen();
  }

  function start(){
    folge = [];
    setzeHinweis($("hinweis"), "");
    neueRunde();
  }

  function erwartet(){
    return modus() === "rueckwaerts" ? folge[folge.length - 1 - eingabe] : folge[eingabe];
  }

  async function druck(i){
    if (zustand !== "eingabe") return;
    leuchte(i, 180);
    if (i !== erwartet()){
      zustand = "aus";
      const punkte = folge.length - 1;
      setze("Falsch – Spiel vorbei", "Ende");
      if ($("ton").checked) Ton.spiele(110, 600, "sawtooth", 0.06);
      // show the correct colour
      const richtig = erwartet();
      await warte(250);
      pads[richtig].classList.add("an");
      setTimeout(() => pads[richtig].classList.remove("an"), 900);
      const platz = speichereErgebnis(punkte);
      setzeHinweis($("hinweis"),
        `Geschafft: ${punkte} Runde${punkte === 1 ? "" : "n"}` + (platz === 1 ? " – neuer Rekord!" : platz ? ` – Platz ${platz}` : ""),
        platz === 1 ? "gut" : "");
      return;
    }
    eingabe++;
    if (eingabe >= folge.length){
      zustand = "vorspielen";
      setze("Richtig!", "✓");
      await warte(600);
      neueRunde();
    }
  }

  // high score list per mode: top 10 by points
  function liste(){ return Speicher.lade("tonfolge.beste." + modus(), []); }

  function speichereErgebnis(punkte){
    if (punkte <= 0) return 0;
    const eintrag = { punkte, datum: new Date().toISOString() };
    const l = liste();
    l.push(eintrag);
    l.sort((a, b) => b.punkte - a.punkte || a.datum.localeCompare(b.datum));
    const top = l.slice(0, 10);
    Speicher.speichere("tonfolge.beste." + modus(), top);
    zeigeListe();
    const platz = top.indexOf(eintrag) + 1;
    return platz;
  }

  function zeigeListe(){
    $("modusName").textContent = "(" + MODI[modus()] + ")";
    const l = liste();
    const el = $("bestenliste");
    if (!l.length){ el.innerHTML = '<div class="muted">Noch keine Einträge</div>'; return; }
    el.innerHTML = l.map((e, i) => {
      const d = new Date(e.datum);
      const datum = d.toLocaleDateString("de-DE") + " " + d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
      return `<div><b>${i + 1}.</b> ${e.punkte} Runden <span class="muted">· ${datum}</span></div>`;
    }).join("");
  }

  pads.forEach((p, i) => p.addEventListener("pointerdown", (ev) => { ev.preventDefault(); druck(i); }));
  $("start").addEventListener("click", start);
  $("wiederholen").addEventListener("click", () => { if (folge.length && zustand === "eingabe") vorspielen(); });
  $("modus").addEventListener("change", () => {
    lauf++; folge = []; zustand = "bereit";
    setze("Drücke Start", "Bereit");
    zeigeListe();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.target.tagName === "SELECT") return;
    if (ev.key === " "){ ev.preventDefault(); if (zustand !== "vorspielen") start(); return; }
    const i = TASTEN[ev.key.toLowerCase()];
    if (i !== undefined) druck(i);
  });

  setze("Drücke Start", "Bereit");
  zeigeListe();
})();
