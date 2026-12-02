/* Kalibracja wizualizacji do utworu (Szkło, własny kod, MIT jak reszta projektu).

   Silnik liczy bas/środek/górę w stałych pasmach i względem długiej średniej – gęsty, głośny utwór daje wtedy prawie
   stałe wartości (obraz „płaski”), a cichy i rzadki – przesterowane. Tu każde pasmo jest mierzone w tym, co gra TERAZ:
   - poziom pasma (dB) jest rozciągany między ruchomym 5. i 95. percentylem z ostatnich ~10 s (po zmianie utworu albo
     ciszy – szybka nauka z pierwszych sekund); górna granica szybko rośnie i wolno opada, dolna odwrotnie;
   - bas ma ruchome okno wokół „punktu ciężkości” – wygładzonej częstotliwości najmocniejszego basu (30–170 Hz);
   - uderzenia: skok poziomu ponad średnią + k·odchylenie z ostatnich ~3 s (próg adaptacyjny, nie stały).
   Wynik w skali presetów MilkDrop: ok. 1 = średnio, uderzenie ok. 1,6–2,3.

   Koszt: bez własnej FFT (bierze widmo, które silnik i tak liczy), ok. 1 tys. mnożeń na falę i sortowanie do 300 liczb
   co 0,5 s – pomijalne także na telefonie. Nie przewiduje przyszłości i niczego nie zapisuje. */
(function (glob) {
  'use strict';
  const FS = 44100, N = 1024, BIN = FS / N;
  const SONDY = [35, 45, 55, 70, 85, 105, 130, 165];      // Hz – sondy basu (fala po uśrednieniu ×8)
  const D = 8, ND = N / D, FSD = FS / D;
  const OKNO_S = 10, NAUKA_S = 5, ODSWIEZ_MS = 500, CISZA_MS = 700;
  const ZAKRES_MIN = 5;                                    // dB – węższy zakres to nie dynamika, tylko szum pomiaru
  const dB = v => 20 * Math.log10(v + 1e-9);
  const ogr = (v, a, b) => v < a ? a : v > b ? b : v;

  /* Ruchome percentyle poziomu jednego pasma. */
  function Pasmo() {
    return { t: [], v: [], lo: 0, hi: 0, gotowe: false, norm: 0.5, val: 1, att: 1, ost: null };
  }
  function percentyle(p, od) {
    const w = [];
    for (let i = 0; i < p.v.length; i++) if (p.t[i] >= od) w.push(p.v[i]);
    if (w.length < 12) return null;
    w.sort((a, b) => a - b);
    return [w[Math.floor(0.05 * (w.length - 1))], w[Math.ceil(0.95 * (w.length - 1))]];
  }

  function nowa() {
    const S = {
      b: Pasmo(), m: Pasmo(), g: Pasmo(),
      fc: 70, fcPewne: false,                 // punkt ciężkości basu (Hz)
      ostT: 0, ostOdswiez: 0, start: -1, reset: -1, ciszaOd: -1, bylaCisza: false,
      strB: [], strA: [], ostGr: null, ostLb: null, ostLb2: null,
      pulsB: 0, pulsA: 0, ostUderzB: 0, ostUderzA: 0, uderzen: [],
      dec: new Float32Array(ND), cosT: [], sinT: [],
    };
    for (const f of SONDY) {
      const c = new Float32Array(ND), s = new Float32Array(ND);
      for (let i = 0; i < ND; i++) { c[i] = Math.cos(2 * Math.PI * f * i / FSD); s[i] = Math.sin(2 * Math.PI * f * i / FSD); }
      S.cosT.push(c); S.sinT.push(s);
    }
    const kMid = [Math.round(320 / BIN), Math.round(2800 / BIN)], kGora = [Math.round(2800 / BIN), Math.round(11025 / BIN)];
    // 12 grup widma (logarytmicznie 170 Hz – 11 kHz) do wykrywania uderzeń poza basem
    const grupy = [];
    for (let j = 0; j <= 12; j++) grupy.push(Math.max(1, Math.round(170 * Math.pow(11025 / 170, j / 12) / BIN)));

    /* Moc basu w sondach; zwraca [poziom okna wokół fc w dB, punkt ciężkości tej klatki w Hz, łączna moc]. */
    function bas(fala) {
      let sr = 0;
      for (let i = 0; i < ND; i++) { let a = 0; for (let j = 0; j < D; j++) a += fala[i * D + j]; S.dec[i] = a / D - 128; sr += S.dec[i]; }
      sr /= ND;
      // bez składowej stałej i liniowego trendu (inaczej przeciekają do najniższych sond)
      let sxy = 0, sxx = 0;
      for (let i = 0; i < ND; i++) { const x = i - (ND - 1) / 2; sxy += x * (S.dec[i] - sr); sxx += x * x; }
      const nach = sxy / sxx;
      let suma = 0, sumaLn = 0, okno = 0, wagi = 0;
      for (let k = 0; k < SONDY.length; k++) {
        let re = 0, im = 0;
        const c = S.cosT[k], s = S.sinT[k];
        for (let i = 0; i < ND; i++) { const v = S.dec[i] - sr - nach * (i - (ND - 1) / 2); re += v * c[i]; im += v * s[i]; }
        const moc = (re * re + im * im) / (ND * ND);
        suma += moc; sumaLn += moc * Math.log(SONDY[k]);
        const d = Math.log(SONDY[k] / S.fc), w = Math.exp(-d * d / (2 * 0.45 * 0.45));
        okno += w * moc; wagi += w;
      }
      return [10 * Math.log10(okno / wagi + 1e-9), suma > 1e-6 ? Math.exp(sumaLn / suma) : S.fc, suma];
    }

    function ustaw(p, poziom, t, dt, szybko) {
      p.t.push(t); p.v.push(poziom);
      while (p.t.length && t - p.t[0] > OKNO_S * 1000) { p.t.shift(); p.v.shift(); }
      if (!p.gotowe) { p.lo = poziom - ZAKRES_MIN / 2; p.hi = poziom + ZAKRES_MIN / 2; p.gotowe = true; }
      // zakres z percentyli (cel), granice gonią cel: w stronę rozszerzenia szybko, w stronę zwężenia wolno
      if (p.cel) {
        const wolno = szybko ? 1.0 : 4.0;
        p.hi += (p.cel[1] - p.hi) * (1 - Math.exp(-dt / (p.cel[1] > p.hi ? 0.25 : wolno)));
        p.lo += (p.cel[0] - p.lo) * (1 - Math.exp(-dt / (p.cel[0] < p.lo ? 0.25 : wolno)));
      }
      let lo = p.lo, hi = p.hi;
      if (hi - lo < ZAKRES_MIN) { const s = (lo + hi) / 2; lo = s - ZAKRES_MIN / 2; hi = s + ZAKRES_MIN / 2; }
      p.norm = ogr((poziom - lo) / (hi - lo), 0, 1.25);
      // nagły skok ponad zakres (nowa, głośniejsza część): granica dogania w ułamku sekundy, żeby obraz nie stał na maksimum
      if (poziom > p.hi) p.hi += (poziom - p.hi) * (1 - Math.exp(-dt / 0.4));
      if (poziom < p.lo) p.lo += (poziom - p.lo) * (1 - Math.exp(-dt / 0.4));
    }

    /* Próg adaptacyjny: średnia + k·odchylenie z ostatnich ~3 s; zwraca siłę uderzenia 0…1 (0 = brak). */
    function uderzenie(hist, v, t, k, min) {
      let n = 0, s = 0, s2 = 0;
      for (const h of hist) if (t - h[0] <= 3000) { n++; s += h[1]; s2 += h[1] * h[1]; }
      hist.push([t, v]);
      while (hist.length && t - hist[0][0] > 3000) hist.shift();
      if (n < 15) return 0;
      const sr = s / n, od = Math.sqrt(Math.max(0, s2 / n - sr * sr));
      const prog = Math.max(min, sr + k * od);
      return v > prog ? ogr(0.35 + 0.65 * (v - prog) / (2 * od + min), 0.35, 1) : 0;
    }

    function miekkiReset(t) {
      S.reset = t;
      for (const p of [S.b, S.m, S.g]) { p.t.length = 0; p.v.length = 0; p.cel = null; p.ost = null; }
      S.strB.length = 0; S.strA.length = 0; S.ostGr = null; S.ostLb = null; S.ostLb2 = null; S.fcPewne = false;
    }

    return {
      /** Nowy utwór (gdy program to wie): szybka nauka od nowa, dotychczasowe granice zostają jako punkt wyjścia. */
      nowyUtwor(t) { miekkiReset(t); },
      /**
       * Jedna klatka. `widmo` – moduły FFT silnika (512), `fala` – 1024 próbki 8-bit (środek 128), `t` – czas w ms,
       * `nowaFala` – czy fala jest świeża (analiza tylko wtedy; poza tym gasną impulsy i wygładzanie).
       * Zwraca { bass, mid, treb, bass_att, mid_att, treb_att, w } – w = ile brać z kalibracji (0…1).
       */
      krok(widmo, fala, t, nowaFala) {
        const dt = S.ostT ? ogr((t - S.ostT) / 1000, 0.001, 0.25) : 1 / 30;
        S.ostT = t;
        S.pulsB *= Math.exp(-dt / 0.13); S.pulsA *= Math.exp(-dt / 0.11);
        if (nowaFala) {
          let szczyt = 0;
          for (let i = 0; i < N; i += 2) { const d = Math.abs(fala[i] - 128); if (d > szczyt) szczyt = d; }
          if (szczyt < 2) {
            if (S.ciszaOd < 0) S.ciszaOd = t;
            if (t - S.ciszaOd > CISZA_MS) S.bylaCisza = true;
            for (const p of [S.b, S.m, S.g]) p.norm = 0;
          } else {
            if (S.bylaCisza) miekkiReset(t);
            S.ciszaOd = -1; S.bylaCisza = false;
            if (S.start < 0) { S.start = t; S.reset = t; }
            const szybko = t - S.reset < NAUKA_S * 1000;
            // bas: punkt ciężkości uczony tylko na mocnych klatkach (uderzenia stopy, nie szum między nimi)
            const [Lb, fcK, moc] = bas(fala);
            S.mocSr = S.mocSr == null ? moc : S.mocSr + (moc - S.mocSr) * 0.05;
            if (moc > 1.5 * S.mocSr && moc > 0.5) {
              S.fc += (ogr(fcK, 35, 165) - S.fc) * (S.fcPewne ? 0.12 : 0.5);
              S.fcPewne = true;
            }
            let sm = 0, sg = 0;
            for (let k = kMid[0]; k < kMid[1]; k++) sm += widmo[k];
            for (let k = kGora[0]; k < kGora[1]; k++) sg += widmo[k];
            ustaw(S.b, Lb, t, dt, szybko); ustaw(S.m, dB(sm), t, dt, szybko); ustaw(S.g, dB(sg), t, dt, szybko);
            // percentyle co pół sekundy: z okna 10 s, a tuż po resecie – z tego, co zebrane od resetu
            if (t - S.ostOdswiez >= ODSWIEZ_MS) {
              S.ostOdswiez = t;
              const od = Math.max(S.reset, t - OKNO_S * 1000);
              for (const p of [S.b, S.m, S.g]) { const c = percentyle(p, od); if (c) p.cel = c; }
              while (S.uderzen.length && t - S.uderzen[0] > 10000) S.uderzen.shift();
            }
            // uderzenia: bas – skok poziomu basu; reszta – suma skoków w 12 grupach widma
            // skok liczony od niższej z dwóch poprzednich klatek: stopa często narasta przez dwie klatki
            const skokB = S.ostLb == null ? 0 : Math.max(0, Lb - Math.min(S.ostLb, S.ostLb2 == null ? S.ostLb : S.ostLb2));
            S.ostLb2 = S.ostLb; S.ostLb = Lb;
            const gr = new Float32Array(12);
            let strumien = 0, maks = -200;
            for (let j = 0; j < 12; j++) { let s = 0; for (let k = grupy[j]; k < grupy[j + 1]; k++) s += widmo[k]; gr[j] = dB(s); if (gr[j] > maks) maks = gr[j]; }
            if (S.ostGr) for (let j = 0; j < 12; j++) if (gr[j] > maks - 30) strumien += Math.min(12, Math.max(0, gr[j] - S.ostGr[j]));
            S.ostGr = gr;
            const ub = uderzenie(S.strB, skokB, t, 1.2, 3), ua = uderzenie(S.strA, strumien, t, 1.5, 6);
            // uderzenie basu musi wynieść poziom w górną część zakresu (powrót z chwilowego dołka to nie uderzenie)
            if (ub > 0 && S.b.norm > 0.7 && t - S.ostUderzB > 180) { S.pulsB = Math.max(S.pulsB, ub); S.ostUderzB = t; S.uderzen.push(t); }
            if (ua > 0 && t - S.ostUderzA > 90) { S.pulsA = Math.max(S.pulsA, ua); S.ostUderzA = t; }
          }
        }
        // skala presetów: 0,3 (dno utworu) … ok. 1 (środek) … 1,8 (szczyt) + impuls uderzenia
        const mapa = n => 0.3 + 1.5 * Math.pow(n, 1.2);
        const wy = {};
        const dodatek = { b: 0.55 * S.pulsB, m: 0.2 * S.pulsA, g: 0.35 * S.pulsA };
        for (const [k, nazwa] of [['b', 'bass'], ['m', 'mid'], ['g', 'treb']]) {
          const p = S[k], v = mapa(p.norm) + dodatek[k];
          // „att”: wygładzone jak w silniku (szybko w górę, wolniej w dół)
          const tempo = v > p.att ? 0.2 : 0.5;
          p.att = p.att * Math.pow(tempo, dt * 30) + v * (1 - Math.pow(tempo, dt * 30));
          p.val = v;
          wy[nazwa] = v; wy[nazwa + '_att'] = p.att;
        }
        // pierwsze uruchomienie: płynne przejście od ustawień domyślnych silnika (ok. 2 s od pierwszego dźwięku)
        wy.w = S.start < 0 ? 0 : ogr((t - S.start) / 2000, 0, 1);
        return wy;
      },
      /** Do diagnostyki: punkt ciężkości basu (Hz), zakresy pasm (dB) i liczba uderzeń basu w ostatnich 10 s. */
      stan() {
        const z = p => Math.round((p.hi - p.lo) * 10) / 10;
        return { fc: Math.round(S.fc), bas: z(S.b), srodek: z(S.m), gora: z(S.g), uderzen: S.uderzen.length };
      },
    };
  }

  glob.SzkloKalibracja = nowa;
  if (typeof module !== 'undefined' && module.exports) module.exports = nowa;
})(typeof window !== 'undefined' ? window : globalThis);
