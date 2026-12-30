// Alle Einstellungen mit ihren Vorgaben. set() lässt nur bekannte Schlüssel mit passendem Typ zu.
const store = require('./store');

const DEFAULTS = {
  language: 'auto', autostart: false, tray: true, background: true, trayStyle: 'unread', clock24: true,
  layout: 'two', darkMails: true, images: true, zoom: 1,
  muted: false, notifyFor: 'people', sound: 'glocke', soundName: '',
  shortcuts: {}, signatures: [], signature: '', signatureReply: false,
  mailFont: 'Arial, Helvetica, sans-serif', mailStyle: 'plain',
  sort: { news: { mode: 'bundle', since: 0 }, auto: { mode: 'bundle', since: 0 }, shop: { mode: 'off', since: 0 } },
  lockAfter: 0,
};

const all = () => ({ ...structuredClone(DEFAULTS), ...store.load().settings });
const get = (key) => all()[key];

function set(key, value) {
  if (!Object.hasOwn(DEFAULTS, key)) throw new Error('Unbekannte Einstellung');
  const d = DEFAULTS[key];
  if (typeof value !== typeof d || Array.isArray(value) !== Array.isArray(d) || value === null) throw new Error('Ungültiger Wert');
  if (key === 'zoom') value = Math.min(1.6, Math.max(0.8, value));
  store.load().settings[key] = value;
  store.save();
}

module.exports = { DEFAULTS, all, get, set };
