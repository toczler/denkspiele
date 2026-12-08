// gemeinsam.js – helpers shared by all games (no server needed)
const $ = (id) => document.getElementById(id);

// Speicher (storage): localStorage with a fallback (private window, blocked storage)
const Speicher = {
  lade(key, fallback = null){
    try{
      const raw = localStorage.getItem("denkspiele:" + key);
      return raw === null ? fallback : JSON.parse(raw);
    }catch(_){ return fallback; }
  },
  speichere(key, wert){
    try{ localStorage.setItem("denkspiele:" + key, JSON.stringify(wert)); return true; }
    catch(_){ return false; }
  },
  loesche(key){
    try{ localStorage.removeItem("denkspiele:" + key); }catch(_){}
  }
};

// Ton (sound): one shared AudioContext instead of one per tone
const Ton = (() => {
  let ctx = null;
  function context(){
    if (!ctx){
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  function spiele(freq, dauerMs = 200, typ = "sine", lautstaerke = 0.08){
    const c = context();
    if (!c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = typ;
    osc.frequency.value = freq;
    const t = c.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(lautstaerke, t + 0.01);
    gain.gain.setValueAtTime(lautstaerke, t + dauerMs / 1000 - 0.03);
    gain.gain.linearRampToValueAtTime(0, t + dauerMs / 1000);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + dauerMs / 1000 + 0.02);
  }
  return { spiele };
})();

const warte = (ms) => new Promise((r) => setTimeout(r, ms));

function setzeHinweis(el, text, art = ""){
  if (!el) return;
  el.textContent = text || "";
  el.className = "hinweis" + (art ? " " + art : "");
}

// overlay for the end of a game: zeigeOverlay("Title", "Text", [{text, onClick}])
function zeigeOverlay(titel, text, knoepfe = []){
  let ov = document.getElementById("overlay");
  if (!ov){
    ov = document.createElement("div");
    ov.id = "overlay";
    ov.className = "overlay";
    document.body.appendChild(ov);
  }
  ov.innerHTML = "";
  const karte = document.createElement("div");
  karte.className = "karte";
  const t = document.createElement("div"); t.className = "gross"; t.textContent = titel;
  const p = document.createElement("p"); p.className = "muted"; p.textContent = text;
  const z = document.createElement("div"); z.className = "zeile"; z.style.justifyContent = "center";
  const alle = knoepfe.length ? knoepfe : [{ text: "OK" }];
  alle.forEach((k, i) => {
    const b = document.createElement("button");
    b.className = "btn" + (i === 0 ? " prim" : "");
    b.textContent = k.text;
    b.addEventListener("click", () => { ov.hidden = true; k.onClick?.(); });
    z.appendChild(b);
  });
  karte.append(t, p, z);
  ov.appendChild(karte);
  ov.hidden = false;
}
