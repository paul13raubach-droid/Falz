// Konten und Einstellungen. Zugangsdaten verschlüsselt der Schlüsselbund des Systems (KWallet, GNOME Keyring, Windows).
const fs = require('node:fs');
const path = require('node:path');
const { app, safeStorage } = require('electron');

const folder = () => app.getPath('userData');
const file = () => path.join(folder(), 'falz.json');
let data = null;
const session = new Map(); // Rückfall ohne Schlüsselbund: nur im Arbeitsspeicher

// Bis Version 0.1 hieß die App „Kuvert“. Konten und Sortierregeln ziehen um, Passwörter nicht:
// Der Schlüsselbund gibt sie nur unter dem alten Namen frei.
function previous() {
  try {
    const { accounts, rules, active } = JSON.parse(fs.readFileSync(path.join(app.getPath('appData'), 'Kuvert', 'kuvert.json'), 'utf8'));
    return { accounts, rules, active };
  } catch { return {}; }
}

function load() {
  if (!data) {
    try { data = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { data = previous(); }
    data.accounts ||= []; data.rules ||= {}; data.secrets ||= {}; data.active ||= null;
    data.settings ||= {}; data.outbox ||= []; data.lock ||= null;
  }
  return data;
}

function save() {
  const tmp = file() + '.tmp';
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file());
}

function secure() {
  if (!safeStorage.isEncryptionAvailable()) return false;
  return process.platform !== 'linux' || !['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend());
}

function setSecret(key, value) {
  load();
  session.set(key, value);
  if (secure()) data.secrets[key] = safeStorage.encryptString(JSON.stringify(value)).toString('base64');
  save();
}

function getSecret(key) {
  if (session.has(key)) return session.get(key);
  const enc = load().secrets[key];
  if (!enc) return null;
  try { return JSON.parse(safeStorage.decryptString(Buffer.from(enc, 'base64'))); } catch { return null; }
}

// Für geplante Mails: verschlüsselt, wenn es einen Schlüsselbund gibt, sonst nur durch Dateirechte geschützt.
const seal = (v) => (secure() ? { e: safeStorage.encryptString(JSON.stringify(v)).toString('base64') } : { p: v });
function unseal(s) {
  if (s.p) return s.p;
  try { return JSON.parse(safeStorage.decryptString(Buffer.from(s.e, 'base64'))); } catch { return null; }
}

function wipe() {
  data = null;
  session.clear();
  fs.rmSync(file(), { force: true });
  fs.rmSync(path.join(folder(), 'outbox'), { recursive: true, force: true });
  data = { accounts: [], rules: {}, secrets: {}, active: null, settings: {}, outbox: [], lock: null };
  save();
}

function dropSecret(key) { load(); session.delete(key); delete data.secrets[key]; save(); }

module.exports = { folder, seal, unseal, wipe, load, save, setSecret, getSecret, dropSecret, secure };
