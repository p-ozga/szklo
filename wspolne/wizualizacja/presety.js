/* Presety wizualizacji Szkła – własne, napisane dla tego programu (licencja MIT jak reszta Szkła).
   Format: obiekty presetów silnika Butterchurn z równaniami jako funkcjami (bez eval).
   Zmienne jak w MilkDrop: time, bass/mid/treb (ok. 1 = średnio), *_att (wygładzone), x, y, rad, ang (na punkt siatki). */
(function () {
  'use strict';
  const PUSTY = { baseVals: { enabled: 0 } };
  const nic = a => a;
  const sin = Math.sin, cos = Math.cos, PI = Math.PI;

  function preset(nazwa, baseVals, cz) {
    const uzup = (lista, wzor) => { const w = (lista || []).slice(0, 4); while (w.length < 4) w.push(PUSTY); return w.map(e => e.baseVals.enabled ? Object.assign({ init_eqs: nic, frame_eqs: nic }, wzor, e) : e); };
    return {
      nazwa,
      preset: {
        // wektory ruchu (siatka kresek) i falowanie obrazu są w silniku domyślnie włączone – tu domyślnie wyłączone
        baseVals: Object.assign({ mv_a: 0, warp: 0 }, baseVals),
        init_eqs: cz.init || nic,
        frame_eqs: cz.frame || nic,
        pixel_eqs: cz.pixel || '',
        shapes: uzup(cz.shapes, {}),
        waves: uzup(cz.waves, { point_eqs: '' }),
        warp: cz.warp || '',
        comp: cz.comp || '',
      },
    };
  }
  // barwa krążąca w czasie: trzy sinusy przesunięte o 120°
  const barwa = (a, t, jasnosc = 0.5) => { a.wave_r = jasnosc + 0.5 * sin(t); a.wave_g = jasnosc + 0.5 * sin(t + 2.094); a.wave_b = jasnosc + 0.5 * sin(t + 4.189); };
  // to samo dla kształtów i fal własnych (pola r, g, b)
  const tecza = (o, t, jasnosc = 0.5) => { o.r = jasnosc + 0.5 * sin(t); o.g = jasnosc + 0.5 * sin(t + 2.094); o.b = jasnosc + 0.5 * sin(t + 4.189); };
  // powtarzalny „los” 0…1 z liczby (te same gwiazdy, bąbelki itd. w każdej klatce) i część ułamkowa
  const los = n => { const s = sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
  const frac = v => v - Math.floor(v);
  // kierunki (zmierzone w silniku): DY – znak przesunięcia obrazu w górę (dodatnie dy = w dół); UP – wysokość kształtu od dołu ekranu
  const DY = -1;
  const UP = y => y;
  // Położenie punktów fal własnych silnik liczy względem dłuższego boku ekranu (żeby koła były okrągłe), a kształtów –
  // wprost jako miejsce na ekranie (0…1, dół = 0). Pomocnicze (zmierzone na ekranie szerokim i wąskim):
  // naEkran – punkt fali w miejscu ekranu X, Y; wFali / wKsztalcie – przesunięcie (px, py) od środka w jednostkach, w których
  // 0,5 sięga krawędzi krótszego boku (to samo koło na każdym ekranie); okrag / okragK – punkt na okręgu o promieniu r.
  const naEkran = (a, X, Y) => { a.x = 0.5 + (X - 0.5) / a.aspectx; a.y = 0.5 + (Y - 0.5) / a.aspecty; };
  const wFali = (a, px, py) => { const k = 1 / Math.max(a.aspectx, a.aspecty); a.x = 0.5 + px * k; a.y = 0.5 + py * k; };
  const wKsztalcie = (a, px, py) => { const k = 1 / Math.max(a.aspectx, a.aspecty); a.x = 0.5 + px * k * a.aspectx; a.y = 0.5 + py * k * a.aspecty; };
  const okrag = (a, r, f) => wFali(a, r * cos(f), r * sin(f));
  const okragK = (a, r, f) => wKsztalcie(a, r * cos(f), r * sin(f));

  window.SzkloPresety = [
    preset('Szkło – Tunel', { decay: 0.975, wave_mode: 2, wave_a: 1.2, wave_scale: 1.1, wave_smoothing: 0.6, additivewave: 1, warp: 0.25, zoom: 1.03, darken_center: 1, gammaadj: 1.9, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.6); a.q1 = 0.04 + 0.05 * (a.bass_att - 1); a.rot = 0.015 * sin(a.time * 0.21); a.cx = 0.5 + 0.08 * sin(a.time * 0.33); a.cy = 0.5 + 0.08 * cos(a.time * 0.27); return a; },
      pixel: a => { a.zoom = 1.0 + a.q1 * (0.6 + 1.6 * a.rad); return a; },
    }),
    preset('Szkło – Wir', { decay: 0.965, wave_mode: 0, wave_a: 1.5, wave_scale: 0.9, wave_smoothing: 0.5, additivewave: 1, warp: 0.1, zoom: 0.985, gammaadj: 2.0, wave_thick: 1, wave_mystery: 0.3 }, {
      frame: a => { barwa(a, a.time * 0.45 + 1.0); a.q1 = 0.05 * sin(a.time * 0.17); a.q2 = 0.02 + 0.03 * (a.mid_att - 0.8); a.zoom = 0.985 + 0.02 * (a.bass - 1); return a; },
      pixel: a => { a.rot = a.q1 + a.q2 * (1.2 - a.rad) * 2.0; return a; },
    }),
    preset('Szkło – Zorza', { decay: 0.985, wave_mode: 6, wave_a: 1.4, wave_scale: 1.6, wave_smoothing: 0.8, additivewave: 1, warp: 0.02, zoom: 1.0, gammaadj: 2.1, wave_thick: 1, wave_y: 0.5, wave_mystery: 0 }, {
      frame: a => { a.wave_r = 0.15 + 0.25 * sin(a.time * 0.31); a.wave_g = 0.75 + 0.25 * sin(a.time * 0.23); a.wave_b = 0.65 + 0.3 * cos(a.time * 0.19); a.wave_y = 0.5 + 0.18 * sin(a.time * 0.4); a.q1 = a.time * 0.7; a.q2 = 0.006 + 0.006 * a.treb_att; return a; },
      pixel: a => { a.dx = a.q2 * sin(a.y * 9 + a.q1); a.dy = -0.004 - 0.003 * sin(a.x * 6 - a.q1 * 0.7); return a; },
    }),
    preset('Szkło – Kalejdoskop', { decay: 0.97, wave_mode: 3, wave_a: 1.3, wave_scale: 1.2, wave_smoothing: 0.4, additivewave: 1, warp: 0.6, warpscale: 1.6, warpanimspeed: 0.6, zoom: 1.02, echo_zoom: 1.0, echo_alpha: 0.5, echo_orient: 3, gammaadj: 1.8, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.8 + 3.0, 0.55); a.rot = 0.03 * sin(a.time * 0.13) + 0.01 * (a.bass - 1); a.zoom = 1.02 + 0.015 * sin(a.time * 0.37); a.echo_zoom = 1.0 + 0.1 * sin(a.time * 0.09); return a; },
    }),
    preset('Szkło – Puls', { decay: 0.94, wave_mode: 7, wave_a: 0.9, wave_scale: 0.8, wave_smoothing: 0.7, additivewave: 1, warp: 0.05, zoom: 0.96, gammaadj: 2.0, wave_r: 0.1, wave_g: 0.8, wave_b: 0.9, wave_mystery: -0.2 }, {
      frame: a => { a.rot = 0.01 * sin(a.time * 0.5); a.zoom = 0.96 - 0.02 * (a.bass_att - 1); a.wave_mystery = 0.4 * sin(a.time * 0.2); return a; },
      shapes: [
        { baseVals: { enabled: 1, sides: 48, additive: 1, x: 0.5, y: 0.5, rad: 0.2, r: 0.1, g: 0.75, b: 0.85, a: 0.9, r2: 0, g2: 0.1, b2: 0.2, a2: 0, border_a: 0 },
          frame_eqs: a => { a.rad = 0.08 + 0.14 * Math.max(0, a.bass - 0.6); a.r = 0.3 + 0.3 * sin(a.time * 0.7); a.g = 0.6 + 0.3 * sin(a.time * 0.5 + 2); a.b = 0.8; return a; } },
        { baseVals: { enabled: 1, sides: 6, additive: 1, thickoutline: 1, x: 0.5, y: 0.5, rad: 0.4, r: 0, g: 0, b: 0, a: 0, a2: 0, border_r: 0.2, border_g: 0.9, border_b: 1, border_a: 0.7 },
          frame_eqs: a => { a.rad = 0.3 + 0.12 * (a.mid_att - 0.8); a.ang = a.time * 0.3; a.border_a = 0.35 + 0.4 * Math.min(1, a.treb); return a; } },
      ],
    }),
    preset('Szkło – Kwiat', { decay: 0.972, wave_mode: 0, wave_a: 1.2, wave_scale: 0.6, wave_smoothing: 0.6, additivewave: 1, warp: 0.0, zoom: 1.0, gammaadj: 2.0, wave_thick: 1, wave_mystery: -0.5 }, {
      frame: a => { barwa(a, a.time * 0.5 + 5.0, 0.55); a.q1 = a.time * 0.6; a.q2 = 0.03 + 0.03 * (a.bass_att - 0.9); a.q3 = 5 + Math.floor(3.5 + 3.4 * sin(a.time * 0.05)); a.rot = 0.012 * sin(a.time * 0.11); return a; },
      pixel: a => { a.zoom = 1.0 + a.q2 * sin(a.ang * a.q3 + a.q1) + 0.012; return a; },
    }),
    preset('Szkło – Widmo', { decay: 0.955, wave_a: 0.0, warp: 0.08, zoom: 1.015, gammaadj: 2.0, darken_center: 1 }, {
      frame: a => { a.rot = 0.008 + 0.01 * sin(a.time * 0.15); a.zoom = 1.015 + 0.01 * (a.bass_att - 1); a.q1 = a.time; return a; },
      waves: [
        { baseVals: { enabled: 1, samples: 256, spectrum: 1, additive: 1, thick: 1, scaling: 1.4, smoothing: 0.6, r: 0.2, g: 0.9, b: 1, a: 1 },
          point_eqs: a => { const k = a.sample * 2 * PI + a.q1 * 0.2; const r = 0.14 + 0.32 * Math.min(1, a.value1 * 1.5); okrag(a, r, k); a.r = 0.3 + 0.7 * a.sample; a.g = 0.9 - 0.5 * a.sample; a.b = 1.0; return a; } },
        { baseVals: { enabled: 1, samples: 256, spectrum: 1, additive: 1, thick: 1, scaling: 1.4, smoothing: 0.6, r: 1, g: 0.5, b: 0.9, a: 0.8 },
          point_eqs: a => { const k = -a.sample * 2 * PI + a.q1 * 0.2 + PI; const r = 0.14 + 0.32 * Math.min(1, a.value2 * 1.5); okrag(a, r, k); a.r = 1.0; a.g = 0.3 + 0.5 * a.sample; a.b = 0.9 - 0.4 * a.sample; return a; } },
      ],
    }),
    preset('Szkło – Mgławica', { decay: 0.988, wave_mode: 1, wave_a: 0.7, wave_scale: 1.0, wave_smoothing: 0.3, additivewave: 1, warp: 1.4, warpscale: 2.4, warpanimspeed: 0.35, zoom: 1.004, gammaadj: 2.2, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.25 + 2.0, 0.6); a.rot = 0.004 * sin(a.time * 0.07); a.warp = 1.0 + 0.9 * (a.mid_att - 0.7); a.dx = 0.0015 * sin(a.time * 0.13); a.dy = 0.0015 * cos(a.time * 0.11); return a; },
    }),

    // ───────────── 0.7.9: kolejne własne obrazy ─────────────
    preset('Szkło – Spirala', { decay: 0.94, wave_a: 0, zoom: 1.01, gammaadj: 1.9 }, {
      frame: a => { a.q1 = a.time * 0.7; a.q2 = 0.5 + 0.5 * Math.min(1.5, a.bass_att); a.rot = 0.01; return a; },
      waves: [0, 1, 2].map(i => ({ baseVals: { enabled: 1, samples: 160, additive: 1, thick: 1, scaling: 1, smoothing: 0.5, r: 1, g: 1, b: 1, a: 1 },
        point_eqs: a => { const r = 0.02 + 0.46 * a.sample, f = a.sample * 9 * a.q2 + a.q1 + i * 2.094 + 0.15 * a.value1;
          okrag(a, r, f); tecza(a, i * 2.1 + a.sample * 2 + a.q1 * 0.3, 0.6); a.a = 0.4 + 0.6 * a.sample; return a; } })),
    }),
    preset('Szkło – Gwiazdy', { decay: 0.88, wave_a: 0, zoom: 1.02, gammaadj: 1.9 }, {
      frame: a => { a.zoom = 1.015 + 0.02 * Math.max(0, a.bass_att - 0.8); a.rot = 0.004 * sin(a.time * 0.1); return a; },
      shapes: [
        { baseVals: { enabled: 1, num_inst: 64, sides: 8, additive: 1, rad: 0.005, r: 1, g: 1, b: 1, a: 1, r2: 0.6, g2: 0.8, b2: 1, a2: 0, border_a: 0 },
          frame_eqs: a => { const k = a.instance, f = los(k) * 2 * PI, r = frac(a.time * (0.12 + 0.2 * los(k + 7)) + los(k + 3));
            a.x = 0.5 + cos(f) * r * r * 0.72; a.y = 0.5 + sin(f) * r * r * 0.72; a.rad = 0.003 + 0.02 * r * (0.7 + 0.5 * a.treb_att); a.a = Math.min(1, 0.3 + r * 2); a.b = 1; a.r = 0.75 + 0.25 * los(k + 1); a.g = 0.85; return a; } },
      ],
    }),
    preset('Szkło – Ocean', { decay: 0.975, wave_mode: 6, wave_a: 1.1, wave_scale: 1.3, wave_smoothing: 0.85, additivewave: 1, wave_y: 0.3, warp: 0.15, gammaadj: 2.0, wave_thick: 1 }, {
      frame: a => { a.wave_r = 0.05 + 0.1 * sin(a.time * 0.2); a.wave_g = 0.45 + 0.2 * sin(a.time * 0.17); a.wave_b = 0.95; a.wave_y = 0.3 + 0.05 * sin(a.time * 0.5); a.q1 = a.time; a.q2 = 0.004 + 0.004 * a.bass_att; return a; },
      pixel: a => { a.dy = a.q2 * sin(a.x * 8 + a.q1 * 1.3) - 0.002; a.dx = 0.003 * sin(a.y * 5 + a.q1 * 0.7); return a; },
    }),
    preset('Szkło – Ogień', { decay: 0.955, wave_a: 0, warp: 0.3, warpscale: 2.5, warpanimspeed: 1.6, gammaadj: 1.9 }, {
      frame: a => { a.q1 = 0.008 + 0.008 * Math.max(0, a.bass_att - 0.5); a.q2 = a.time * 2.2; return a; },
      pixel: a => { a.dy = DY * a.q1 * (0.6 + 0.8 * a.y); a.dx = 0.004 * sin(a.y * 18 + a.q2) * (1 - a.y); return a; },
      waves: [
        { baseVals: { enabled: 1, samples: 200, additive: 1, thick: 1, scaling: 1.5, smoothing: 0.5, r: 1, g: 0.5, b: 0.1, a: 1 },
          point_eqs: a => { naEkran(a, a.sample, 0.04 + 0.12 * Math.abs(a.value1)); a.g = 0.3 + 0.4 * Math.abs(a.value1) + 0.15 * sin(a.sample * 20 + a.q2); a.b = 0.05; return a; } },
      ],
    }),
    preset('Szkło – Deszcz', { decay: 0.93, wave_a: 0, gammaadj: 1.9 }, {
      frame: a => { a.q1 = Math.floor(a.time * 30); return a; },
      pixel: a => { a.dy = -DY * 0.012; a.dx = 0.0015; return a; },
      waves: [
        { baseVals: { enabled: 1, samples: 200, usedots: 1, additive: 1, thick: 1, scaling: 1, smoothing: 0, r: 0.6, g: 0.8, b: 1, a: 1 },
          point_eqs: a => { naEkran(a, los(a.sample * 311.7 + a.q1), los(a.sample * 173.3 + a.q1 * 1.7)); a.a = 0.25 + 0.75 * Math.min(1, Math.abs(a.value1) * 3); a.b = 1; a.g = 0.7 + 0.3 * a.a; a.r = 0.5; return a; } },
      ],
    }),
    preset('Szkło – Lissajous', { decay: 0.92, wave_a: 0, zoom: 1.008, gammaadj: 2.0 }, {
      frame: a => { a.rot = 0.006 * sin(a.time * 0.2); a.q1 = a.time * 0.5; return a; },
      waves: [
        { baseVals: { enabled: 1, samples: 512, additive: 1, thick: 1, scaling: 1.6, smoothing: 0.3, r: 1, g: 1, b: 1, a: 0.9 },
          point_eqs: a => { wFali(a, a.value1 * 0.6, a.value2 * 0.6); tecza(a, a.q1 + a.sample * 3, 0.55); return a; } },
      ],
    }),
    preset('Szkło – Słupki', { decay: 0.82, wave_a: 0, gammaadj: 1.7 }, {
      pixel: a => { a.dy = DY * 0.004; return a; },
      waves: [
        { baseVals: { enabled: 1, samples: 256, spectrum: 1, additive: 1, thick: 1, scaling: 1.0, smoothing: 0.5, r: 1, g: 1, b: 1, a: 1 },
          point_eqs: a => { const j = Math.round(a.sample * 255), s = Math.floor(j / 4), p = j % 4, x = 0.06 + 0.88 * (s + 0.5) / 64;
            naEkran(a, x, 0.08 + ((p === 1 || p === 2) ? Math.min(0.8, 0.02 + a.value1 * 2.2) : 0)); tecza(a, x * 5 + 1, 0.55); return a; } },
      ],
    }),
    preset('Szkło – Sonar', { decay: 0.95, wave_a: 0, gammaadj: 1.8 }, {
      shapes: [
        { baseVals: { enabled: 1, num_inst: 6, sides: 64, thickoutline: 1, rad: 0.2, a: 0, a2: 0, border_r: 0.2, border_g: 0.95, border_b: 0.85, border_a: 1 },
          frame_eqs: a => { const f = frac(a.time * 0.25 + a.instance / 6); a.rad = 0.04 + 0.62 * f; a.border_a = (1 - f) * (0.45 + 0.45 * Math.min(1.5, a.bass)); return a; } },
        { baseVals: { enabled: 1, sides: 32, additive: 1, rad: 0.04, r: 0.4, g: 1, b: 0.9, a: 0.9, r2: 0, g2: 0.3, b2: 0.3, a2: 0, border_a: 0 },
          frame_eqs: a => { a.rad = 0.03 + 0.06 * Math.max(0, a.bass - 0.7); return a; } },
      ],
    }),
    preset('Szkło – Kryształ', { decay: 0.98, wave_mode: 2, wave_a: 1.5, wave_scale: 1.2, additivewave: 1, gammaadj: 2.3, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.5 + 4, 0.6); return a; },
      shapes: [
        { baseVals: { enabled: 1, sides: 6, textured: 1, rad: 0.47, tex_zoom: 1.04, r: 0.99, g: 0.99, b: 0.99, a: 1, r2: 0.99, g2: 0.99, b2: 0.99, a2: 1, border_a: 0 },
          frame_eqs: a => { a.ang = a.time * 0.05; a.tex_ang = 0.07 * sin(a.time * 0.13) + 0.02 * (a.mid - 1); a.tex_zoom = 1.03 + 0.03 * sin(a.time * 0.21); return a; } },
        { baseVals: { enabled: 1, sides: 6, additive: 1, thickoutline: 1, rad: 0.1, a: 0.15, a2: 0, r: 0.6, g: 0.9, b: 1, border_r: 1, border_g: 1, border_b: 1, border_a: 1 },
          frame_eqs: a => { a.ang = -a.time * 0.3; a.rad = 0.12 + 0.1 * Math.max(0, a.bass - 0.6); a.border_r = 0.6 + 0.4 * sin(a.time); a.border_g = 0.6 + 0.4 * sin(a.time + 2); a.border_b = 1; return a; } },
      ],
    }),
    preset('Szkło – Mandala', { decay: 0.97, wave_mode: 3, wave_a: 1.2, wave_scale: 1.0, wave_smoothing: 0.5, additivewave: 1, warp: 0.4, zoom: 1.01, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.6 + 2, 0.55); a.rot = 0.02 * sin(a.time * 0.17); a.q1 = a.time * 0.05; return a; },
      comp: `shader_body {
  vec2 p = uv - 0.5;
  float r = length(p);
  float a = atan(p.y, p.x) + q1;
  float s = 1.0471976;
  a = abs(mod(a, s) - 0.5 * s);
  ret = texture(sampler_main, 0.5 + r * vec2(cos(a), sin(a))).rgb * 2.2;
}`,
    }),
    preset('Szkło – Plazma', { decay: 0.96, wave_mode: 7, wave_a: 0.8, wave_scale: 1.0, additivewave: 1, warp: 0.6, zoom: 1.0, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.3, 0.6); a.q1 = a.time * 0.8; a.q2 = a.time * 0.2; a.q3 = Math.min(1, Math.max(0, a.bass_att - 0.5)); return a; },
      comp: `shader_body {
  vec2 p = uv * 6.0;
  float v = sin(p.x + q1) + sin(p.y * 1.3 - q1 * 0.7) + sin((p.x + p.y) * 0.7 + q1 * 0.5) + sin(length(p - 3.0) * 1.5 - q1);
  vec3 pl = 0.5 + 0.5 * sin(vec3(0.0, 2.1, 4.2) + v * 1.2 + q2);
  ret = texture(sampler_main, uv).rgb * 1.8 + pl * (0.12 + 0.35 * q3);
}`,
    }),
    preset('Szkło – Siatka', { decay: 0.95, wave_mode: 1, wave_a: 0.8, wave_scale: 0.9, additivewave: 1, warp: 0.9, warpscale: 1.4, warpanimspeed: 0.8, zoom: 1.01, gammaadj: 1.9, mv_a: 0.7, mv_x: 40, mv_y: 30, mv_l: 2.5, mv_dx: 0, mv_dy: 0, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.4 + 3, 0.5); a.mv_r = 0.3 + 0.3 * sin(a.time * 0.3); a.mv_g = 0.7; a.mv_b = 0.9; a.mv_a = 0.35 + 0.4 * Math.min(1, a.mid_att); a.warp = 0.6 + 0.6 * (a.bass_att - 0.8); return a; },
      pixel: a => { a.rot = 0.01 * sin(a.rad * 6 + a.time); return a; },
    }),
    preset('Szkło – Kręgi na wodzie', { decay: 0.975, wave_mode: 0, wave_a: 1.0, wave_scale: 0.5, wave_smoothing: 0.7, additivewave: 1, gammaadj: 2.0, wave_thick: 1 }, {
      frame: a => { a.wave_r = 0.3; a.wave_g = 0.7 + 0.3 * sin(a.time * 0.3); a.wave_b = 1; a.q1 = 0.006 + 0.014 * Math.max(0, a.bass_att - 0.6); a.q2 = a.time * 4; return a; },
      pixel: a => { a.zoom = 1.0 + a.q1 * sin(a.rad * 28 - a.q2); return a; },
    }),
    preset('Szkło – Hipnoza', { decay: 0.96, wave_mode: 0, wave_a: 1.4, wave_scale: 0.95, wave_smoothing: 0.4, additivewave: 1, zoom: 0.95, darken_center: 1, gammaadj: 2.0, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.35 + 1.5, 0.7); a.rot = 0.035 * sin(a.time * 0.3); a.zoom = 0.955 - 0.015 * (a.bass_att - 1); return a; },
    }),
    preset('Szkło – Neon', { decay: 0.9, wave_a: 0.4, wave_mode: 6, wave_scale: 0.6, additivewave: 1, zoom: 1.012, gammaadj: 1.8, ob_size: 0.01, ob_a: 0.4 }, {
      frame: a => { a.ob_r = 0.2 + 0.2 * sin(a.time); a.ob_g = 0.9; a.ob_b = 1; a.ob_a = 0.2 + 0.4 * Math.min(1, a.treb); return a; },
      shapes: [
        { baseVals: { enabled: 1, sides: 3, thickoutline: 1, rad: 0.2, a: 0, a2: 0, border_r: 1, border_g: 0.2, border_b: 0.8, border_a: 1 },
          frame_eqs: a => { a.ang = a.time * 0.5; a.rad = 0.18 + 0.1 * Math.max(0, a.bass - 0.7); return a; } },
        { baseVals: { enabled: 1, sides: 4, thickoutline: 1, rad: 0.28, a: 0, a2: 0, border_r: 0.2, border_g: 0.9, border_b: 1, border_a: 1 },
          frame_eqs: a => { a.ang = -a.time * 0.35; a.rad = 0.26 + 0.08 * Math.max(0, a.mid - 0.7); return a; } },
        { baseVals: { enabled: 1, sides: 5, thickoutline: 1, rad: 0.36, a: 0, a2: 0, border_r: 1, border_g: 0.85, border_b: 0.2, border_a: 0.9 },
          frame_eqs: a => { a.ang = a.time * 0.22; a.rad = 0.34 + 0.06 * Math.max(0, a.treb - 0.7); return a; } },
      ],
    }),
    preset('Szkło – Galaktyka', { decay: 0.985, wave_mode: 3, wave_a: 1.3, wave_scale: 1.1, additivewave: 1, zoom: 0.995, gammaadj: 2.1, wave_thick: 1 }, {
      frame: a => { a.wave_r = 0.6 + 0.3 * sin(a.time * 0.2); a.wave_g = 0.35; a.wave_b = 1; a.q1 = 0.025 + 0.015 * (a.mid_att - 0.8); return a; },
      pixel: a => { a.rot = a.q1 * (1 - a.rad); return a; },
      shapes: [
        { baseVals: { enabled: 1, sides: 40, additive: 1, rad: 0.08, r: 1, g: 0.85, b: 0.6, a: 0.5, r2: 0.4, g2: 0.1, b2: 0.6, a2: 0, border_a: 0 },
          frame_eqs: a => { a.rad = 0.06 + 0.05 * Math.max(0, a.bass - 0.6); return a; } },
      ],
    }),
    preset('Szkło – Helisa', { decay: 0.9, wave_a: 0, gammaadj: 1.8 }, {
      frame: a => { a.q1 = a.time * 1.6; return a; },
      pixel: a => { a.dx = -0.002; return a; },
      waves: [
        { baseVals: { enabled: 1, samples: 160, additive: 1, thick: 1, scaling: 1, smoothing: 0.5, r: 0.3, g: 0.9, b: 1, a: 1 },
          point_eqs: a => { naEkran(a, 0.04 + 0.92 * a.sample, 0.5 + 0.25 * sin(a.sample * 12 + a.q1) + 0.06 * a.value1); a.a = 0.55 + 0.45 * cos(a.sample * 12 + a.q1); return a; } },
        { baseVals: { enabled: 1, samples: 160, additive: 1, thick: 1, scaling: 1, smoothing: 0.5, r: 1, g: 0.4, b: 0.8, a: 1 },
          point_eqs: a => { naEkran(a, 0.04 + 0.92 * a.sample, 0.5 - 0.25 * sin(a.sample * 12 + a.q1) + 0.06 * a.value2); a.a = 0.55 - 0.45 * cos(a.sample * 12 + a.q1); return a; } },
        { baseVals: { enabled: 1, samples: 96, additive: 1, usedots: 1, thick: 1, scaling: 1, smoothing: 0, r: 0.9, g: 0.9, b: 1, a: 0.6 },
          point_eqs: a => { const j = Math.floor(a.sample * 95), s = Math.floor(j / 4), u = (s + 0.5) / 24, f = ((j % 4) / 3 - 0.5) * 2; naEkran(a, 0.04 + 0.92 * u, 0.5 + 0.25 * f * sin(u * 12 + a.q1)); return a; } },
      ],
    }),
    preset('Szkło – EKG', { decay: 0.985, wave_a: 0, gammaadj: 1.9 }, {
      pixel: a => { a.dx = -0.006; return a; },
      waves: [
        { baseVals: { enabled: 1, samples: 64, additive: 1, thick: 1, scaling: 1, smoothing: 0.2, r: 0.2, g: 1, b: 0.4, a: 1 },
          point_eqs: a => { naEkran(a, 0.9 + 0.06 * a.sample, 0.5 + 0.35 * a.value1 * (0.6 + 0.6 * Math.min(1.2, a.bass))); return a; } },
      ],
    }),
    preset('Szkło – Promienie', { decay: 0.9, wave_a: 0, zoom: 1.025, gammaadj: 1.8 }, {
      frame: a => { a.q1 = a.time * 0.3; a.rot = 0.01 * sin(a.time * 0.2); return a; },
      waves: [
        { baseVals: { enabled: 1, samples: 200, additive: 1, thick: 1, scaling: 1.5, smoothing: 0.2, r: 1, g: 0.8, b: 0.3, a: 1 },
          point_eqs: a => { const i = Math.round(a.sample * 199), k = Math.floor(i / 2), f = k * 2.39996 + a.q1, r = i % 2 ? 0.06 + 0.42 * Math.min(1, Math.abs(a.value1) * 1.5) : 0.02;
            okrag(a, r, f); a.r = 1; a.g = 0.55 + 0.4 * sin(k * 0.3 + a.q1); a.b = 0.3 + 0.3 * cos(k * 0.2); return a; } },
      ],
    }),
    preset('Szkło – Bąbelki', { decay: 0.92, wave_a: 0.3, wave_mode: 6, wave_y: 0.1, additivewave: 1, gammaadj: 1.8 }, {
      frame: a => { a.wave_r = 0.2; a.wave_g = 0.8; a.wave_b = 1; return a; },
      shapes: [
        { baseVals: { enabled: 1, num_inst: 24, sides: 28, additive: 1, rad: 0.03, r: 0.6, g: 1, b: 1, a: 0.15, r2: 0.1, g2: 0.5, b2: 0.8, a2: 0.05, border_r: 0.7, border_g: 1, border_b: 1, border_a: 0.7 },
          frame_eqs: a => { const k = a.instance, f = frac(a.time * (0.05 + 0.08 * los(k)) + los(k + 5));
            a.y = UP(f * 1.2 - 0.1); a.x = 0.05 + 0.9 * los(k + 1) + 0.03 * sin(a.time * 2 + k); a.rad = (0.012 + 0.035 * los(k + 2)) * (0.8 + 0.4 * a.bass_att); return a; } },
      ],
    }),
    preset('Szkło – Lawa', { decay: 0.985, wave_a: 0, warp: 1.2, warpscale: 2.2, warpanimspeed: 0.4, gammaadj: 1.8 }, {
      shapes: [
        { baseVals: { enabled: 1, num_inst: 5, sides: 40, additive: 1, rad: 0.16, r: 1, g: 0.5, b: 0.1, a: 0.6, r2: 0.6, g2: 0.05, b2: 0.2, a2: 0, border_a: 0 },
          frame_eqs: a => { const k = a.instance; a.x = 0.5 + 0.3 * sin(a.time * (0.13 + 0.04 * k) + k * 1.7); a.y = 0.5 + 0.32 * sin(a.time * (0.09 + 0.03 * k) + k * 2.9);
            a.rad = (0.1 + 0.06 * los(k)) * (0.85 + 0.3 * a.bass_att); a.g = 0.35 + 0.3 * sin(a.time * 0.3 + k); return a; } },
      ],
    }),
    preset('Szkło – Tęcza', { decay: 0.93, wave_a: 0, gammaadj: 1.9, zoom: 1.006 }, {
      shapes: [
        { baseVals: { enabled: 1, num_inst: 7, sides: 72, thickoutline: 1, x: 0.5, y: -0.05, rad: 0.6, a: 0, a2: 0, border_a: 1 },
          frame_eqs: a => { const k = a.instance, w = [a.bass, a.bass, a.mid, a.mid, a.mid, a.treb, a.treb][k];
            a.y = UP(-0.12); a.rad = 0.62 + k * 0.06 + 0.02 * sin(a.time + k); const h = k / 7 * 5.2; a.border_r = 0.5 + 0.5 * cos(h); a.border_g = 0.5 + 0.5 * cos(h - 2.094); a.border_b = 0.5 + 0.5 * cos(h - 4.189); a.border_a = 0.35 + 0.6 * Math.min(1, w); return a; } },
      ],
    }),
    preset('Szkło – Pryzmat', { decay: 0.95, wave_mode: 1, wave_a: 1.1, wave_scale: 1.0, additivewave: 1, zoom: 1.015, wave_thick: 1 }, {
      frame: a => { a.wave_r = 1; a.wave_g = 1; a.wave_b = 1; a.rot = 0.02 * sin(a.time * 0.23); a.q1 = 0.008 + 0.03 * Math.max(0, a.bass_att - 0.7); return a; },
      shapes: [
        { baseVals: { enabled: 1, sides: 3, thickoutline: 1, rad: 0.22, a: 0, a2: 0, border_r: 1, border_g: 1, border_b: 1, border_a: 0.8 },
          frame_eqs: a => { a.ang = a.time * 0.4; return a; } },
      ],
      comp: `shader_body {
  vec2 d = (uv - 0.5) * q1;
  ret = vec3(texture(sampler_main, uv + d).r, texture(sampler_main, uv).g, texture(sampler_main, uv - d).b) * 2.0;
}`,
    }),
    preset('Szkło – Lustro', { decay: 0.97, wave_mode: 4, wave_a: 1.2, wave_scale: 1.1, wave_smoothing: 0.6, additivewave: 1, warp: 0.5, zoom: 1.01, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.5 + 0.3, 0.55); a.cx = 0.5 + 0.2 * sin(a.time * 0.23); a.cy = 0.5 + 0.2 * cos(a.time * 0.19); a.rot = 0.02 * sin(a.time * 0.1); return a; },
      comp: `shader_body {
  ret = texture(sampler_main, 0.5 + abs(uv - 0.5)).rgb * 2.1;
}`,
    }),
    preset('Szkło – Wiatr', { decay: 0.97, wave_mode: 3, wave_a: 0.8, wave_scale: 1.2, additivewave: 1, gammaadj: 2.0, wave_thick: 1 }, {
      frame: a => { a.wave_r = 0.8; a.wave_g = 0.9; a.wave_b = 0.85 + 0.15 * sin(a.time); a.q1 = 0.006 + 0.006 * a.mid_att; a.q2 = a.time; return a; },
      pixel: a => { a.dx = a.q1 * (0.7 + 0.3 * sin(a.y * 12 + a.q2)); a.dy = 0.003 * sin(a.x * 7 - a.q2); return a; },
    }),
    preset('Szkło – Radar', { decay: 0.985, wave_a: 0, gammaadj: 1.8 }, {
      frame: a => { a.q1 = a.time * 1.5; a.q2 = Math.floor(a.time * 0.5); return a; },
      waves: [
        { baseVals: { enabled: 1, samples: 64, additive: 1, thick: 1, scaling: 1, smoothing: 0, r: 0.3, g: 1, b: 0.5, a: 1 },
          point_eqs: a => { okrag(a, a.sample * 0.46, a.q1); a.a = 0.4 + 0.6 * a.sample; return a; } },
      ],
      shapes: [
        { baseVals: { enabled: 1, num_inst: 3, sides: 64, thickoutline: 0, rad: 0.15, a: 0, a2: 0, border_r: 0.2, border_g: 0.7, border_b: 0.4, border_a: 0.25 },
          frame_eqs: a => { a.rad = 0.155 * (a.instance + 1); return a; } },
        { baseVals: { enabled: 1, num_inst: 6, sides: 12, additive: 1, rad: 0.015, r: 0.5, g: 1, b: 0.6, a: 1, r2: 0, g2: 0.5, b2: 0.2, a2: 0, border_a: 0 },
          frame_eqs: a => { const k = a.instance + a.q2 * 7, f = los(k) * 2 * PI, r = 0.08 + 0.36 * los(k + 1); okragK(a, r, f); a.a = 0.3 + 0.7 * Math.min(1, a.treb_att); a.rad = 0.01 + 0.01 * a.treb; return a; } },
      ],
    }),
    preset('Szkło – Kwadratowy tunel', { decay: 0.96, wave_a: 0, zoom: 1.06, gammaadj: 1.8 }, {
      frame: a => { a.rot = 0.012 + 0.008 * sin(a.time * 0.2); a.zoom = 1.05 + 0.02 * Math.max(0, a.bass_att - 0.8); return a; },
      shapes: [
        { baseVals: { enabled: 1, sides: 4, thickoutline: 1, rad: 0.12, a: 0, a2: 0, border_a: 1 },
          frame_eqs: a => { a.rad = 0.1 + 0.06 * Math.max(0, a.bass - 0.6); a.ang = a.time * 0.2 + PI / 4; a.border_r = 0.5 + 0.5 * sin(a.time * 0.7); a.border_g = 0.5 + 0.5 * sin(a.time * 0.7 + 2.1); a.border_b = 0.5 + 0.5 * sin(a.time * 0.7 + 4.2); return a; } },
      ],
    }),
    preset('Szkło – Złoty pył', { decay: 0.985, wave_mode: 2, wave_a: 0.8, wave_scale: 1.1, additivewave: 1, warp: 2.0, warpscale: 3.0, warpanimspeed: 0.5, zoom: 1.01, gammaadj: 2.1, wave_thick: 1 }, {
      frame: a => { a.wave_r = 1; a.wave_g = 0.75 + 0.15 * sin(a.time * 0.4); a.wave_b = 0.3; a.warp = 1.5 + 0.8 * (a.mid_att - 0.8); return a; },
    }),
    preset('Szkło – Witraż', { decay: 0.98, wave_mode: 2, wave_a: 1.0, additivewave: 1, warp: 0.8, warpscale: 1.3, zoom: 1.0, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.4, 0.6); return a; },
      shapes: [
        { baseVals: { enabled: 1, num_inst: 4, sides: 5, additive: 1, rad: 0.15, a: 0.5, a2: 0.2, border_a: 0 },
          frame_eqs: a => { const k = a.instance; a.x = 0.5 + 0.28 * sin(a.time * (0.2 + 0.05 * k) + k * 1.6); a.y = 0.5 + 0.28 * cos(a.time * (0.17 + 0.04 * k) + k); a.ang = a.time * 0.1 * (k + 1);
            a.rad = 0.12 + 0.05 * Math.max(0, a.bass - 0.7); tecza(a, k * 1.6 + a.time * 0.2, 0.5); a.r2 = a.r; a.g2 = a.g; a.b2 = a.b; return a; } },
      ],
      comp: `shader_body {
  vec3 c = texture(sampler_main, uv).rgb * 2.0;
  vec2 px = 1.5 / texsize.xy;
  vec3 gx = texture(sampler_main, uv + vec2(px.x, 0.0)).rgb - texture(sampler_main, uv - vec2(px.x, 0.0)).rgb;
  vec3 gy = texture(sampler_main, uv + vec2(0.0, px.y)).rgb - texture(sampler_main, uv - vec2(0.0, px.y)).rgb;
  float e = length(gx) + length(gy);
  c = floor(c * 4.0 + 0.5) / 4.0;
  ret = c * (1.0 - clamp(e * 3.0, 0.0, 0.8));
}`,
    }),
    preset('Szkło – Piłki', { decay: 0.95, wave_a: 0, gammaadj: 1.8 }, {
      shapes: [
        { baseVals: { enabled: 1, num_inst: 5, sides: 32, additive: 1, rad: 0.04, a: 0.9, a2: 0.3, border_a: 0 },
          frame_eqs: a => { const k = a.instance; a.x = 0.5 + 0.4 * sin(a.time * (0.5 + 0.13 * k) + k); a.y = UP(0.08 + 0.8 * Math.abs(sin(a.time * (0.9 + 0.21 * k) + k * 2)));
            a.rad = 0.035 * (1 + 0.5 * Math.max(0, a.bass - 0.6)); tecza(a, k * 1.25 + 0.5, 0.55); a.r2 = a.r * 0.4; a.g2 = a.g * 0.4; a.b2 = a.b * 0.4; return a; } },
      ],
    }),
    preset('Szkło – Nieskończoność', { decay: 0.99, wave_mode: 7, wave_a: 1.0, wave_scale: 0.9, additivewave: 1, gammaadj: 1.8, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.45 + 2.5, 0.6); return a; },
      shapes: [
        { baseVals: { enabled: 1, sides: 4, textured: 1, rad: 0.36, tex_zoom: 1.25, r: 0.97, g: 0.97, b: 0.97, a: 1, r2: 0.97, g2: 0.97, b2: 0.97, a2: 1, border_a: 0 },
          frame_eqs: a => { a.ang = PI / 4 + 0.2 * sin(a.time * 0.1); a.tex_ang = 0.15 * sin(a.time * 0.07); a.tex_zoom = 1.25 + 0.1 * sin(a.time * 0.13) + 0.05 * (a.bass_att - 1); return a; } },
      ],
    }),
    preset('Szkło – Serce', { decay: 0.94, wave_a: 0, zoom: 1.03, gammaadj: 1.9 }, {
      frame: a => { a.zoom = 1.02 + 0.03 * Math.max(0, a.bass - 0.8); return a; },
      shapes: [
        { baseVals: { enabled: 1, sides: 48, additive: 1, rad: 0.12, r: 1, g: 0.2, b: 0.4, a: 0.9, r2: 0.6, g2: 0, b2: 0.3, a2: 0, border_a: 0 },
          frame_eqs: a => { a.rad = 0.12 + 0.16 * Math.max(0, a.bass - 0.7); a.g = 0.15 + 0.2 * Math.min(1, a.treb); return a; } },
      ],
    }),
    preset('Szkło – Mora', { decay: 0.96, wave_mode: 0, wave_a: 1.0, wave_scale: 0.7, additivewave: 1, zoom: 1.01, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.3 + 5, 0.6); a.q1 = a.time * 0.3; a.q2 = Math.min(1, Math.max(0, a.mid_att - 0.6)); return a; },
      comp: `shader_body {
  vec3 c = texture(sampler_main, uv).rgb * 1.8;
  float r1 = length(uv - vec2(0.5 + 0.1 * sin(q1), 0.5));
  float r2 = length(uv - vec2(0.5 - 0.1 * sin(q1), 0.5 + 0.05 * cos(q1)));
  float m = 0.5 + 0.5 * sin(r1 * 140.0) * sin(r2 * 140.0);
  ret = c + vec3(0.2, 0.6, 0.7) * m * (0.12 + 0.4 * q2);
}`,
    }),
    preset('Szkło – Muszla', { decay: 0.95, wave_mode: 0, wave_a: 0.7, wave_scale: 0.3, wave_smoothing: 0.6, additivewave: 1, zoom: 1.025, gammaadj: 1.5, wave_thick: 0 }, {
      frame: a => { a.wave_r = 1; a.wave_g = 0.6 + 0.3 * sin(a.time * 0.3); a.wave_b = 0.4 + 0.3 * cos(a.time * 0.2); a.rot = 0.04 + 0.02 * (a.bass_att - 1); a.zoom = 1.025; return a; },
    }),
    preset('Szkło – Błyskawica', { decay: 0.85, wave_a: 0, gammaadj: 1.7 }, {
      frame: a => { a.q1 = Math.floor(a.time * 12); return a; },
      waves: [
        { baseVals: { enabled: 1, samples: 48, additive: 1, thick: 1, scaling: 1, smoothing: 0, r: 0.8, g: 0.85, b: 1, a: 1 },
          point_eqs: a => { naEkran(a, a.sample, 0.5 + (los(a.sample * 48 + a.q1) - 0.5) * (0.06 + 0.5 * Math.min(1, Math.abs(a.value1) * 2))); return a; } },
      ],
      shapes: [
        { baseVals: { enabled: 1, sides: 4, additive: 1, rad: 1.0, r: 0.6, g: 0.7, b: 1, a: 0, a2: 0, border_a: 0 },
          frame_eqs: a => { a.a = Math.max(0, a.treb - 1.3) * 0.25; a.a2 = a.a; return a; } },
      ],
    }),
    preset('Szkło – Mozaika', { decay: 0.97, wave_mode: 3, wave_a: 1.3, wave_scale: 1.2, additivewave: 1, warp: 0.6, warpscale: 1.6, zoom: 1.02, echo_zoom: 1.0, wave_thick: 1 }, {
      frame: a => { barwa(a, a.time * 0.7 + 1, 0.55); a.rot = 0.02 * sin(a.time * 0.13); a.q1 = Math.min(1, Math.max(0, 1.2 - a.bass_att * 0.5)); return a; },
      comp: `shader_body {
  float n = 24.0 + 48.0 * q1;
  ret = texture(sampler_main, (floor(uv * n) + 0.5) / n).rgb * 2.0;
}`,
    }),
    preset('Szkło – Lotos', { decay: 0.95, wave_a: 0, zoom: 1.005, gammaadj: 1.8 }, {
      frame: a => { a.rot = 0.006; return a; },
      shapes: [
        { baseVals: { enabled: 1, num_inst: 8, sides: 36, additive: 1, rad: 0.09, r: 1, g: 0.4, b: 0.8, a: 0.5, r2: 0.4, g2: 0.1, b2: 0.6, a2: 0, border_a: 0 },
          frame_eqs: a => { const f = a.instance / 8 * 2 * PI + a.time * 0.2, d = 0.15 + 0.06 * Math.max(0, a.mid - 0.6); okragK(a, d, f); a.g = 0.35 + 0.2 * sin(a.time + a.instance); return a; } },
        { baseVals: { enabled: 1, num_inst: 8, sides: 24, additive: 1, rad: 0.04, r: 1, g: 0.9, b: 0.6, a: 0.6, r2: 0.5, g2: 0.3, b2: 0.2, a2: 0, border_a: 0 },
          frame_eqs: a => { const f = (a.instance + 0.5) / 8 * 2 * PI - a.time * 0.3, d = 0.07 + 0.03 * Math.max(0, a.bass - 0.6); okragK(a, d, f); return a; } },
      ],
    }),
    preset('Szkło – Atom', { decay: 0.9, wave_a: 0, gammaadj: 1.8 }, {
      frame: a => { a.q1 = a.time * 0.2; a.q2 = a.time * 2.2; return a; },
      waves: [0, 1, 2].map(i => ({ baseVals: { enabled: 1, samples: 96, additive: 1, thick: 1, scaling: 1, smoothing: 0, r: 0.4, g: 0.8, b: 1, a: 0.6 },
        point_eqs: a => { const t = a.sample * 2 * PI, th = a.q1 + i * 2.094, ex = 0.36 * cos(t), ey = 0.11 * sin(t); wFali(a, ex * cos(th) - ey * sin(th), ex * sin(th) + ey * cos(th)); return a; } })),
      shapes: [
        { baseVals: { enabled: 1, num_inst: 3, sides: 16, additive: 1, rad: 0.018, r: 1, g: 1, b: 1, a: 1, r2: 0.3, g2: 0.8, b2: 1, a2: 0, border_a: 0 },
          frame_eqs: a => { const i = a.instance, t = a.q2 * (1 + 0.2 * i) + i, th = a.q1 + i * 2.094, ex = 0.36 * cos(t), ey = 0.11 * sin(t); wKsztalcie(a, ex * cos(th) - ey * sin(th), ex * sin(th) + ey * cos(th)); return a; } },
        { baseVals: { enabled: 1, sides: 32, additive: 1, rad: 0.05, r: 1, g: 0.5, b: 0.3, a: 0.9, r2: 0.5, g2: 0.1, b2: 0.1, a2: 0, border_a: 0 },
          frame_eqs: a => { a.rad = 0.04 + 0.05 * Math.max(0, a.bass - 0.6); return a; } },
      ],
    }),
    preset('Szkło – Oscyloskop', { decay: 0.75, wave_a: 0 }, {
      waves: [
        { baseVals: { enabled: 1, samples: 512, additive: 1, thick: 1, scaling: 1, smoothing: 0.3, r: 0.3, g: 1, b: 0.5, a: 1 },
          point_eqs: a => { naEkran(a, 0.03 + 0.94 * a.sample, 0.5 + 0.4 * a.value1); return a; } },
      ],
      comp: `shader_body {
  vec3 c = texture(sampler_main, uv).rgb * 2.2;
  float s = 0.8 + 0.2 * sin(uv.y * texsize.y * 1.5);
  float v = 1.0 - 1.2 * dot(uv - 0.5, uv - 0.5);
  ret = c * s * v + vec3(0.0, 0.035, 0.02) * v;
}`,
    }),
    preset('Szkło – Śnieg', { decay: 0.93, wave_a: 0, gammaadj: 2.2 }, {
      frame: a => { a.wave_r = 0.6; a.wave_g = 0.75; a.wave_b = 1; return a; },
      shapes: [
        { baseVals: { enabled: 1, num_inst: 40, sides: 10, additive: 1, rad: 0.006, r: 1, g: 1, b: 1, a: 0.9, r2: 0.6, g2: 0.7, b2: 1, a2: 0, border_a: 0 },
          frame_eqs: a => { const k = a.instance, f = frac(a.time * (0.04 + 0.05 * los(k)) + los(k + 9)); a.y = UP(1.1 - f * 1.2); a.x = los(k + 2) + 0.03 * sin(a.time * (0.8 + los(k)) + k);
            a.rad = (0.008 + 0.014 * los(k + 4)) * (0.8 + 0.4 * a.treb_att); a.a = 1; a.a2 = 0.3; return a; } },
      ],
    }),
    preset('Szkło – Fontanna', { decay: 0.92, wave_a: 0, gammaadj: 1.8 }, {
      shapes: [
        { baseVals: { enabled: 1, num_inst: 56, sides: 12, additive: 1, rad: 0.01, a: 1, a2: 0.2, border_a: 0 },
          frame_eqs: a => { const k = a.instance, t = frac(a.time * 0.55 + los(k)), vx = (los(k + 1) - 0.5) * 0.6, vy = 1.5 + 0.5 * los(k + 2);
            a.x = 0.5 + vx * t; a.y = UP(0.04 + vy * t - 1.6 * t * t); a.rad = (0.01 + 0.012 * Math.min(1.5, a.bass_att)) * (1 - 0.6 * t); tecza(a, k * 0.4 + a.time * 0.3, 0.6); a.r2 = a.r; a.g2 = a.g; a.b2 = a.b; return a; } },
      ],
    }),
    preset('Szkło – Wstęgi', { decay: 0.95, wave_a: 0, zoom: 1.004, gammaadj: 1.9 }, {
      frame: a => { a.q1 = a.time; return a; },
      pixel: a => { a.dx = -0.003; return a; },
      waves: [0, 1, 2].map(i => ({ baseVals: { enabled: 1, samples: 128, additive: 1, thick: 1, scaling: 1, smoothing: 0.6, r: [1, 0.2, 0.7][i], g: [0.3, 0.9, 0.4][i], b: [0.6, 1, 1][i], a: 0.9 },
        point_eqs: a => { naEkran(a, a.sample, 0.5 + 0.28 * sin(a.sample * (4 + i) + a.q1 * (0.6 + 0.3 * i) + i * 2) + 0.06 * a.value1); return a; } })),
    }),
    preset('Szkło – Kometa', { decay: 0.982, wave_a: 0, gammaadj: 2.0 }, {
      shapes: [
        { baseVals: { enabled: 1, sides: 24, additive: 1, rad: 0.03, r: 1, g: 1, b: 1, a: 1, r2: 0.3, g2: 0.6, b2: 1, a2: 0, border_a: 0 },
          frame_eqs: a => { a.x = 0.5 + 0.38 * sin(a.time * 0.7) * cos(a.time * 0.23); a.y = 0.5 + 0.38 * sin(a.time * 0.53 + 1); a.rad = 0.035 + 0.04 * Math.max(0, a.bass - 0.6); return a; } },
        { baseVals: { enabled: 1, sides: 24, additive: 1, rad: 0.02, r: 1, g: 0.6, b: 0.3, a: 1, r2: 0.6, g2: 0.2, b2: 0.1, a2: 0, border_a: 0 },
          frame_eqs: a => { a.x = 0.5 + 0.3 * sin(a.time * 0.61 + 2) * cos(a.time * 0.31); a.y = 0.5 + 0.35 * sin(a.time * 0.47 + 3); a.rad = 0.03 + 0.035 * Math.max(0, a.mid - 0.6); return a; } },
      ],
      pixel: a => { a.zoom = 1.004; a.rot = 0.003; return a; },
    }),
    preset('Szkło – Rozbłyski', { decay: 0.9, wave_mode: 0, wave_a: 0.6, wave_scale: 0.5, additivewave: 1, zoom: 1.04, gammaadj: 1.8 }, {
      frame: a => { barwa(a, a.time * 0.9, 0.6); a.q1 = Math.floor(a.time * 2); return a; },
      shapes: [
        { baseVals: { enabled: 1, num_inst: 6, sides: 5, additive: 1, rad: 0.05, a: 1, a2: 0, border_a: 0 },
          frame_eqs: a => { const k = a.instance + a.q1 * 6; a.x = 0.15 + 0.7 * los(k); a.y = 0.15 + 0.7 * los(k + 1); a.ang = a.time + k; a.rad = 0.02 + 0.07 * Math.max(0, a.bass - 0.7) * los(k + 2); tecza(a, k * 0.9, 0.6); a.r2 = a.r; a.g2 = a.g; a.b2 = a.b; return a; } },
      ],
    }),
  ];
})();
