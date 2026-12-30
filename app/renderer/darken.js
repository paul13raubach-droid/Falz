'use strict';
// Passt helle Mails an ein dunkles Design an: Helle Flächen werden dunkel, Schrift wird so weit aufgehellt,
// bis sie gut lesbar ist. Farbton bleibt erhalten, ohnehin dunkle Flächen und Bilder bleiben, wie sie sind.
function parseColor(c) {
  const m = c.match(/[\d.]+/g)?.map(Number);
  return m && m.length >= 3 && c.startsWith('rgb') ? { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 } : null;
}
function toHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function fromHsl(h, s, l) {
  const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return { r: f(0), g: f(8), b: f(4), a: 1 };
}
const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const css = ({ r, g, b, a = 1 }) => `rgba(${r},${g},${b},${a})`;

function darkenMail(doc, paper) {
  const view = doc.defaultView, [ph, ps, pl] = toHsl(paper);
  const nodes = [doc.documentElement, doc.body, ...doc.body.querySelectorAll('*')].filter((n) => n.style);
  // Erst alles lesen, dann schreiben, damit sich die Werte nicht gegenseitig beeinflussen.
  const seen = nodes.map((n) => { const c = view.getComputedStyle(n); return { n, bg: parseColor(c.backgroundColor), pic: c.backgroundImage !== 'none', ink: parseColor(c.color), line: ['Top', 'Right', 'Bottom', 'Left'].map((k) => [k.toLowerCase(), parseFloat(c[`border${k}Width`]) ? parseColor(c[`border${k}Color`]) : null]) }; });
  const ground = new Map();
  for (const x of seen) {
    let base = ground.get(x.n.parentElement) || paper;
    if (x.bg && x.bg.a > 0.05) {
      const [h, s, l] = toHsl(x.bg);
      if (l > 0.55) {
        const gray = s < 0.12 || l > 0.985;
        base = gray ? fromHsl(ph, ps, Math.min(0.4, pl + (1 - l) * 0.45)) : fromHsl(h, s * 0.45, Math.min(0.36, pl + 0.06 + (1 - l) * 0.35));
        x.n.style.setProperty('background-color', css({ ...base, a: x.bg.a }), 'important');
      } else base = { ...x.bg, a: 1 };
    }
    ground.set(x.n, base);
    if (x.ink && !x.pic && contrast(x.ink, base) < 4.8) {
      const [h, s, l] = toHsl(x.ink), up = lum(base) < 0.2;
      let c = x.ink, v = up ? Math.max(l, 1 - l * 0.85) : l;
      for (let i = 0; i < 24; i++) { c = fromHsl(h, Math.min(s, 0.85), v); if (contrast(c, base) >= 4.8) break; v = up ? Math.min(1, v + 0.04) : Math.max(0, v - 0.04); }
      x.n.style.setProperty('color', css(c), 'important');
    } else if (x.ink) x.n.style.setProperty('color', css(x.ink), 'important');
    for (const [side, c] of x.line) if (c && c.a > 0 && toHsl(c)[2] > 0.6) x.n.style.setProperty(`border-${side}-color`, css(fromHsl(ph, ps, Math.min(0.45, pl + 0.16))), 'important');
  }
}
