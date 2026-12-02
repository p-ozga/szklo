/* Wizualizacja Szkła: wspólny kod okna na PC (WebView2) i aplikacji Android (WebView).
   Silnik obrazu: Butterchurn (Jordan Berg, MIT) – otwarta implementacja formatu presetów MilkDrop w WebGL 2.
   Dźwięk nie idzie przez Web Audio: program podaje gotową falę (2 × 1024 próbki, 8 bitów) funkcją SzkloWiz.fala(). */
window.SzkloWiz = (function () {
  'use strict';
  const N = 1024;
  const S = { viz: null, canvas: null, idx: 0, raf: 0, ost: 0, ostFala: 0, ostZmiana: 0, auto: true, co: 30000, fps: 60, naNazwe: null,
              L: new Uint8Array(N).fill(128), R: new Uint8Array(N).fill(128), M: new Uint8Array(N).fill(128),
              SL: new Uint8Array(N), SR: new Uint8Array(N), SM: new Uint8Array(N),
              klatek: 0, jasnosc: -1, blad: '', probka: null,
              kal: null, kalOn: true, kalPauza: true, nowaFala: false, zywa: false };

  /* Bez dźwięku presety rysowałyby czarny ekran (fala = płaska linia). Zamiast tego spokojny, ściszony rytm: wolna stopa,
     bas, akord i lekki szum – obraz żyje, ale łagodniej niż przy muzyce. */
  function spokoj(t) {
    const fs = 44100, t0 = t / 1000, g = 0.6;
    for (let i = 0; i < N; i++) {
      const u = t0 + i / fs, tb = u % 0.8;
      const stopa = Math.exp(-tb * 10) * Math.sin(2 * Math.PI * (50 + 50 * Math.exp(-tb * 25)) * tb);
      const bas = 0.2 * Math.sin(2 * Math.PI * 73.4 * u);
      const akord = 0.1 * (Math.sin(2 * Math.PI * 293.7 * u) + Math.sin(2 * Math.PI * 370 * u + 1) + Math.sin(2 * Math.PI * 440 * u + 2));
      const szum = 0.04 * Math.sin(2 * Math.PI * 5274 * u + 7 * Math.sin(u * 3));
      const l = g * (0.6 * stopa + bas + akord + szum), r = g * (0.6 * stopa + bas + 0.1 * Math.sin(2 * Math.PI * 587 * u) + szum);
      S.SL[i] = 128 + 127 * Math.max(-1, Math.min(1, l)); S.SR[i] = 128 + 127 * Math.max(-1, Math.min(1, r)); S.SM[i] = (S.SL[i] + S.SR[i]) >> 1;
    }
  }
  /* Kalibracja do utworu (kalibracja.js): po tym, jak silnik policzy bas/środek/górę w stałych pasmach, podmieniamy je
     wartościami dopasowanymi do tego, co gra teraz. Wpięte w miejsce, w którym silnik liczy poziomy (wersja silnika jest
     przypięta); gdy czegoś brakuje albo kalibracja zawiedzie, zostają wartości silnika. */
  function podlaczKalibracje() {
    const r = S.viz && S.viz.renderer, al = r && r.audioLevels, au = r && r.audio;
    if (!window.SzkloKalibracja || !al || !al.val || !al.att || typeof al.updateAudioLevels !== 'function' || !au) return;
    S.kal = window.SzkloKalibracja();
    const silnika = al.updateAudioLevels;
    al.updateAudioLevels = function (fps, nr) {
      silnika.call(al, fps, nr);
      if (!S.kal || !S.kalOn || !au.freqArray || au.freqArray.length < 512) return;   // widmo powstaje przy pierwszej fali
      // spokojny rytm bez muzyki zostaje na ustawieniach silnika; po powrocie muzyki – szybka nauka od nowa
      if (!S.zywa) { S.kalPauza = true; return; }
      try {
        const t = performance.now();
        if (S.kalPauza) { S.kal.nowyUtwor(t); S.kalPauza = false; }
        const k = S.kal.krok(au.freqArray, S.M, t, S.nowaFala), w = k.w;
        S.nowaFala = false;
        al.val[0] += (k.bass - al.val[0]) * w; al.val[1] += (k.mid - al.val[1]) * w; al.val[2] += (k.treb - al.val[2]) * w;
        al.att[0] += (k.bass_att - al.att[0]) * w; al.att[1] += (k.mid_att - al.att[1]) * w; al.att[2] += (k.treb_att - al.att[2]) * w;
      } catch (e) {
        S.kal = null;
        S.blad = 'kalibracja: ' + (e && e.message ? e.message : e);
        console.error('wizualizacja: ' + S.blad);
      }
    };
  }
  const presety = () => window.SzkloPresety || [];

  function zaladuj(i, przejscie) {
    const p = presety();
    if (!S.viz || !p.length) return;
    S.idx = ((i % p.length) + p.length) % p.length;
    S.viz.loadPreset(p[S.idx].preset, przejscie);
    S.ostZmiana = performance.now();
    if (S.naNazwe) S.naNazwe(p[S.idx].nazwa, S.idx, p.length);
  }

  function klatka(t) {
    S.raf = requestAnimationFrame(klatka);
    if (!S.viz) return;
    const dt = (t - S.ost) / 1000;
    if (dt < 1 / S.fps - 0.002) return;
    S.ost = t;
    // bez świeżej fali dłużej niż 1,5 s (pauza, brak dźwięku) – spokojny ruch zamiast muzyki
    const zywa = t - S.ostFala < 1500;
    S.zywa = zywa;
    if (!zywa) spokoj(t);
    S.viz.render({ audioLevels: { timeByteArray: zywa ? S.M : S.SM, timeByteArrayL: zywa ? S.L : S.SL, timeByteArrayR: zywa ? S.R : S.SR },
                   elapsedTime: Math.min(Math.max(dt, 0.001), 0.2) });
    // diagnostyka: co 30 klatek średnia jasność obrazu (zaraz po narysowaniu, zanim bufor zostanie wyczyszczony)
    if (++S.klatek % 30 === 1) {
      try {
        if (!S.probka) { S.probka = document.createElement('canvas'); S.probka.width = S.probka.height = 16; }
        const x = S.probka.getContext('2d', { willReadFrequently: true });
        x.drawImage(S.canvas, 0, 0, 16, 16);
        const d = x.getImageData(0, 0, 16, 16).data;
        let s = 0;
        for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
        S.jasnosc = Math.round(s / 256 / 3);
      } catch (e) { S.jasnosc = -2; }
    }
    if (S.auto && t - S.ostZmiana > S.co) zaladuj(S.idx + 1, 2.7);
  }

  return {
    /** Uruchamia wizualizację na płótnie. Zwraca tekst błędu albo null. */
    start(canvas, opcje) {
      opcje = opcje || {};
      const B = window.butterchurn && (window.butterchurn.default || window.butterchurn);
      if (!B) return 'brak silnika wizualizacji';
      try {
        const proba = document.createElement('canvas').getContext('webgl2');
        if (!proba) return 'ta karta graficzna albo przeglądarka systemowa nie obsługuje WebGL 2';
        S.canvas = canvas;
        S.fps = opcje.fps || 60;
        S.naNazwe = opcje.naNazwe || null;
        if (opcje.co) S.co = opcje.co;
        S.viz = B.createVisualizer(null, canvas, { width: canvas.width, height: canvas.height, pixelRatio: 1, textureRatio: 1 });
        if (opcje.kalibracja === false) S.kalOn = false;
        podlaczKalibracje();
        zaladuj(opcje.preset != null ? opcje.preset : Math.floor(Math.random() * Math.max(1, presety().length)), 0);
        S.ost = performance.now();
        cancelAnimationFrame(S.raf);
        S.raf = requestAnimationFrame(klatka);
        return null;
      } catch (e) {
        S.viz = null;
        S.blad = String(e && e.message ? e.message : e);
        return 'nie udało się uruchomić wizualizacji: ' + (e && e.message ? e.message : e);
      }
    },
    stop() { cancelAnimationFrame(S.raf); S.raf = 0; },
    wznow() { if (S.viz && !S.raf) { S.ost = performance.now(); S.raf = requestAnimationFrame(klatka); } },
    dziala() { return !!S.viz && !!S.raf; },
    /** Stan do diagnostyki (aplikacja Android pokazuje go pod obrazem i zapisuje w dzienniku). */
    stan() {
      const c = S.canvas;
      return { viz: !!S.viz, raf: !!S.raf, klatek: S.klatek, w: c ? c.width : 0, h: c ? c.height : 0, jasnosc: S.jasnosc, slyszy: this.slyszy(),
               preset: this.nazwa(), blad: S.blad, widok: innerWidth + '×' + innerHeight, ukryta: document.hidden,
               kal: S.kal && S.kalOn ? S.kal.stan() : null };
    },
    /** Czy w ostatnich 1,5 s przyszedł dźwięk. */
    slyszy() { return performance.now() - S.ostFala < 1500; },
    /** Fala od programu: base64 z 2048 bajtów (1024 lewy, 1024 prawy; środek 128). */
    fala(b64) {
      const s = atob(b64);
      if (s.length < 2 * N) return;
      for (let i = 0; i < N; i++) {
        const l = s.charCodeAt(i), r = s.charCodeAt(N + i);
        S.L[i] = l; S.R[i] = r; S.M[i] = (l + r) >> 1;
      }
      S.ostFala = performance.now(); S.nowaFala = true;
    },
    /** Fala wprost z tablic (strona testowa). */
    falaTablice(l, r) { for (let i = 0; i < N; i++) { S.L[i] = l[i]; S.R[i] = r[i]; S.M[i] = (l[i] + r[i]) >> 1; } S.ostFala = performance.now(); S.nowaFala = true; },
    /** Program wie, że zaczął się inny utwór: kalibracja uczy się od nowa (bez tej podpowiedzi dopasuje się sama w kilka sekund). */
    nowyUtwor() { if (S.kal) S.kal.nowyUtwor(performance.now()); },
    /** Włącza/wyłącza kalibrację do utworu (wyłączona = wartości silnika jak przed 0.8.0). */
    kalibracja(b) { S.kalOn = !!b; S.kalPauza = true; },
    rozmiar(w, h) {
      if (!S.canvas) return;
      w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
      if (S.canvas.width === w && S.canvas.height === h) return;
      S.canvas.width = w; S.canvas.height = h;
      if (S.viz) S.viz.setRendererSize(w, h);
    },
    nastepny(krok) { zaladuj(S.idx + (krok == null ? 1 : krok), 1.5); },
    auto(b) { S.auto = !!b; S.ostZmiana = performance.now(); },
    nazwa() { const p = presety(); return p.length ? p[S.idx].nazwa : ''; },
  };
})();
