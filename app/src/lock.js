// App-Sperre: Gespeichert wird nur ein gesalzener scrypt-Hash, nie der Code selbst.
const crypto = require('node:crypto');
const store = require('./store');

const hash = (code, salt) => crypto.scryptSync(String(code).normalize('NFKC'), salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
let fails = 0, until = 0;

const enabled = () => Boolean(store.load().lock);

function check(code) {
  const l = store.load().lock;
  if (!l) return true;
  const wait = Math.ceil((until - Date.now()) / 1000);
  if (wait > 0) throw new Error('Zu viele Versuche. Warte kurz und versuche es dann noch einmal.');
  const ok = crypto.timingSafeEqual(hash(code, Buffer.from(l.salt, 'base64')), Buffer.from(l.hash, 'base64'));
  if (ok) fails = 0;
  else if (++fails >= 5) until = Date.now() + Math.min(300, 15 * 2 ** (fails - 5)) * 1000;
  return ok;
}

function change(next, current) {
  if (!check(current || '')) throw new Error('Der bisherige Code stimmt nicht.');
  if (!next) store.load().lock = null;
  else {
    if (String(next).length < 4) throw new Error('Nimm mindestens vier Zeichen.');
    const salt = crypto.randomBytes(16);
    store.load().lock = { salt: salt.toString('base64'), hash: hash(next, salt).toString('base64') };
  }
  store.save();
}

module.exports = { enabled, check, change };
