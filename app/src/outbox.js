// Geplante Mails. Sie liegen auf diesem Rechner und gehen raus, solange Falz läuft.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const store = require('./store');

const LATE = 12 * 3600e3; // Ist eine Mail länger überfällig, fragt Falz lieber nach.
const BEFORE_SEND = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EDNS', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH']);

let memory = []; // Aufträge aus dem Beispielpostfach
let busy = false;

const all = () => [...store.load().outbox, ...memory];
const dir = (id) => path.join(store.folder(), 'outbox', id);
const persist = (job) => { if (!job.demo) store.save(); };

function add({ draft, files, at, accountId, demo }) {
  if (!(at > Date.now() + 20e3)) throw new Error('Wähle einen Zeitpunkt in der Zukunft.');
  const id = crypto.randomUUID();
  const kept = files.map((f, i) => {
    const target = path.join(dir(id), String(i));
    fs.mkdirSync(dir(id), { recursive: true, mode: 0o700 });
    if (f.content) fs.writeFileSync(target, f.content, { mode: 0o600 }); else fs.copyFileSync(f.path, target);
    return { filename: f.filename, path: target, size: fs.statSync(target).size };
  });
  const job = { id, accountId, at, demo: Boolean(demo), status: 'waiting', error: '', mail: store.seal({ ...draft, files: kept }) };
  (demo ? memory : store.load().outbox).push(job);
  persist(job);
  return id;
}

function remove(id) {
  store.load().outbox = store.load().outbox.filter((j) => j.id !== id);
  memory = memory.filter((j) => j.id !== id);
  store.save();
  fs.rmSync(dir(id), { recursive: true, force: true });
}

const find = (id) => { const j = all().find((x) => x.id === id); if (!j) throw new Error('Diese geplante Mail gibt es nicht mehr.'); return j; };
const mailOf = (job) => store.unseal(job.mail);

function list(accountId, demo) {
  return all().filter((j) => (demo ? j.demo : j.accountId === accountId)).sort((a, b) => a.at - b.at)
    .map((j) => { const { files = [], ...m } = mailOf(j) || {}; return { id: j.id, at: j.at, status: j.status, error: j.error, ...m, files: files.map((f) => ({ name: f.filename, size: f.size })) }; });
}

// Vor dem Senden wird der Auftrag als "sending" gesichert. Bricht dabei etwas ab, geht nichts doppelt raus.
async function deliver(job, send) {
  job.status = 'sending'; job.error = '';
  persist(job);
  try {
    await send(job, mailOf(job));
    remove(job.id);
    return true;
  } catch (e) {
    if (e.wait || BEFORE_SEND.has(e.code) || e.command === 'CONN') { job.status = 'waiting'; job.retry = Date.now() + 60e3; } else { job.status = 'failed'; }
    job.error = e.message;
    persist(job);
    return false;
  }
}

async function tick(send, report) {
  if (busy) return;
  busy = true;
  try {
    for (const job of all()) {
      if (job.status !== 'waiting' || job.at > Date.now() || job.retry > Date.now()) continue;
      if (Date.now() - job.at > LATE) { job.status = 'missed'; persist(job); report(job, false); continue; }
      const ok = await deliver(job, send);
      if (ok || job.status === 'failed') report(job, ok);
    }
  } finally { busy = false; }
}

// Beim Start: Was mitten im Senden abbrach, könnte schon draußen sein.
function recover() {
  for (const j of store.load().outbox) if (j.status === 'sending') { j.status = 'missed'; j.error = 'Falz wurde beim Senden beendet. Sieh unter „Gesendet“ nach, ob die Mail schon draußen ist.'; }
  store.save();
}

module.exports = { add, remove, find, mailOf, list, deliver, tick, recover };
