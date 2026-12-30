'use strict';
/* ---------- Einstellungen ---------- */
const TABS = [['general', 'Allgemein', 'gear'], ['accounts', 'Konten', 'user'], ['look', 'Darstellung', 'look'], ['writing', 'Schreiben', 'pen'], ['signatures', 'Signaturen', 'quote'], ['sorting', 'Sortieren', 'sort'], ['alerts', 'Mitteilungen', 'bell'], ['shortcuts', 'Tastenkürzel', 'keys'], ['security', 'Sicherheit', 'lock']];
let tab = 'general';

async function setting(key, value) {
  const old = S.settings[key];
  S.settings[key] = value;
  try { await call('set', key, value); return true; } catch (e) { S.settings[key] = old; toast(errorText(e)); return false; }
}
const group = (title, ...rows) => el('section', { className: 'group' }, title && el('h3', { textContent: t(title) }), el('div', { className: 'box' }, ...rows));
// Für Texte, die auch Eingaben von dir sein können (Adressen, Namen).
const tx = (s) => (EN[s] !== undefined ? t(s) : s);
const line = (label, hint, ...control) => el('div', { className: 'set' }, el('div', { className: 'what' }, el('span', { textContent: tx(label) }), hint && el('small', { textContent: t(hint) })), ...control);
const lever = (on, label, change) => { const b = el('button', { type: 'button', className: 'switch', role: 'switch', 'aria-checked': String(on), 'aria-label': t(label), onclick: async () => { const next = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(next)); if (await change(next) === false) b.setAttribute('aria-checked', String(!next)); } }); return b; };
const toggle = (key, label, hint, after) => line(label, hint, lever(S.settings[key], label, async (v) => { const ok = await setting(key, v); if (ok) after?.(v); return ok; }));
const choice = (value, label, options, change) => el('select', { 'aria-label': t(label), onchange: (e) => change(e.target.value) }, ...options.map(([v, n]) => el('option', { value: v, textContent: tx(n), selected: v === value })));
const button = (label, fn, cls = 'btn') => el('button', { type: 'button', className: cls, textContent: t(label), onclick: fn });

const PAGES = {
  general() {
    const s = S.settings, std = el('span', { className: 'soft' });
    const makeDefault = lever(false, 'Falz als Standard-Mailprogramm', async (on) => {
      if (!on) { toast(t('Wähle dafür in den Systemeinstellungen ein anderes Programm.')); return false; }
      const ok = await call('makeDefault').catch(() => false);
      if (!ok) toast(t('Das System hat die Änderung nicht übernommen.'));
      return ok;
    });
    call('isDefault').then((on) => makeDefault.setAttribute('aria-checked', String(on)), () => {});
    return [group(null,
      line('Falz als Standard-Mailprogramm', 'Mailadressen auf Webseiten öffnen dann Falz.', std, makeDefault),
      toggle('autostart', 'Beim Systemstart öffnen', 'Startet unauffällig im Hintergrund.'),
      toggle('tray', 'Symbol in der Systemleiste'),
      toggle('background', 'Nach dem Schließen weiterlaufen', 'Nötig für Mitteilungen und geplante Mails. Braucht das Symbol in der Systemleiste.'),
      toggle('clock24', '24-Stunden-Uhr'),
      line('Sprache', null, choice(s.language, 'Sprache', [['auto', 'Automatisch'], ['de', 'Deutsch'], ['en', 'English']], async (v) => { if (await setting('language', v)) { try { sessionStorage.setItem('zurueck', 'general'); } catch { /* egal */ } call('reload'); } }))),
    group('Lokale Daten',
      line('Zwischenspeicher', 'Deine Mails beim Anbieter bleiben unberührt.', button('Leeren', () => guard(call('clearCache').then(() => toast(t('Zwischenspeicher geleert')))))),
      line('Konten und Einstellungen', 'Entfernt alles, was Falz auf diesem Rechner gespeichert hat.', button('Zurücksetzen …', resetAll)))];
  },
  accounts() {
    return [group(null, ...S.accounts.map((a) => line(a.email, a.id === S.active ? 'Aktiv' : null,
      el('input', { value: a.name, placeholder: t('Dein Name'), 'aria-label': t('Name, den Empfänger sehen'), onchange: (e) => { a.name = e.target.value.trim(); guard(call('setName', a.id, a.name)); } }),
      button('Abmelden', async () => {
        if (!await confirmBox(t('{email} abmelden?', { email: a.email }), t('Deine Mails bleiben beim Anbieter. Geplante Mails dieses Kontos werden gelöscht.'), t('Abmelden'))) return;
        const wasActive = a.id === S.active;
        await guard(call('logout', a.id));
        if (wasActive) { closeSettings(); start(); } else { S.accounts = S.accounts.filter((x) => x !== a); drawSettings(); drawSide(); }
      }))), line(S.accounts.length ? 'Weiteres Konto' : 'Noch kein Konto', null, button('Konto hinzufügen', () => { closeSettings(); showLogin(); })))];
  },
  look() {
    const s = S.settings;
    const grid = el('div', { className: 't-grid' }, ...THEMES.map(([key, label]) => el('button', { type: 'button', 'data-key': key, 'aria-pressed': String(key === theme()), title: key === 'auto' ? t('Hell oder dunkel, je nach System') : null, onclick: () => { applyTheme(key); grid.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === key))); if (S.mail) drawReader(); } }, key === 'auto' ? el('span', { className: 'both' }, mini('post'), mini('nacht')) : mini(key), t(label))));
    const layouts = el('div', { className: 'layouts' }, ...[['single', 'Nur Liste'], ['two', 'Nebeneinander'], ['below', 'Untereinander']].map(([key, label]) => el('button', { type: 'button', 'data-layout-key': key, 'aria-pressed': String(key === s.layout), onclick: async () => { if (await setting('layout', key)) { applyLayout(); drawSettings(); } } }, el('span', { className: `pane ${key}` }, el('i'), el('i'), el('i')), t(label))));
    const now = el('output', { textContent: `${Math.round(s.zoom * 100)} %` });
    const slider = el('input', { type: 'range', min: '0.8', max: '1.6', step: '0.05', value: String(s.zoom), 'aria-label': t('Schriftgröße'), oninput: () => { now.textContent = `${Math.round(slider.value * 100)} %`; }, onchange: () => { window.falz.zoom(Number(slider.value)); setting('zoom', Number(slider.value)); } });
    return [group('Design', grid), group(null,
      line('Fensteraufteilung', null, layouts),
      toggle('images', 'Bilder in Mails sofort laden', 'Absender können dadurch sehen, dass du eine Mail geöffnet hast. Im Spam-Ordner bleiben Bilder aus.', () => S.mail && drawReader()),
      toggle('darkMails', 'Helle Mails an dunkle Designs anpassen', 'Einzelne Mails kannst du trotzdem im Original ansehen.', () => S.mail && drawReader()),
      el('div', { className: 'set tall' }, el('div', { className: 'what' }, el('span', { textContent: t('Schriftgröße') }), el('small', { textContent: t('Gilt für die ganze App. Mails, die du verschickst, bleiben gleich.') })), el('div', { className: 'slide' }, el('span', { textContent: 'A' }), slider, el('span', { className: 'large', textContent: 'A' }), now, button('Normal', () => { slider.value = '1'; now.textContent = '100 %'; window.falz.zoom(1); setting('zoom', 1); }))))];
  },
  writing() {
    const s = S.settings;
    return [group('Neue Mails',
      line('Schriftart', null, choice(s.mailFont, 'Schriftart', FONTS, (v) => setting('mailFont', v))),
      line('Aussehen', 'Du kannst es bei jeder Mail ändern. Antworten sind immer schlicht.', choice(s.mailStyle, 'Aussehen', STYLES, (v) => setting('mailStyle', v))))];
  },
  signatures() {
    const list = S.settings.signatures, save = (next) => setting('signatures', next);
    const cards = list.map((sig) => {
      const bar = el('div', { className: 'tools' }), body = el('div', { className: 'sig-body', contentEditable: 'true', role: 'textbox', 'aria-label': t('Signatur') });
      body.innerHTML = cleanRich(sig.html);
      toolbar(bar, body);
      const update = () => { sig.html = cleanRich(body.innerHTML); save(list); };
      body.addEventListener('blur', update);
      body.addEventListener('input', () => { clearTimeout(body.wait); body.wait = setTimeout(update, 500); });
      return el('div', { className: 'sig' }, el('div', { className: 'sig-head' }, el('input', { value: sig.name, 'aria-label': t('Name der Signatur'), onchange: (e) => { sig.name = e.target.value.trim() || t('Signatur'); save(list); } }),
        el('button', { type: 'button', className: 'ic', title: t('Signatur löschen'), 'aria-label': t('Signatur löschen'), onclick: async () => { clearTimeout(body.wait); if (S.settings.signature === sig.id) await setting('signature', ''); await save(list.filter((x) => x !== sig)); drawSettings(); } }, icon('trash'))), bar, body);
    });
    return [group(null, line('Standardsignatur', 'Steht automatisch unter jeder neuen Mail.', choice(S.settings.signature, 'Standardsignatur', [['', 'Keine'], ...list.map((x) => [x.id, x.name])], (v) => setting('signature', v))), toggle('signatureReply', 'Auch in Antworten einfügen')),
      ...cards, button('Neue Signatur', async () => {
        const me = S.accounts.find((a) => a.id === S.active), id = crypto.randomUUID();
        const next = [...list, { id, name: `${t('Signatur')} ${list.length + 1}`, html: `<div>${escapeHtml(t('Viele Grüße'))}</div><div>${escapeHtml(me?.name || t('Dein Name'))}</div>` }];
        if (await save(next) && !S.settings.signature) await setting('signature', id);
        drawSettings();
      }, 'primary')];
  },
  sorting() {
    const MODES = [['off', 'Nicht trennen'], ['bundle', 'Im Posteingang bündeln'], ['folder', 'In eigenen Ordner verschieben']];
    const kind = (k, label, hint) => line(label, hint, choice(S.settings.sort[k].mode, label, MODES, async (mode) => { await setting('sort', { ...S.settings.sort, [k]: { mode, since: Date.now() } }); S.stale = true; }));
    const rules = Object.entries(S.rules);
    return [group('Automatisch sortieren',
      kind('news', 'Newsletter', 'Rundmails mit Abmeldelink.'),
      kind('auto', 'Automatische Mails', 'Abwesenheitsnotizen, Systemmeldungen und alles von No-Reply-Adressen.'),
      kind('shop', 'Einkäufe', 'Bestellungen, Rechnungen, Paketmeldungen.')),
    el('p', { className: 'note', textContent: t('Eigene Ordner legt Falz in deinem Postfach an, du siehst sie also auch am Handy. Verschoben werden nur Mails, die ab jetzt ankommen, und nur solange Falz läuft.') }),
    group('Eigene Regeln', ...(rules.length ? rules.map(([address, k]) => line(address, null, el('span', { className: 'soft', textContent: t(KIND[k]) }), button('Entfernen', async () => { await guard(call('dropRule', address)); delete S.rules[address]; S.stale = true; drawSettings(); }))) : [el('p', { className: 'set soft', textContent: t('Noch keine. Beim Lesen einer Mail kannst du den Absender unter „Einsortiert unter“ umsortieren.') })]))];
  },
  alerts() {
    const s = S.settings;
    const tones = Object.entries(TONES).concat(s.soundName ? [['eigener', s.soundName]] : []);
    const looks = [['unread', 'Hervorheben bei ungelesenen Mails'], ['new', 'Rot bei neuen, blau bei ungelesenen Mails'], ['none', 'Nie hervorheben']];
    return [group(null,
      line('Stumm', 'Keine Töne und keine Mitteilungen. Mails kommen trotzdem an.', lever(s.muted, 'Stumm', (v) => setMuted(v))),
      line('Mitteilen bei', null, choice(s.notifyFor, 'Mitteilen bei', [['people', 'Nur Persönliches'], ['all', 'Allen neuen Mails']], (v) => setting('notifyFor', v))),
      line('Ton', null, choice(s.sound, 'Ton', tones, async (v) => { if (await setting('sound', v)) ding(); }), button('Anhören', () => ding())),
      line('Eigener Ton', 'MP3, WAV, OGG oder FLAC, höchstens zehn Sekunden.', button('Datei auswählen', () => guard(call('pickSound').then((name) => { if (name) { s.sound = 'eigener'; s.soundName = name; drawSettings(); ding(); } }))))),
    group('Symbol in der Systemleiste', line('Farbe', null, choice(s.trayStyle, 'Farbe', looks, (v) => setting('trayStyle', v))))];
  },
  shortcuts() {
    const names = { main: 'Mails lesen', compose: 'Mails schreiben', any: 'Überall' };
    return [...['main', 'compose', 'any'].map((where) => group(names[where], ...ACTIONS.filter((a) => a[3] === where).map(([id, label]) => line(label, null, recorder(id))))),
      el('p', { className: 'note', textContent: t('Klicke auf ein Kürzel und drücke die neue Kombination. Die Rücktaste entfernt es, Esc bricht ab.') }),
      button('Standard wiederherstellen', async () => { await setting('shortcuts', {}); drawSettings(); refreshHints(); })];
  },
  security() {
    const has = S.hasLock, s = S.settings, old = el('input', { type: 'password', autocomplete: 'off' }), a = el('input', { type: 'password', autocomplete: 'new-password' }), b = el('input', { type: 'password', autocomplete: 'new-password' }), error = el('p', { className: 'error', hidden: true });
    const show = (m) => { error.textContent = errorText(m); error.hidden = false; };
    const save = async (e) => {
      e.preventDefault();
      if (a.value !== b.value) return show('Die beiden Eingaben sind verschieden.');
      try { await call('setLock', a.value, old.value); S.hasLock = true; toast(t(has ? 'Code geändert' : 'App-Sperre eingeschaltet')); drawSettings(); refreshHints(); } catch (x) { show(x); }
    };
    const off = async () => { try { await call('setLock', null, old.value); S.hasLock = false; toast(t('App-Sperre ausgeschaltet')); drawSettings(); refreshHints(); } catch (x) { show(x); } };
    const field = (label, input) => el('label', {}, t(label), input);
    return [group('App-Sperre', el('form', { className: 'code', onsubmit: save },
      el('p', { textContent: t(has ? 'Falz fragt beim Start nach deinem Code.' : 'Lege einen Code oder ein Passwort fest. Falz fragt beim Start danach.') }),
      has && field('Bisheriger Code', old), field(has ? 'Neuer Code' : 'Code oder Passwort', a), field('Noch einmal', b), error,
      el('footer', {}, el('button', { className: 'primary', textContent: t(has ? 'Code ändern' : 'Sperre einschalten') }), has && button('Sperre ausschalten', off)))),
    has && group(null, line('Automatisch sperren', 'Zählt, wie lange du den Rechner nicht benutzt.', choice(String(s.lockAfter), 'Automatisch sperren', [['0', 'Nie'], ['1', 'Nach 1 Minute'], ['5', 'Nach 5 Minuten'], ['15', 'Nach 15 Minuten'], ['60', 'Nach 1 Stunde']], (v) => setting('lockAfter', Number(v)))), line('Jetzt sperren', null, button('Sperren', () => DO.lock()))),
    el('p', { className: 'note', textContent: t('Die Sperre schützt vor Blicken anderer an deinem Rechner. Sie ersetzt keine Festplattenverschlüsselung. Vergisst du den Code, hilft nur Zurücksetzen und neu anmelden.') })].filter(Boolean);
  },
};

function recorder(id) {
  const b = el('button', { type: 'button', className: 'key', 'data-action': id, textContent: comboLabel(comboFor(id)) });
  const stop = () => { b.classList.remove('rec'); b.textContent = comboLabel(comboFor(id)); b.onkeydown = null; };
  b.onclick = () => {
    if (b.classList.contains('rec')) return;
    b.classList.add('rec'); b.textContent = t('Taste drücken …');
    b.onkeydown = async (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') return stop();
      const combo = e.key === 'Backspace' ? '' : comboOf(e);
      if (combo === null) return;
      if (RESERVED.has(combo)) return toast(t('Diese Taste ist fest vergeben.'));
      const where = ACTIONS.find((a) => a[0] === id)[3];
      if (where !== 'main' && combo && !/^(Ctrl|Alt)\+|^F\d+$/.test(combo)) return toast(t('Hier braucht es Strg, Alt oder eine F-Taste, sonst löst es beim Tippen aus.'));
      const other = combo && ACTIONS.find((a) => a[0] !== id && comboFor(a[0]) === combo && (a[3] === where || a[3] === 'any' || where === 'any'));
      if (other) return toast(t('Schon belegt: {name}', { name: t(other[1]) }));
      await setting('shortcuts', { ...S.settings.shortcuts, [id]: combo });
      stop(); refreshHints();
    };
  };
  b.addEventListener('blur', stop);
  return b;
}
const mini = (key) => el('span', { className: 'mini', 'data-theme': key }, el('span', { className: 'm-side' }, el('i')), el('span', { className: 'm-list' }, el('i'), el('i'), el('i')), el('span', { className: 'm-read' }, el('i'), el('i'), el('i')));

function drawSettings() {
  $('s-rows').replaceChildren(el('h2', { textContent: t('Einstellungen') }), ...TABS.map(([id, label, ic]) => el('button', { type: 'button', className: 'f', 'data-tab': id, 'aria-current': id === tab ? 'true' : null, onclick: () => { tab = id; drawSettings(); $('s-body').scrollTop = 0; } }, icon(ic), el('span', { textContent: t(label) }))));
  const keep = $('s-body').scrollTop;
  $('s-body').replaceChildren(el('div', { className: 'page' }, el('h1', { textContent: t(TABS.find((x) => x[0] === tab)[1]) }), ...PAGES[tab]()));
  $('s-body').scrollTop = keep;
  glideAll();
}
function openSettings(name) {
  if (name) tab = name;
  closePop(); $('settings').hidden = false; drawSettings();
  $('s-nav').querySelector('[aria-current]').focus();
}
function closeSettings() {
  document.activeElement?.blur();
  $('settings').hidden = true;
  if (S.stale && S.folder) { S.stale = false; reload(); }
  drawHints();
}
async function resetAll() {
  if (!await confirmBox(t('Alles zurücksetzen?'), t('Konten, Signaturen, Regeln, Entwürfe und geplante Mails werden von diesem Rechner gelöscht. Deine Mails beim Anbieter bleiben.'), t('Zurücksetzen'))) return;
  await guard(call('reset'));
  draft = null;
  try { localStorage.clear(); } catch { /* egal */ }
  call('reload');
}
$('s-close').append(icon('close')); $('s-close').onclick = closeSettings;
