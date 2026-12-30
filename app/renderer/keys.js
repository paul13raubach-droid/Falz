'use strict';
// Tastenkürzel. where: main (Mailansicht), compose (Schreibfenster), any (überall).
const ACTIONS = [
  ['new', 'Neue Mail', 'N', 'main'], ['search', 'Suchen', '/', 'main'], ['next', 'Nächste Mail', 'J', 'main'], ['prev', 'Vorige Mail', 'K', 'main'],
  ['reply', 'Antworten', 'R', 'main'], ['replyAll', 'Allen antworten', 'A', 'main'], ['forward', 'Weiterleiten', 'F', 'main'],
  ['archive', 'Archivieren', 'E', 'main'], ['trash', 'Löschen', 'Delete', 'main'], ['star', 'Markieren', 'S', 'main'], ['unread', 'Als ungelesen markieren', 'U', 'main'],
  ['goInbox', 'Zum Posteingang', 'Ctrl+1', 'main'], ['goSent', 'Zu Gesendet', 'Ctrl+2', 'main'], ['goPlanned', 'Zu Geplant', 'Ctrl+3', 'main'], ['refresh', 'Aktualisieren', 'F5', 'main'],
  ['send', 'Senden', 'Ctrl+Enter', 'compose'], ['schedule', 'Senden planen', 'Ctrl+Shift+Enter', 'compose'], ['attach', 'Datei anhängen', 'Ctrl+Shift+A', 'compose'],
  ['mute', 'Stumm schalten', 'Ctrl+M', 'any'], ['lock', 'Sperren', 'Ctrl+L', 'any'], ['settings', 'Einstellungen', 'Ctrl+,', 'any'],
];
const DO = {}; // Aktionen; app.js und compose.js tragen sie ein
const RESERVED = new Set(['Escape', 'Enter', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Backspace', 'Ctrl+C', 'Ctrl+V', 'Ctrl+X', 'Ctrl+A', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+B', 'Ctrl+I', 'Ctrl+U', 'Ctrl+Q', 'Ctrl+H']);

const comboFor = (id) => S.settings.shortcuts?.[id] ?? ACTIONS.find((a) => a[0] === id)[2];
function comboOf(e) {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead'].includes(e.key)) return null;
  const letter = /^\p{L}$/u.test(e.key), named = e.key.length > 1;
  const altGr = e.getModifierState?.('AltGraph');
  return [(e.ctrlKey || e.metaKey) && !altGr && 'Ctrl', e.altKey && !altGr && 'Alt', e.shiftKey && (letter || named) && 'Shift', letter ? e.key.toUpperCase() : e.key].filter(Boolean).join('+');
}
const KEYNAMES = { Ctrl: 'Strg', Delete: 'Entf', Shift: 'Umschalt', ' ': 'Leertaste' };
const comboLabel = (c) => (c ? c.split(/\+(?=.)/).map((k) => (S.mac && k === 'Ctrl' ? 'Cmd' : KEYNAMES[k] ? t(KEYNAMES[k]) : k)).join('+') : t('Nicht belegt'));
const withKey = (label, id) => { const c = comboFor(id); return c ? `${t(label)} (${comboLabel(c)})` : t(label); };

function keys(e) {
  if ($('app').hidden || $('ask').open) return;
  if (e.key === 'Escape' && popAnchor) { e.preventDefault(); return closePop(); }
  if (!$('settings').hidden) { if (e.key === 'Escape') closeSettings(); return; }
  const composing = !$('compose').hidden, inside = composing && $('compose').contains(e.target);
  const typing = e.target.matches?.('input, textarea, select, [contenteditable="true"]');
  if (e.key === 'Escape') {
    if (inside || (composing && !typing)) return stash();
    if (e.target === $('q')) { if (S.query) { $('q').value = ''; S.query = ''; reload(); } return e.target.blur(); }
    return DO.escape();
  }
  const combo = comboOf(e);
  if (!combo) return;
  const plain = !/^(Ctrl|Alt)\+/.test(combo) && !/^F\d+$/.test(combo);
  if (typing && plain) return;
  if (!typing && (combo === 'ArrowDown' || combo === 'ArrowUp')) { e.preventDefault(); return DO[combo === 'ArrowDown' ? 'next' : 'prev'](); }
  const hit = ACTIONS.find(([id, , , where]) => comboFor(id) === combo && (where === 'any' || (where === 'compose' ? composing : !inside)));
  if (hit) { e.preventDefault(); DO[hit[0]](); }
}
document.addEventListener('keydown', keys);
