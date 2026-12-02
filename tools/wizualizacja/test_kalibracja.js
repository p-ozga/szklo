/* Próba kalibracji wizualizacji na sztucznych utworach: node tools/wizualizacja/test_kalibracja.js
   Porównuje wartości basu/środka/góry z silnika (stałe pasma, długa średnia – wzór z Butterchurn) z kalibracją
   (wspolne/wizualizacja/kalibracja.js) na dwóch różnych utworach i w sytuacjach brzegowych. Kod wyjścia 1 = błąd. */
'use strict';
const Kal = require('../../wspolne/wizualizacja/kalibracja.js');
const FS = 44100, N = 1024, KL = 30, BIN = FS / N;

// ── FFT (moduły 512 prążków, okno jak w silniku: brak okna, wynik |X|/N) ──
function widmo(bajty) {
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) re[i] = bajty[i] - 128;
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
  for (let d = 2; d <= N; d <<= 1) {
    const k = -2 * Math.PI / d;
    for (let i = 0; i < N; i += d) for (let j = 0; j < d / 2; j++) {
      const c = Math.cos(k * j), s = Math.sin(k * j), a = i + j, b = a + d / 2;
      const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
  const w = new Float32Array(N / 2);
  for (let i = 0; i < N / 2; i++) w[i] = Math.hypot(re[i], im[i]) / N;
  return w;
}
// ── wzór silnika: suma prążków pasma / długa średnia ──
function Silnik() {
  const st = [0, Math.round(320 / BIN) - 1, Math.round(2800 / BIN) - 1, Math.round(11025 / BIN) - 1];
  const avg = [1, 1, 1], dl = [1, 1, 1];
  let kl = 0;
  return w => {
    const wy = [];
    for (let h = 0; h < 3; h++) {
      let imm = 0; for (let k = st[h]; k < st[h + 1]; k++) imm += w[k];
      avg[h] = avg[h] * (imm > avg[h] ? 0.2 : 0.5) + imm * (1 - (imm > avg[h] ? 0.2 : 0.5));
      const r = kl < 50 ? 0.9 : 0.992; dl[h] = dl[h] * r + imm * (1 - r);
      wy.push(dl[h] < 0.001 ? 1 : imm / dl[h]);
    }
    kl++; return wy;
  };
}
// ── automatyczne wzmocnienie jak w rdzeniu (scope_bytes) ──
function Agc() {
  let env = 0;
  return prob => {
    let szczyt = 0; for (const v of prob) szczyt = Math.max(szczyt, Math.abs(v));
    env = Math.max(szczyt, env * 0.995);
    const g = env > 1e-4 ? Math.min(12, Math.max(1, 0.7 / env)) : 0;
    const b = new Uint8Array(N);
    for (let i = 0; i < N; i++) b[i] = 128 + Math.max(-1, Math.min(1, prob[i] * g)) * 127;
    return b;
  };
}
let ziarno = 12345;
const los = () => { ziarno = (ziarno * 1103515245 + 12345) & 0x7fffffff; return ziarno / 0x7fffffff * 2 - 1; };

// ── utwory: funkcja czasu (s) → próbka ──
const stopa = (t, okres, f0, f1, zanik) => { const tb = t % okres; return Math.exp(-tb * zanik) * Math.sin(2 * Math.PI * (f1 * tb + (f0 - f1) / 30 * (1 - Math.exp(-tb * 30)))); };
const gesty = t => {           // głośny, gęsty: stopa ~90 Hz 128 uderzeń/min, ciągły bas, akordy z lekkim rytmem (ok. 4 dB), talerze; ściśnięty
  const hat = ((t + 0.117) % 0.234 < 0.03) ? 0.25 * los() : 0.04 * los();
  const x = 0.9 * stopa(t, 0.469, 150, 90, 14) + 0.35 * Math.sin(2 * Math.PI * 90 * t) + 0.2 * (0.62 + 0.38 * Math.exp(-((t + 0.234) % 0.469) * 6)) * (Math.sin(2 * Math.PI * 440 * t) + Math.sin(2 * Math.PI * 554 * t + 1) + Math.sin(2 * Math.PI * 659 * t + 2)) + hat;
  return Math.tanh(1.8 * x) * 0.9;
};
const akustyczny = t => {      // cichy, rzadki: szarpnięcia strun, miękkie tąpnięcie 45 Hz co 1,2 s, bez talerzy
  const ts = t % 0.8, f = [196, 247, 294, 392][Math.floor(t / 0.8) % 4];
  const struna = Math.exp(-ts * 4) * (Math.sin(2 * Math.PI * f * ts) + 0.5 * Math.sin(2 * Math.PI * 2 * f * ts) + 0.25 * Math.sin(2 * Math.PI * 3 * f * ts) + 0.2 * Math.sin(2 * Math.PI * 9 * f * ts) * Math.exp(-ts * 12));
  return 0.06 * (struna + 1.2 * stopa(t, 1.2, 60, 45, 7) + 0.02 * los());
};

function graj(utwor, sekundy, kal, agc, sil, t0 = 0, zbieraj = () => true) {
  const wy = { sil: [[], [], []], kal: [[], [], []], w: 0 };
  for (let k = 0; k < sekundy * KL; k++) {
    const t = t0 + k / KL, prob = new Float32Array(N);
    for (let i = 0; i < N; i++) prob[i] = utwor(t + i / FS);
    const b = agc(prob), w = widmo(b), s = sil(w), c = kal.krok(w, b, t * 1000, true);
    for (const v of Object.values(c)) if (!Number.isFinite(v)) throw new Error('wynik nie jest liczbą w t=' + t);
    if (zbieraj(t - t0)) { for (let h = 0; h < 3; h++) { wy.sil[h].push(s[h]); wy.kal[h].push([c.bass, c.mid, c.treb][h]); } }
    wy.w = c.w;
  }
  return wy;
}
const rozrzut = v => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(0.95 * (s.length - 1))] - s[Math.floor(0.05 * (s.length - 1))]; };
const sr = v => v.reduce((a, b) => a + b, 0) / v.length;
const f2 = v => v.toFixed(2);
let bledy = 0;
const sprawdz = (ok, opis) => { console.log((ok ? '  ok   ' : '  BŁĄD ') + opis); if (!ok) bledy++; };

// SLAD=1: ślad basu klatka po klatce w gęstym utworze (K = początek stopy, * = wykryte uderzenie) – do strojenia
if (process.env.SLAD) {
  const kal = Kal(), agc = Agc(), wiersz = [];
  let ost = 0;
  for (let k = 0; k < 17 * KL; k++) {
    const t = k / KL, prob = new Float32Array(N);
    for (let i = 0; i < N; i++) prob[i] = gesty(t + i / FS);
    const b = agc(prob), c = kal.krok(widmo(b), b, t * 1000, true), n = kal.stan().uderzen;
    if (t >= 14) wiersz.push((n !== ost ? '*' : ' ') + c.bass.toFixed(2) + ((t % 0.469) < 1 / KL ? 'K' : ' '));
    ost = n;
  }
  console.log(wiersz.join(' '));
  process.exit(0);
}

for (const [nazwa, utwor, fcOd, fcDo, udOd, udDo] of [['gęsty, głośny (stopa ~90 Hz)', gesty, 70, 125, 15, 26], ['akustyczny, cichy (tąpnięcie ~45 Hz)', akustyczny, 35, 62, 5, 12]]) {
  const kal = Kal(), w = graj(utwor, 22, kal, Agc(), Silnik(), 0, t => t >= 6), st = kal.stan();
  console.log(`\n${nazwa}`);
  console.log(`  rozrzut (95.–5. percentyl) bas/środek/góra: silnik ${w.sil.map(v => f2(rozrzut(v))).join(' / ')}  →  kalibracja ${w.kal.map(v => f2(rozrzut(v))).join(' / ')}`);
  console.log(`  średnia bas/środek/góra po kalibracji: ${w.kal.map(v => f2(sr(v))).join(' / ')};  stan: ${JSON.stringify(st)}`);
  sprawdz(w.kal.every(v => rozrzut(v) >= 0.9), 'każde pasmo ma żywy ruch (rozrzut ≥ 0,9)');
  sprawdz(w.kal.every(v => sr(v) > 0.6 && sr(v) < 1.5), 'średnia w skali presetów (0,6–1,5)');
  sprawdz(st.fc >= fcOd && st.fc <= fcDo, `punkt ciężkości basu ${st.fc} Hz w oczekiwanym zakresie ${fcOd}–${fcDo} Hz`);
  sprawdz(st.uderzen >= udOd && st.uderzen <= udDo, `uderzenia basu w 10 s: ${st.uderzen} (oczekiwane ${udOd}–${udDo})`);
  sprawdz(w.w === 1, 'kalibracja w pełni włączona');
}

console.log('\nzmiana utworu bez przerwy (gęsty → akustyczny), bez podpowiedzi od programu');
{
  const kal = Kal(), agc = Agc(), sil = Silnik();
  graj(gesty, 15, kal, agc, sil, 0);
  const w = graj(akustyczny, 12, kal, agc, sil, 15, t => t >= 6);
  console.log(`  rozrzut po 6 s nowego utworu: ${w.kal.map(v => f2(rozrzut(v))).join(' / ')};  stan: ${JSON.stringify(kal.stan())}`);
  sprawdz(w.kal.every(v => rozrzut(v) >= 0.7), 'po 6 s obraz znów ma pełny ruch (rozrzut ≥ 0,7)');
}

console.log('\nnagle głośniejsza część (cichy → gęsty): obraz nie stoi na maksimum');
{
  const kal = Kal(), agc = Agc(), sil = Silnik();
  graj(akustyczny, 12, kal, agc, sil, 0);
  const w = graj(gesty, 4, kal, agc, sil, 12, t => t >= 1.5);
  const naMaks = w.kal[1].filter(v => v > 2.0).length / w.kal[1].length;
  console.log(`  udział klatek ze środkiem ponad 2,0 między 1,5 a 4 s: ${f2(naMaks)}`);
  sprawdz(naMaks < 0.25, 'po 1,5 s mniej niż 25% klatek na maksimum');
}

console.log('\ncisza, potem muzyka; stały ton');
{
  const kal = Kal(), agc = Agc(), sil = Silnik();
  const c = graj(() => 0, 3, kal, agc, sil, 0);
  sprawdz(c.w === 0, 'w ciszy kalibracja się nie włącza (zostają ustawienia domyślne)');
  const w = graj(gesty, 8, kal, agc, sil, 3, t => t >= 5);
  sprawdz(w.kal.every(v => rozrzut(v) >= 0.9), 'po ciszy 5 s nauki wystarcza do pełnego ruchu');
  const k2 = Kal(), ton = graj(t => 0.5 * Math.sin(2 * Math.PI * 440 * t), 12, k2, Agc(), Silnik(), 0, t => t >= 6);
  console.log(`  stały ton 440 Hz: środek ${f2(sr(ton.kal[1]))} ± ${f2(rozrzut(ton.kal[1]) / 2)}`);
  sprawdz(rozrzut(ton.kal[1]) < 0.5, 'stały ton nie jest sztucznie „rozbujany”');
}

console.log('\nkoszt');
{
  const kal = Kal(), agc = Agc(), prob = new Float32Array(N);
  for (let i = 0; i < N; i++) prob[i] = gesty(i / FS);
  const b = agc(prob), w = widmo(b), t0 = process.hrtime.bigint();
  for (let k = 0; k < 3000; k++) kal.krok(w, b, k * 33.3, true);
  const us = Number(process.hrtime.bigint() - t0) / 3000 / 1000;
  console.log(`  ${us.toFixed(1)} µs na klatkę (30 klatek/s → ${(us * 30 / 10000).toFixed(3)}% jednego rdzenia tego komputera)`);
  sprawdz(us < 300, 'poniżej 0,3 ms na klatkę');
}
console.log(bledy ? `\nBŁĘDY: ${bledy}` : '\nWszystko w porządku.');
process.exit(bledy ? 1 : 0);
