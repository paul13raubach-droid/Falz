const { app, BrowserWindow, Menu, Notification, Tray, dialog, ipcMain, nativeImage, powerMonitor, session, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const store = require('./store');
const settings = require('./settings');
const lock = require('./lock');
const outbox = require('./outbox');
const system = require('./system');
const google = require('./google');
const { decide } = require('./sort');
const { discover } = require('./providers');
const { MailEngine } = require('./mail');
const { DemoEngine } = require('./demo');
const EN = require('../renderer/en');

const KINDS = ['people', 'news', 'auto', 'shop'];
const FOLDERS = { news: 'Newsletter', auto: 'Automatische Mails', shop: 'Einkäufe' };
const CONSOLE = 'https://console.cloud.google.com';
const HELP = { project: `${CONSOLE}/projectcreate`, overview: `${CONSOLE}/auth/overview`, audience: `${CONSOLE}/auth/audience`, clients: `${CONSOLE}/auth/clients`, appPassword: 'https://myaccount.google.com/apppasswords' };
const MAC = process.platform === 'darwin';
const DEMO = process.argv.includes('--demo');
const SOUND_MAX = 5e6;

let win = null, tray = null, engine = null, demo = false, locked = false, quitting = false;
let unread = 0, fresh = false, lastUid = null, mailto = null, told = false;
const picked = new Map(); // Anhänge, die ausgewählt oder hineingezogen wurden

const asset = (name) => path.join(__dirname, '../build', name);
const emit = (name, data) => win && !win.isDestroyed() && win.webContents.send('event', name, data);
const isGmail = (a) => a.imap?.host === google.SERVERS.imap.host;
const publicAccount = (a) => ({ id: a.id, email: a.email, name: a.name, gmail: isGmail(a) });
const need = () => { if (!engine) throw new Error('Du bist nicht angemeldet.'); return engine; };
const english = () => { const l = settings.get('language'); return l === 'en' || (l === 'auto' && !app.getLocale().startsWith('de')); };
const t = (s) => (english() && EN[s]) || s;

function openExternal(url) {
  let u;
  try { u = new URL(url); } catch { return; }
  if (u.protocol === 'mailto:') { mailto = system.parseMailto(url); emit('mailto'); } else if (['https:', 'http:'].includes(u.protocol)) shell.openExternal(u.href);
}

const OFFLINE = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EDNS', 'ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'ENETUNREACH', 'EHOSTUNREACH', 'ESOCKET', 'ECONNECTION', 'NoConnection', 'CONNECT_TIMEOUT', 'GREETING_TIMEOUT', 'ETIMEOUT']);
function friendly(e) {
  if (e.authenticationFailed || e.code === 'EAUTH') return 'Die Anmeldung wurde abgelehnt. Prüfe Adresse und Passwort.';
  if (/certificate|self.signed|CERT_|ERR_TLS/i.test(`${e.code} ${e.message}`)) return 'Der Mailserver hat kein gültiges Sicherheitszertifikat. Prüfe den Servernamen.';
  if (e.code === 'EENVELOPE') return 'Der Server lehnt eine Empfängeradresse ab. Prüfe sie auf Tippfehler.';
  if (OFFLINE.has(e.code) || e.message === 'fetch failed') return 'Der Mailserver ist nicht erreichbar. Prüfe deine Internetverbindung.';
  return e.message || 'Etwas ist schiefgegangen.';
}

/* ---------- Konten ---------- */
// Für neue Anmeldungen: Ein eingebauter Zugang geht vor, außer du hast selbst einen gewählt, der für alle Konten gilt.
function bundledClient() {
  try { return google.parseClient(fs.readFileSync(path.join(__dirname, '../google-client.json'), 'utf8')); } catch { return null; }
}
function googleClient() {
  const saved = store.getSecret('google-client');
  return saved && !google.isPersonal(saved) ? saved : bundledClient() || saved;
}
// Ältere Anmeldungen merkten sich ihren Zugang nicht. Sie gehören zu dem, der damals gespeichert war.
const clientOf = (secret) => secret.client || store.getSecret('google-client') || bundledClient();

function build(account, secret) {
  let getAuth;
  if (secret.refreshToken) {
    const token = google.tokenSource(clientOf(secret), secret.refreshToken);
    getAuth = async () => ({ user: account.email, accessToken: await token() });
  } else getAuth = async () => ({ user: account.user || account.email, pass: secret.password });
  return new MailEngine({ account, getAuth });
}

async function activate(next, isDemo = false) {
  try { await next.connect(); } catch (e) { await next.close(); throw e; }
  await engine?.close();
  engine = next; demo = isDemo; lastUid = null; fresh = false;
  next.on('changed', (d) => { if (engine === next) { if (!locked) emit('changed', d); arrivals(d.fresh); } });
  for (const name of ['status', 'folders']) next.on(name, (d) => engine === next && !locked && emit(name, d));
  arrivals(false);
}

async function addAccount(account, secret) {
  await activate(build(account, secret));
  const data = store.load();
  const old = data.accounts.find((a) => a.email === account.email);
  account.id = old?.id || crypto.randomUUID();
  account.name ||= old?.name || '';
  data.accounts = data.accounts.filter((a) => a.id !== account.id).concat(account);
  data.active = account.id;
  store.setSecret(account.id, secret);
  return publicAccount(account);
}

/* ---------- Sortieren und neue Mails ---------- */
let queue = Promise.resolve();
// Nacheinander, damit Oberfläche und Hintergrund nicht dieselbe Mail verschieben.
function inOrder(fn) { const p = queue.then(fn); queue = p.catch(() => {}); return p; }

function listing(folder, fetch) {
  return inOrder(async () => {
    const e = need(), r = await fetch(e), sort = settings.get('sort'), rules = demo ? {} : store.load().rules;
    r.items.forEach((m) => { m.kind = decide(m, sort, rules); });
    if (folder.toUpperCase() !== 'INBOX') return r;
    for (const [kind, name] of Object.entries(FOLDERS)) {
      const conf = sort[kind];
      if (conf?.mode !== 'folder') continue;
      const go = r.items.filter((m) => m.kind === kind && m.date >= conf.since);
      if (!go.length) continue;
      try {
        const target = await e.ensureFolder(name);
        await e.move(folder, go.map((m) => m.uid), { path: target });
        r.items = r.items.filter((m) => !go.includes(m));
      } catch { /* bleibt im Posteingang gebündelt */ }
    }
    return r;
  });
}

let checking = false, again = false;
async function arrivals(isFresh) {
  if (checking) { again ||= isFresh; return; }
  checking = true;
  const e = engine;
  try {
    const { items } = await listing('INBOX', (x) => x.list('INBOX', { limit: 20 }));
    const top = Math.max(0, ...items.map((m) => m.uid));
    if (engine !== e) return;
    if (lastUid !== null && isFresh) notify(items.filter((m) => m.uid > lastUid && !m.seen && Date.now() - m.date < 6 * 3600e3));
    lastUid = Math.max(lastUid || 0, top);
    unread = await e.unread();
    if (!unread) fresh = false;
    drawTray();
  } catch { /* beim nächsten Mal */ } finally {
    checking = false;
    if (again) { again = false; arrivals(true); }
  }
}

function toast(title, body, click) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, silent: true, icon: asset('icon.png') });
  n.on('click', () => { show(); click?.(); });
  n.show();
}

function notify(mails) {
  const s = settings.all();
  const list = mails.filter((m) => s.notifyFor === 'all' || m.kind === 'people');
  if (!list.length) return;
  if (!win?.isFocused()) { fresh = true; drawTray(); }
  if (s.muted) return;
  emit('ding');
  if (win?.isFocused()) return;
  if (locked) return toast('Falz', t('Du hast neue Mails.'));
  for (const m of list.slice(0, 3)) toast(m.from.name || m.from.address, m.subject || t('(kein Betreff)'), () => emit('open', m.uid));
}

/* ---------- Geplante Mails ---------- */
async function sendJob(job, mail) {
  if (job.demo) { if (!demo) throw Object.assign(new Error(''), { wait: true }); return engine.send(mail); }
  const account = store.load().accounts.find((a) => a.id === job.accountId);
  if (!account) throw new Error('Das Konto zu dieser Mail ist nicht mehr angemeldet.');
  if (!mail) throw new Error('Diese Mail lässt sich nicht mehr entschlüsseln.');
  const secret = store.getSecret(account.id);
  if (!secret) throw Object.assign(new Error('Bitte melde dich noch einmal an.'), { wait: true });
  const active = engine && !demo && store.load().active === account.id;
  const e = active ? engine : build(account, secret);
  try { return await e.send(mail); } catch (err) {
    if (err.message === 'fetch failed') err.wait = true;
    if (!err.wait) err.message = friendly(err);
    throw err;
  } finally { if (!active) await e.close(); }
}
function report(job, ok) {
  emit('outbox');
  const mail = outbox.mailOf(job);
  if (!ok) toast(t('Geplante Mail wurde nicht gesendet'), locked ? '' : mail?.subject || '');
}
const tick = () => outbox.tick(sendJob, report).then(() => emit('outbox'), () => {});

/* ---------- Sperre ---------- */
function setLocked(on) {
  if (on && !lock.enabled()) return;
  locked = on;
  emit(on ? 'locked' : 'unlocked');
  drawTray();
}

/* ---------- Schnittstelle zur Oberfläche ---------- */
const WHILE_LOCKED = new Set(['state', 'unlock', 'reset', 'reload', 'link']);
const files = (ids) => (ids || []).map((id) => picked.get(id)).filter(Boolean).map(({ size, ...f }) => f);
function pick(paths) {
  return paths.filter((p) => fs.statSync(p).isFile()).map((p) => {
    const id = crypto.randomUUID(), f = { path: p, filename: path.basename(p), size: fs.statSync(p).size };
    picked.set(id, f);
    return { id, name: f.filename, size: f.size };
  });
}
const soundFile = () => path.join(store.folder(), 'ton');

const api = {
  state() {
    const d = store.load(), s = settings.all();
    const base = { locked, language: english() ? 'en' : 'de' };
    if (locked) return { ...base, settings: { zoom: s.zoom, clock24: s.clock24 } };
    return { ...base, settings: s, hasLock: lock.enabled(), accounts: d.accounts.map(publicAccount), active: d.active, secure: store.secure(), googleReady: Boolean(googleClient()), googlePersonal: google.isPersonal(googleClient()), demo: DEMO, rules: d.rules, mac: MAC };
  },
  async set(key, value) {
    settings.set(key, value);
    if (key === 'autostart') system.setAutostart(value);
    if (['tray', 'trayStyle', 'muted', 'language'].includes(key)) setupTray();
    if (key === 'muted') emit('muted', value);
  },
  async unlock(code) {
    if (!lock.check(code)) throw new Error('Der Code stimmt nicht.');
    setLocked(false);
  },
  lockNow() { if (!lock.enabled()) throw new Error('Lege zuerst in den Einstellungen einen Code fest.'); setLocked(true); },
  setLock(next, current) { lock.change(next, current); drawTray(); },
  isDefault: () => system.isDefault(),
  makeDefault: () => system.makeDefault(),
  async googleImport() {
    const r = await dialog.showOpenDialog(win, { title: t('Google-Zugang auswählen'), filters: [{ name: 'JSON', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled) return false;
    let client;
    try { client = google.parseClient(fs.readFileSync(r.filePaths[0], 'utf8')); } catch (e) {
      throw e instanceof SyntaxError ? new Error('Diese Datei ist keine gültige JSON-Datei.') : e;
    }
    // Bestehende Anmeldungen gelten nur mit ihrem bisherigen Zugang, also bekommt jedes Konto ihn fest zugeordnet.
    for (const a of store.load().accounts) {
      const secret = store.getSecret(a.id);
      if (secret?.refreshToken && !secret.client && clientOf(secret)) store.setSecret(a.id, { ...secret, client: clientOf(secret) });
    }
    store.setSecret('google-client', client);
    return true;
  },
  async googleLogin(id) {
    const client = (id && store.getSecret(id)?.client) || googleClient();
    if (!client) throw new Error('Der Google-Zugang ist noch nicht eingerichtet.');
    const { email, name, refreshToken } = await google.signIn(client, openExternal);
    show();
    return addAccount({ email, name, user: email, ...google.SERVERS }, { refreshToken, client });
  },
  googleCancel: () => google.cancel(),
  discover: (email) => discover(email),
  // Für alle Anbieter mit Passwort. servers kommt aus der Erkennung oder von Hand.
  async mailLogin({ email, password, name, servers }) {
    email = String(email).trim();
    const gmail = servers.kind === 'google';
    const { imap, smtp } = gmail ? google.SERVERS : servers;
    for (const x of [imap, smtp]) if (!/^[a-z0-9.-]+$/i.test(x?.host || '') || !(x.port > 0 && x.port < 65536)) throw new Error('Prüfe die Serverangaben.');
    const account = { email, name: String(name || '').trim(), user: String(servers.user || email).trim(), imap: { host: imap.host, port: imap.port, secure: Boolean(imap.secure) }, smtp: { host: smtp.host, port: smtp.port, secure: Boolean(smtp.secure) } };
    const secret = { password: gmail ? String(password).replace(/\s/g, '') : String(password) };
    // Erst den Versand prüfen, damit ein Fehler nicht erst bei der ersten Mail auffällt.
    const probe = build(account, secret);
    try { await probe.connect(); } finally { await probe.close(); }
    try { await probe.verifySend(); } catch (e) { throw new Error(OFFLINE.has(e.code) ? 'Empfangen klappt, aber der Server zum Senden ist nicht erreichbar. Prüfe den SMTP-Server.' : 'Empfangen klappt, aber der Server zum Senden lehnt die Anmeldung ab.'); }
    return addAccount(account, secret);
  },
  async demo() { await activate(new DemoEngine(), true); },
  async open(id) {
    const d = store.load(), account = d.accounts.find((a) => a.id === id), secret = account && store.getSecret(id);
    if (!secret) throw new Error('Bitte melde dich noch einmal an.');
    if (!(engine && !demo && !engine.closed && engine.account.id === id)) await activate(build(account, secret));
    d.active = id;
    store.save();
  },
  setName(id, name) {
    const a = store.load().accounts.find((x) => x.id === id);
    if (a) { a.name = String(name).trim().slice(0, 100); if (engine?.account?.id === id) engine.account.name = a.name; store.save(); }
  },
  async logout(id) {
    const d = store.load();
    if (d.active === id) { await engine?.close(); engine = null; unread = 0; drawTray(); }
    d.accounts = d.accounts.filter((a) => a.id !== id);
    if (d.active === id) d.active = d.accounts[0]?.id || null;
    d.outbox.filter((j) => j.accountId === id).forEach((j) => outbox.remove(j.id));
    store.dropSecret(id);
  },
  async clearCache() { engine?.bodies?.clear(); await session.defaultSession.clearCache(); },
  async reset() {
    await engine?.close();
    engine = null; locked = false; unread = 0;
    system.setAutostart(false);
    fs.rmSync(soundFile(), { force: true });
    store.wipe();
    setupTray();
  },
  async refresh() { const e = need(); await e.wake?.(); arrivals(true); },
  folders: () => need().folders(),
  list: (folder, opts) => listing(folder, (e) => e.list(folder, opts)),
  search: (folder, q) => listing(folder, (e) => e.search(folder, q)),
  get: (folder, uid) => need().get(folder, uid),
  async flag(folder, uids, name, on) { await need().flag(folder, uids, name, on); if (name === 'seen') arrivals(false); },
  move: (folder, uids, target) => need().move(folder, uids, target),
  async send(draft) {
    const { from, files: ids, ...mail } = draft;
    const e = demo || !from || engine?.account?.id === from ? need() : null;
    const job = { ...mail, files: files(ids) };
    const r = e ? await e.send(job) : await sendJob({ accountId: from }, job);
    (ids || []).forEach((id) => picked.delete(id));
    return r;
  },
  schedule(draft, at) {
    const { from, files: ids, ...mail } = draft;
    outbox.add({ draft: mail, files: files(ids), at, accountId: from || store.load().active, demo });
    (ids || []).forEach((id) => picked.delete(id));
  },
  scheduled: () => outbox.list(store.load().active, demo),
  async sendScheduled(id) {
    const job = outbox.find(id);
    if (job.status === 'sending') return;
    if (!await outbox.deliver(job, sendJob)) throw new Error(job.error || 'Der Mailserver ist nicht erreichbar. Prüfe deine Internetverbindung.');
  },
  // Zurück in den Editor: Anhänge kommen wieder in die Auswahl, der Auftrag verschwindet.
  editScheduled(id) {
    const job = outbox.find(id);
    if (job.status === 'sending') throw new Error('Diese Mail wird gerade gesendet.');
    const mail = outbox.mailOf(job);
    if (!mail) throw new Error('Diese Mail lässt sich nicht mehr entschlüsseln.');
    mail.files = mail.files.map((f) => {
      const key = crypto.randomUUID();
      picked.set(key, { filename: f.filename, content: fs.readFileSync(f.path), size: f.size });
      return { id: key, name: f.filename, size: f.size };
    });
    outbox.remove(id);
    return { ...mail, from: job.accountId };
  },
  dropScheduled(id) { if (outbox.find(id).status === 'sending') throw new Error('Diese Mail wird gerade gesendet.'); outbox.remove(id); },
  async pickFiles() {
    const r = await dialog.showOpenDialog(win, { title: t('Dateien anhängen'), properties: ['openFile', 'multiSelections'] });
    return r.canceled ? [] : pick(r.filePaths);
  },
  async forwardFiles(folder, uid) {
    const { attachments } = await need().get(folder, uid), out = [];
    for (const a of attachments) {
      const id = crypto.randomUUID(), f = await engine.attachment(folder, uid, a.id);
      picked.set(id, { filename: f.name, content: f.content, size: a.size });
      out.push({ id, name: f.name, size: a.size });
    }
    return out;
  },
  async saveAttachment(folder, uid, id) {
    const a = await need().attachment(folder, uid, id);
    const name = path.basename(a.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')) || 'Anhang';
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), name) });
    if (r.canceled) return false;
    fs.writeFileSync(r.filePath, a.content);
    return true;
  },
  async pickSound() {
    const r = await dialog.showOpenDialog(win, { title: t('Ton auswählen'), filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'oga', 'flac', 'm4a', 'opus'] }], properties: ['openFile'] });
    if (r.canceled) return null;
    if (fs.statSync(r.filePaths[0]).size > SOUND_MAX) throw new Error('Die Datei ist zu groß. Nimm einen Ton unter 5 MB.');
    fs.copyFileSync(r.filePaths[0], soundFile());
    settings.set('sound', 'eigener');
    settings.set('soundName', path.basename(r.filePaths[0]));
    return settings.get('soundName');
  },
  sound: () => { try { return fs.readFileSync(soundFile()); } catch { return null; } },
  setRule(address, kind) {
    if (demo) return;
    if (!KINDS.includes(kind)) throw new Error('Unbekannte Sortierung');
    store.load().rules[String(address).toLowerCase()] = kind;
    store.save();
  },
  dropRule(address) { delete store.load().rules[address]; store.save(); },
  reload: () => { setTimeout(() => win?.webContents.reload(), 50); },
  takeMailto() { const m = mailto; mailto = null; return m; },
  link: (url) => openExternal(url),
  help: (key) => HELP[key] && shell.openExternal(HELP[key]),
};

/* ---------- Fenster und Leistensymbol ---------- */
function show() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}

function createWindow(hidden = false) {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 860, minHeight: 580, title: 'Falz', show: !hidden, autoHideMenuBar: true, icon: asset('icon.png'),
    backgroundColor: '#000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  });
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('will-frame-navigate', (e) => e.preventDefault());
  // Rechtsklick in Textfeldern: Rechtschreibvorschläge und Zwischenablage.
  wc.on('context-menu', (_e, p) => {
    const items = p.dictionarySuggestions.map((s) => ({ label: s, click: () => wc.replaceMisspelling(s) }));
    if (items.length) items.push({ type: 'separator' });
    if (p.isEditable) items.push({ label: t('Ausschneiden'), role: 'cut' });
    if (p.isEditable || p.selectionText) items.push({ label: t('Kopieren'), role: 'copy' });
    if (p.isEditable) items.push({ label: t('Einfügen'), role: 'paste' });
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  win.on('focus', () => { if (fresh) { fresh = false; drawTray(); } });
  win.on('close', (e) => {
    if (quitting || !tray || !settings.get('background')) return;
    e.preventDefault();
    win.hide();
    if (!told && !store.load().told) { toast(t('Falz läuft weiter'), t('Du findest es in der Systemleiste. Das kannst du in den Einstellungen ändern.')); told = store.load().told = true; store.save(); }
  });
  win.on('closed', () => { win = null; });
}

function trayImage(name) {
  const i = nativeImage.createFromPath(asset(`${name}.png`));
  return MAC ? i.resize({ width: 18, height: 18 }) : i; // Die Menüleiste ist niedriger
}
function drawTray() {
  if (app.isReady()) app.setBadgeCount(unread);
  if (!tray) return;
  const style = settings.get('trayStyle');
  const look = style === 'none' ? 'tray' : style === 'new' && fresh ? 'tray-new' : unread || fresh ? 'tray-unread' : 'tray';
  tray.setImage(trayImage(look));
  tray.setToolTip(unread ? `Falz: ${t('{n} ungelesen').replace('{n}', unread)}` : 'Falz');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: t('Falz öffnen'), click: show },
    { label: t('Neue Mail'), enabled: !locked, click: () => { show(); emit('compose'); } },
    { label: t('Stumm'), type: 'checkbox', checked: settings.get('muted'), click: (i) => api.set('muted', i.checked) },
    { label: t('Sperren'), visible: lock.enabled() && !locked, click: () => setLocked(true) },
    { type: 'separator' },
    { label: t('Beenden'), click: () => { quitting = true; app.quit(); } },
  ]));
}
function setupTray() {
  const want = settings.get('tray');
  if (want && !tray) {
    try { tray = new Tray(trayImage('tray')); tray.on('click', show); } catch { tray = null; }
  } else if (!want && tray) { tray.destroy(); tray = null; }
  drawTray();
}

const fromArgs = (argv) => { const u = argv.find((a) => /^mailto:/i.test(a)); return u ? system.parseMailto(u) : null; };

if (!app.requestSingleInstanceLock() || process.argv.includes('--quit')) app.quit();
else {
  app.setAppUserModelId('de.falz.mail');
  // Auf dem Mac laufen Kopieren, Einfügen und Beenden über das Menü, sonst reagieren die Tasten nicht.
  Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate([
    { role: 'appMenu' },
    { label: 'Bearbeiten', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
  ]) : null);
  // macOS übergibt mailto-Links als Ereignis statt als Argument.
  app.on('open-url', (e, url) => { e.preventDefault(); mailto = system.parseMailto(url) || mailto; if (app.isReady()) { show(); if (!locked) emit('mailto'); } });
  app.on('second-instance', (_e, argv) => {
    if (argv.includes('--quit')) { quitting = true; return app.quit(); } // vom Installer, damit er Dateien ersetzen kann
    mailto = fromArgs(argv) || mailto; show(); if (mailto && !locked) emit('mailto'); });
  app.on('before-quit', () => { quitting = true; });
  app.whenReady().then(() => {
    const ses = session.defaultSession;
    ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
    ses.setSpellCheckerLanguages(['de', 'en-US'].filter((l) => ses.availableSpellCheckerLanguages.includes(l)));
    const guard = (fn) => async (e, ...args) => {
      if (e.senderFrame !== win?.webContents.mainFrame) return { ok: false, error: 'Nicht erlaubt' };
      try { return { ok: true, value: await fn(...args) }; } catch (err) { return { ok: false, error: friendly(err) }; }
    };
    ipcMain.handle('call', guard((method, args) => {
      if (!Object.hasOwn(api, method) || (locked && !WHILE_LOCKED.has(method))) throw new Error('Nicht erlaubt');
      return api[method](...args);
    }));
    ipcMain.handle('drop', guard((paths) => { if (locked) throw new Error('Nicht erlaubt'); return pick(paths); }));
    locked = lock.enabled();
    mailto = fromArgs(process.argv);
    outbox.recover();
    setupTray();
    const quiet = process.argv.includes('--hidden') || (MAC && app.getLoginItemSettings().wasOpenedAtLogin);
    createWindow(quiet && Boolean(tray));
    setInterval(tick, 15e3);
    setTimeout(tick, 4e3);
    setInterval(() => { const m = settings.get('lockAfter'); if (m && !locked && powerMonitor.getSystemIdleTime() >= m * 60) setLocked(true); }, 10e3);
    powerMonitor.on('lock-screen', () => setLocked(true));
    powerMonitor.on('suspend', () => setLocked(true));
    powerMonitor.on('resume', () => { tick(); setTimeout(() => engine?.wake?.(), 2000); });
    app.on('activate', show);
  });
  app.on('window-all-closed', async () => { await engine?.close(); app.quit(); });
}
