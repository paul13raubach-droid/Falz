'use strict';
/* ---------- Aussehen der Mail ---------- */
const FONTS = [['Arial, Helvetica, sans-serif', 'Sans Serif'], ['Georgia, serif', 'Georgia'], ['"Times New Roman", Times, serif', 'Times'], ['Verdana, Geneva, sans-serif', 'Verdana'], ['"Trebuchet MS", sans-serif', 'Trebuchet'], ['"Courier New", monospace', 'Feste Breite']];
const SIZES = [['2', 'Klein'], ['3', 'Normal'], ['5', 'Groß'], ['6', 'Sehr groß']];
const STYLES = [['plain', 'Schlicht'], ['brief', 'Brief'], ['karte', 'Karte'], ['farbe', 'Farbig']];
const COLORS = ['#5f6b7c', '#c62828', '#d9660a', '#8a6d00', '#2e7d32', '#00796b', '#1d5fd0', '#7a3fc4', '#c2257e'];
const EMOJI = '😀 😄 😂 🙂 😉 😍 😘 😎 🤔 😅 😢 😭 😡 😴 🤯 🥳 👍 👎 👋 🙏 👏 💪 🤝 ✌️ ❤️ 🔥 ✨ 🎉 🎂 🎁 ☀️ 🌧️ 🍕 🍻 ☕ 🚀 ✈️ 🏠 📅 📎 ✅ ❌ ⚠️ 💡'.split(' ');
const wrap = {
  plain: (html, font) => `<div style="font-family:${font};font-size:15px;line-height:1.5">${html}</div>`,
  brief: (html) => `<div style="max-width:600px;margin:0 auto;padding:32px 16px;font-family:Georgia,serif;font-size:17px;line-height:1.7;color:#222222">${html}</div>`,
  karte: (html, font) => `<div style="background-color:#eef1f6;padding:32px 12px"><div style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:8px;border-top:6px solid #ffcc33;padding:28px 32px;font-family:${font};font-size:15px;line-height:1.6;color:#14223b">${html}</div></div>`,
  farbe: (html, font, title) => `<div style="max-width:600px;margin:0 auto;font-family:${font};font-size:15px;line-height:1.6;color:#14223b"><div style="background-color:#1d4bc4;color:#ffffff;padding:30px 32px;font-size:26px;line-height:1.2;font-weight:bold;border-radius:8px 8px 0 0">${title}</div><div style="background-color:#f4f6fa;padding:26px 32px;border-radius:0 0 8px 8px">${html}</div></div>`,
};
const escapeHtml = (s) => el('i', { textContent: s }).innerHTML;
const cleanRich = (html) => DOMPurify.sanitize(html, { ALLOWED_TAGS: ['a', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'span', 'font', 'div', 'p', 'br', 'ul', 'ol', 'li', 'blockquote', 'h1', 'h2', 'h3', 'pre', 'code', 'hr'], ALLOWED_ATTR: ['class', 'href', 'style', 'color', 'face', 'size', 'data-sig'] }).replace(/url\([^)]*\)/gi, 'none');

/* ---------- Formatierleiste (auch für Signaturen) ---------- */
function toolbar(bar, editor) {
  let range = null;
  const save = () => { const s = getSelection(); if (s.rangeCount && editor.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange(); };
  const run = (cmd, value) => {
    editor.focus();
    if (range) { const s = getSelection(); s.removeAllRanges(); s.addRange(range); }
    document.execCommand('styleWithCSS', false, true);
    document.execCommand(cmd, false, value);
    save(); state();
  };
  editor.addEventListener('blur', save);
  const buttons = {};
  const state = () => { for (const [cmd, b] of Object.entries(buttons)) b.setAttribute('aria-pressed', String(document.queryCommandState(cmd))); };
  for (const ev of ['keyup', 'mouseup', 'focus']) editor.addEventListener(ev, () => { save(); state(); });
  const hold = (e) => e.preventDefault(); // Auswahl im Text behalten
  const letter = (cmd, char, label, style) => (buttons[cmd] = el('button', { type: 'button', title: t(label), 'aria-label': t(label), style, textContent: char, onmousedown: hold, onclick: () => run(cmd) }));
  const tool = (name, label, fn, cmd) => { const b = el('button', { type: 'button', title: t(label), 'aria-label': t(label), onmousedown: hold, onclick: () => fn(b) }, icon(name)); if (cmd) buttons[cmd] = b; return b; };
  const pickList = (label, list, cmd) => { const s = el('select', { 'aria-label': t(label), title: t(label), onchange: () => run(cmd, s.value) }, ...list.map(([v, n]) => el('option', { value: v, textContent: t(n) }))); return s; };
  const font = pickList('Schriftart', FONTS, 'fontName'), size = pickList('Schriftgröße', SIZES, 'fontSize');
  size.value = '3';
  const color = el('button', { type: 'button', title: t('Schriftfarbe'), 'aria-label': t('Schriftfarbe'), onmousedown: hold, onclick: () => pop(color, el('div', { className: 'colors' }, ...COLORS.map((c) => el('button', { type: 'button', style: `background:${c}`, 'aria-label': c, onmousedown: hold, onclick: () => { run('foreColor', c); closePop(); } })))) }, el('span', { className: 'a', textContent: 'A' }));
  const link = tool('link', 'Link einfügen', (b) => {
    save();
    const input = el('input', { placeholder: 'https://', spellcheck: false });
    const go = () => {
      const url = input.value.trim(); closePop();
      if (!url) return;
      const href = /^(https?|mailto):/i.test(url) ? url : /@/.test(url) && !url.includes('/') ? `mailto:${url}` : `https://${url}`;
      if (range && !range.collapsed) run('createLink', href); else run('insertHTML', `<a href="${escapeHtml(href).replace(/"/g, '&quot;')}">${escapeHtml(url)}</a>&nbsp;`);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(); } });
    pop(b, el('div', { className: 'ask' }, input, el('button', { type: 'button', className: 'primary', textContent: t('Einfügen'), onclick: go })));
    input.focus();
  });
  bar.replaceChildren(
    letter('bold', 'B', 'Fett', 'font-weight:800'), letter('italic', 'I', 'Kursiv', 'font-style:italic'), letter('underline', 'U', 'Unterstrichen', 'text-decoration:underline'), letter('strikeThrough', 'S', 'Durchgestrichen', 'text-decoration:line-through'),
    color, font, size, link,
    tool('smile', 'Emoji einfügen', (b) => pop(b, el('div', { className: 'emoji' }, ...EMOJI.map((x) => el('button', { type: 'button', textContent: x, onmousedown: hold, onclick: () => { run('insertText', x); closePop(); } }))))),
    tool('quote', 'Zitat', () => run('formatBlock', document.queryCommandValue('formatBlock') === 'blockquote' ? 'div' : 'blockquote')),
    tool('ul', 'Liste', () => run('insertUnorderedList'), 'insertUnorderedList'), tool('ol', 'Nummerierte Liste', () => run('insertOrderedList'), 'insertOrderedList'),
    tool('eraser', 'Formatierung entfernen', () => run('removeFormat')));
  editor.addEventListener('paste', (e) => {
    const files = e.clipboardData.files;
    if (files.length && editor.id === 'c-body') { e.preventDefault(); return; }
    const html = e.clipboardData.getData('text/html');
    if (!html) return;
    e.preventDefault();
    document.execCommand('insertHTML', false, cleanRich(html));
  });
}

/* ---------- Schreiben ---------- */
let draft = null;
const draftKey = () => `entwurf:${S.demo ? 'demo' : S.active}`;
const FIELDS = { to: 'c-to', cc: 'c-cc', bcc: 'c-bcc', replyTo: 'c-replyto', subject: 'c-subject' };
const addr = (p) => {
  const n = p.name.replace(/["\\]/g, '');
  return !n ? p.address : /^[\p{L}\p{N} '-]+$/u.test(n) ? `${n} <${p.address}>` : `"${n}" <${p.address}>`;
};
function remember(items) {
  for (const m of items) for (const p of S.folder?.role === 'sent' ? m.to : m.kind === 'people' ? [m.from] : []) if (p.address) S.addresses.set(p.address, addr(p));
  $('people').replaceChildren(...[...S.addresses.values()].slice(0, 300).map((value) => el('option', { value })));
}
function read() {
  for (const [k, id] of Object.entries(FIELDS)) draft[k] = $(id).value;
  Object.assign(draft, { html: $('c-body').innerHTML, style: $('c-style').value, from: $('c-from').value || null });
  return draft;
}
const dirty = (d) => d.to !== d.start.to || d.subject !== d.start.subject || d.html !== d.start.html || d.files.length > 0;
const showRow = (name) => { document.querySelector(`[data-row="${name}"]`).hidden = false; document.querySelector(`[data-show="${name}"]`).hidden = true; };

const signature = (id) => (S.settings.signatures || []).find((x) => x.id === id);
const sigHtml = (id) => { const s = signature(id); return s ? `<div data-sig="${s.id}">${cleanRich(s.html)}</div>` : ''; };
function putSignature(id) {
  const old = $('c-body').querySelector('[data-sig]'), html = sigHtml(id);
  if (old) { if (html) old.outerHTML = html; else old.remove(); return; }
  if (!html) return;
  const quote = $('c-body').querySelector('.quoted');
  const box = el('template'); box.innerHTML = `<div><br></div>${html}`;
  if (quote) quote.before(box.content); else $('c-body').append(box.content);
}

// d kann ein neuer Entwurf (body: Text), ein gemerkter oder ein geplanter (html) sein.
function compose(d = {}, title = 'Neue Mail') {
  if (draft) stash();
  const answer = title !== 'Neue Mail';
  const sig = d.html ? null : !answer || S.settings.signatureReply ? S.settings.signature : '';
  draft = { to: '', cc: '', bcc: '', replyTo: '', subject: '', files: [], references: [], from: S.active, style: answer ? 'plain' : S.settings.mailStyle, ...d, title };
  $('c-body').innerHTML = d.html ? cleanRich(d.html) : `<div>${d.body ? escapeHtml(d.body).replace(/\n/g, '</div><div>').replace(/<div><\/div>/g, '<div><br></div>') : '<br>'}</div>`;
  if (d.quote) $('c-body').append(d.quote);
  if (sig) putSignature(sig);
  delete draft.quote; delete draft.body;
  for (const [k, id] of Object.entries(FIELDS)) $(id).value = draft[k] || '';
  for (const k of ['cc', 'bcc', 'replyto']) {
    const full = !!$(`c-${k}`).value;
    document.querySelector(`[data-row="${k}"]`).hidden = !full; document.querySelector(`[data-show="${k}"]`).hidden = full;
  }
  $('c-from').replaceChildren(...S.accounts.map((a) => el('option', { value: a.id, textContent: a.name ? `${a.name} <${a.email}>` : a.email, selected: a.id === draft.from })));
  $('c-fromrow').hidden = S.demo || !S.accounts.length;
  $('c-sig').replaceChildren(el('option', { value: '', textContent: t('Ohne Signatur') }), ...(S.settings.signatures || []).map((s) => el('option', { value: s.id, textContent: s.name })), el('option', { value: '+', textContent: t('Signaturen bearbeiten …') }));
  $('c-sig').value = $('c-body').querySelector('[data-sig]')?.dataset.sig || '';
  if ($('c-sig').selectedIndex < 0) $('c-sig').value = '';
  $('c-style').replaceChildren(...STYLES.map(([v, n]) => el('option', { value: v, textContent: t(n) })));
  $('c-style').value = draft.style || 'plain';
  $('c-title').textContent = t(title);
  $('c-error').hidden = true; $('compose').hidden = false;
  look(); drawFiles();
  draft.start ||= { to: draft.to, subject: draft.subject, html: $('c-body').innerHTML };
  $('c-send').title = withKey('Senden', 'send'); $('c-plan').title = withKey('Senden planen', 'schedule');
  if (draft.to) { $('c-body').focus(); const s = getSelection(); s.collapse($('c-body').firstChild, 0); $('c-paper').scrollTop = 0; } else $('c-to').focus();
}
function look() {
  const style = $('c-style').value;
  $('c-paper').dataset.look = style;
  $('c-paper').dataset.title = $('c-subject').value || t('Betreff');
  $('c-body').style.fontFamily = style === 'brief' ? 'Georgia, serif' : S.settings.mailFont;
}
function drawFiles() {
  $('c-files').replaceChildren(...draft.files.map((f) => el('button', { type: 'button', className: 'btn', title: t('Anhang entfernen'), onclick: () => { draft.files = draft.files.filter((x) => x !== f); drawFiles(); } }, f.name, el('small', { textContent: sizeText(f.size) }), icon('close'))));
}
function stash() {
  if (!draft || $('c-send').disabled) return;
  read();
  const d = draft; draft = null; $('compose').hidden = true; closePop();
  if (!dirty(d)) return;
  // Anhänge gelten nur für diese Sitzung und werden nicht mitgespeichert.
  try { localStorage.setItem(draftKey(), JSON.stringify({ ...d, files: [] })); } catch { /* voll */ }
  toast(t(d.files.length ? 'Entwurf behalten, ohne Anhänge' : 'Entwurf behalten'), t('Öffnen'), newMail);
}
function newMail() {
  if (!$('compose').hidden) return;
  $('toast').hidden = true;
  let old = null;
  try { old = JSON.parse(localStorage.getItem(draftKey())); localStorage.removeItem(draftKey()); } catch { /* kein Entwurf */ }
  if (old && !old.html) old = { ...old, body: old.text, start: null };
  compose(old || {}, old?.title);
}

/* ---------- Antworten und Weiterleiten ---------- */
const plainText = (m) => m.text || new DOMParser().parseFromString(DOMPurify.sanitize(m.html || '', { FORBID_TAGS: ['style'] }).replace(/<(br|\/p|\/div|\/tr|\/h\d|\/li)\b[^>]*>/gi, '$&\n'), 'text/html').body.textContent.replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*/g, '\n\n').trim();
function quoted(intro, text) {
  const lines = text.split('\n').flatMap((l) => [l, el('br')]);
  return el('div', { className: 'quoted' }, el('div', {}, el('br')), ...intro.flatMap((l) => [l, el('br')]), el('blockquote', { style: 'margin:8px 0 0;border-left:2px solid #c3ccd9;padding-left:12px;color:#56647c' }, ...lines));
}
function reply(all = false) {
  const m = S.mail; if (!m) return;
  const me = S.accounts.find((a) => a.id === S.active)?.email.toLowerCase();
  const to = m.from.address.toLowerCase() === me ? m.to : m.replyTo.length ? m.replyTo : [m.from];
  const seen = new Set([me, ...to.map((p) => p.address.toLowerCase())]);
  const cc = all ? [...m.to, ...m.cc].filter((p) => { const a = p.address.toLowerCase(); return !seen.has(a) && seen.add(a); }) : [];
  compose({ to: to.map(addr).join(', '), cc: cc.map(addr).join(', '), subject: /^(re|aw):/i.test(m.subject) ? m.subject : `Re: ${m.subject}`, quote: quoted([t('Am {date} schrieb {name}:', { date: longDate(m.date || m.row.date), name: nameOf(m.from) })], plainText(m)), inReplyTo: m.messageId, references: [...m.references, m.messageId].filter(Boolean) }, 'Antwort');
}
async function forward() {
  const m = S.mail; if (!m) return;
  compose({ subject: `Fwd: ${m.subject}`, quote: quoted([t('Weitergeleitete Nachricht'), `${t('Von')}: ${addr(m.from)}`, `${t('Datum')}: ${longDate(m.date || m.row.date)}`, `${t('Betreff')}: ${m.subject}`, `${t('An')}: ${m.to.map(addr).join(', ')}`], plainText(m)) }, 'Weiterleiten');
  if (!m.attachments.length) return;
  const d = draft;
  $('c-files').replaceChildren(t('Lade Anhänge …'));
  try { const f = await call('forwardFiles', m.folder, m.uid); if (d === draft) d.files.push(...f); } catch (e) { toast(errorText(e)); }
  if (d === draft) drawFiles();
}

/* ---------- Senden ---------- */
function outgoing() {
  const d = read();
  $('c-error').hidden = true;
  if (!/[^\s@]+@[^\s@]+/.test(`${d.to} ${d.cc} ${d.bcc}`)) { fail('c-error', 'Es fehlt eine gültige Empfängeradresse.'); return null; }
  const html = cleanRich(d.html).replace(/ data-sig="[^"]*"/g, '');
  const { to, cc, bcc, replyTo, subject, inReplyTo, references, from, style, title } = d;
  return { to, cc, bcc, replyTo, subject, inReplyTo, references, from: S.demo ? null : from, files: d.files.map((f) => f.id), text: $('c-body').innerText.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim(), html: wrap[style](html, S.settings.mailFont.replace(/"/g, "'"), escapeHtml(subject)), edit: { html: d.html, style, title } };
}
async function dispatch(label, fn) {
  const d = draft, out = d && !$('c-send').disabled && outgoing();
  if (!out) return;
  const old = $('c-send').textContent;
  $('c-send').disabled = $('c-plan').disabled = true; $('c-send').textContent = label;
  try { await fn(out); if (draft === d) { draft = null; $('compose').hidden = true; } } catch (e) { fail('c-error', e); } finally { $('c-send').disabled = $('c-plan').disabled = false; $('c-send').textContent = old; }
}
const sendNow = () => dispatch(t('Sende …'), async ({ edit, ...out }) => {
  const r = await call('send', out);
  toast(t(r.copied ? 'Mail gesendet' : 'Mail gesendet, aber die Kopie unter „Gesendet“ fehlt'));
  if (S.folder?.role === 'sent') reload({ quiet: true });
});
const planAt = (at) => dispatch(t('Plane …'), async (out) => {
  await call('schedule', out, at);
  closePop();
  toast(t('Wird gesendet: {date}', { date: longDate(at) }), t('Geplante ansehen'), () => openFolder(PLANNED));
  drawJobs();
});
function plan() {
  if (!draft || !outgoing()) return;
  const at = (days, h) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d; };
  const monday = at((8 - new Date().getDay()) % 7 || 7, 8);
  const quick = [['Heute Abend', at(0, 18)], ['Morgen früh', at(1, 8)], ['Montag früh', monday]].filter(([, d]) => d > Date.now() + 6e4);
  const pad = (n) => String(n).padStart(2, '0'), iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const next = new Date(Date.now() + 36e5);
  const date = el('input', { type: 'date', value: iso(next), min: iso(new Date()), 'aria-label': t('Datum') }), time = el('input', { type: 'time', value: `${pad(next.getHours())}:${pad(next.getMinutes())}`, 'aria-label': t('Uhrzeit') });
  const error = el('p', { className: 'error', hidden: true });
  const go = () => {
    const [y, m, d] = date.value.split('-').map(Number), [h, min] = time.value.split(':').map(Number), when = new Date(y, m - 1, d, h, min).getTime();
    if (!(when > Date.now() + 2e4)) { error.textContent = t('Wähle einen Zeitpunkt in der Zukunft.'); error.hidden = false; return; }
    planAt(when);
  };
  pop($('c-plan'), el('div', { className: 'plan' }, ...quick.map(([n, d]) => el('button', { type: 'button', className: 'line', onclick: () => planAt(d.getTime()) }, t(n), el('small', { textContent: `${d.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })}, ${clock(d)}` }))),
    el('div', { className: 'when' }, date, time), error, el('button', { type: 'button', className: 'primary', textContent: t('Planen'), onclick: go }), el('p', { className: 'hint', textContent: t('Falz muss dann laufen. Es genügt, wenn es in der Systemleiste liegt.') })));
}

// Klick auf freie Fläche: an das Ende des eigenen Textes, nicht hinter Signatur oder Zitat.
$('c-paper').addEventListener('mousedown', (e) => {
  if (e.target !== $('c-body') && e.target !== $('c-paper')) return;
  const stop = $('c-body').querySelector('[data-sig], .quoted'), y = e.clientY;
  if ([...$('c-body').children].some((n) => { const r = n.getBoundingClientRect(); return y >= r.top && y <= r.bottom; })) return;
  e.preventDefault();
  $('c-body').focus();
  let last = stop ? stop.previousElementSibling : $('c-body').lastElementChild;
  while (stop && last?.previousElementSibling && !last.textContent.trim()) last = last.previousElementSibling;
  if (!last) return;
  const s = getSelection(); s.selectAllChildren(last); if (last.textContent) s.collapseToEnd(); else s.collapse(last, 0);
});
toolbar($('c-tools'), $('c-body'));
Object.assign(DO, { new: () => newMail(), reply: () => reply(), replyAll: () => reply(true), forward: () => forward(), send: sendNow, schedule: plan, attach: () => $('c-attach').click() });
$('compose').addEventListener('submit', (e) => { e.preventDefault(); sendNow(); });
$('compose').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); });
document.querySelectorAll('[data-show]').forEach((b) => { b.onclick = () => { showRow(b.dataset.show); $(`c-${b.dataset.show}`).focus(); }; });
$('c-plan').onclick = plan;
$('c-style').onchange = look;
$('c-subject').addEventListener('input', look);
$('c-sig').onchange = () => { if ($('c-sig').value === '+') { $('c-sig').value = $('c-body').querySelector('[data-sig]')?.dataset.sig || ''; openSettings('signatures'); } else putSignature($('c-sig').value); };
$('c-attach').append(icon('clip'));
$('c-attach').onclick = () => guard((async () => { const d = draft, f = await call('pickFiles'); if (d === draft) { d.files.push(...f); drawFiles(); } })());
$('c-close').append(icon('close')); $('c-close').onclick = stash;
$('c-big').append(icon('big')); $('c-big').onclick = () => $('compose').classList.toggle('big');
$('c-discard').append(icon('trash'));
$('c-discard').onclick = () => { if (!$('c-send').disabled) { draft = null; $('compose').hidden = true; } };
$('b-new').onclick = newMail;
let dragging = 0;
$('compose').addEventListener('dragenter', (e) => { if (e.dataTransfer.types.includes('Files')) { dragging++; $('c-drop').hidden = false; } });
$('compose').addEventListener('dragleave', () => { if (dragging && !--dragging) $('c-drop').hidden = true; });
$('compose').addEventListener('drop', (e) => {
  dragging = 0; $('c-drop').hidden = true;
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  const d = draft;
  guard(window.falz.drop(e.dataTransfer.files).then((f) => { if (d === draft) { d.files.push(...f); drawFiles(); } }));
});
window.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
window.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) e.preventDefault(); });
window.addEventListener('beforeunload', () => { if (draft && dirty(read())) { try { localStorage.setItem(draftKey(), JSON.stringify({ ...draft, files: [] })); } catch { /* voll */ } } });
