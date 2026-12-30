// Verbindung zum Mailserver: IMAP zum Lesen, SMTP zum Senden. Kennt kein Electron.
const { EventEmitter } = require('node:events');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const nodemailer = require('nodemailer');
const mc = require('nodemailer/lib/mail-composer');
const MailComposer = mc.default || mc.MailComposer || mc;
const { classify, parseHeaders, unsubscribeUrl } = require('./sort');

const LOCAL = new Set(['localhost', '127.0.0.1']);
const HEADERS = ['list-unsubscribe', 'list-id', 'precedence', 'auto-submitted', 'x-autoreply', 'x-autorespond'];
const ROLES = { '\\Inbox': 'inbox', '\\Sent': 'sent', '\\Drafts': 'drafts', '\\Archive': 'archive', '\\All': 'archive', '\\Trash': 'trash', '\\Junk': 'junk', '\\Flagged': 'starred' };
const ORDER = ['inbox', 'starred', 'sent', 'drafts', 'archive', 'junk', 'trash'];

const person = (a) => (a ? { name: a.name || '', address: a.address || '' } : { name: '', address: '' });

function walk(node, fn) {
  if (!node) return;
  fn(node);
  (node.childNodes || []).forEach((c) => walk(c, fn));
}

function decodePart(buf, encoding, charset) {
  let bytes = buf;
  const enc = (encoding || '').toLowerCase();
  if (enc === 'base64') {
    const s = buf.toString('latin1').replace(/[^A-Za-z0-9+/]/g, '');
    bytes = Buffer.from(s.slice(0, s.length - (s.length % 4)), 'base64');
  } else if (enc === 'quoted-printable') {
    const s = buf.toString('latin1').replace(/=\r?\n/g, '').replace(/=[0-9A-F]?$/i, '');
    bytes = Buffer.from(s.replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), 'latin1');
  }
  try { return new TextDecoder(charset || 'utf-8').decode(bytes); } catch { return bytes.toString('utf8'); }
}

function toSnippet(text, isHtml) {
  let t = text;
  if (isHtml) {
    t = t.replace(/<!--[\s\S]*?(-->|$)/g, ' ').replace(/<(style|script|head|title)\b[\s\S]*?(<\/\1>|$)/gi, ' ')
      .replace(/<[^>]*(>|$)/g, ' ')
      .replace(/&nbsp;/gi, ' ').replace(/&(zwnj|shy);/gi, '')
      .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n); } catch { return ' '; } })
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  }
  return t.replace(/https?:\/\/\S+/g, '').replace(/[\u200b-\u200f\u034f\u00ad\ufeff\ufffd]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
}

// Eigene Ordner: Tiefe und Beschriftung bestimmen. Fehlt ein Elternordner in der Liste, steht er mit im Namen.
function nest(list) {
  const own = new Map(list.filter((f) => !f.role).map((f) => [f.parts.join('\n'), f]));
  for (const f of own.values()) {
    let depth = 0, from = 0;
    for (let i = 1; i < f.parts.length; i++) if (own.has(f.parts.slice(0, i).join('\n'))) { depth++; from = i; }
    const rest = f.parts.slice(from);
    if (from === 0 && rest.length > 1 && /^(inbox|\[(gmail|google mail)\])$/i.test(rest[0])) rest.shift();
    f.depth = depth;
    f.name = rest.join(' / ');
  }
}
function comparePaths(a, b) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const c = a[i].localeCompare(b[i], 'de', { numeric: true });
    if (c) return c;
  }
  return a.length - b.length;
}

class MailEngine extends EventEmitter {
  // getAuth() liefert {user, pass} oder {user, accessToken}; bei Google jedes Mal ein frisches Token.
  constructor({ account, getAuth }) {
    super();
    this.account = account;
    this.getAuth = getAuth;
    this.conns = {};
    this.pending = {};
    this.closed = false;
    this.bodies = new Map();
    this.roles = {};
    this.used = {};
  }

  // Nach Standby oder WLAN-Wechsel wirkt eine Verbindung oft noch offen, ist aber tot. Ein kurzer Gruß an den Server klärt das.
  async _alive(client, ms = 8000) {
    let t;
    const late = new Promise((_, no) => { t = setTimeout(() => no(new Error('stumm')), ms); });
    try { await Promise.race([client.noop(), late]); return client.usable; } catch { return false; } finally { clearTimeout(t); }
  }

  async _open(kind) {
    const { imap } = this.account;
    const local = LOCAL.has(imap.host);
    const client = new ImapFlow({
      host: imap.host, port: imap.port, secure: imap.secure,
      ...(imap.secure ? {} : { doSTARTTLS: !local }),
      auth: await this.getAuth(), logger: false,
      connectionTimeout: 15000, greetingTimeout: 10000, maxIdleTime: 4 * 60000, socketTimeout: 60000,
    });
    client.on('error', () => {});
    client.on('close', () => {
      if (this.conns[kind] !== client) return;
      delete this.conns[kind];
      if (!this.closed && kind === 'watch') { this.emit('status', 'offline'); this._rewatch(3000); }
    });
    await client.connect();
    if (this.closed) { client.close(); throw new Error('closed'); }
    this.conns[kind] = client;
    return client;
  }

  async _conn(kind) {
    const c = this.conns[kind];
    if (c?.usable) {
      if (kind !== 'main' || this.busy || Date.now() - (this.used.main || 0) < 15000) { this.used[kind] = Date.now(); return c; }
      this.checking ||= this._alive(c).then((ok) => { if (!ok) this._drop(kind, c); }).finally(() => { this.checking = null; });
      await this.checking;
      if (this.conns[kind]?.usable) { this.used[kind] = Date.now(); return this.conns[kind]; }
    }
    this.used[kind] = Date.now();
    this.pending[kind] ||= this._open(kind).finally(() => { delete this.pending[kind]; });
    return this.pending[kind];
  }

  _drop(kind, client) {
    if (this.conns[kind] === client) delete this.conns[kind];
    try { client.close(); } catch { /* schon zu */ }
  }

  // Sicherheitsnetz: jede Minute prüfen, ob der Posteingang noch zuhört. Der Gruß liefert dabei auch verpasste Mails nach.
  _guard() {
    clearInterval(this.pulse);
    this.pulse = setInterval(() => this.check(), 60000);
    this.pulse.unref?.();
  }
  async check() {
    const c = this.conns.watch;
    if (this.closed || !c || this.probing) return;
    this.probing = true;
    const ok = await this._alive(c);
    this.probing = false;
    if (ok) c.idle().catch(() => {}); else if (this.conns.watch === c) { this.used.main = 0; this._drop('watch', c); this._rewatch(0); }
  }
  // Nach dem Aufwachen und beim Aktualisieren von Hand: sofort prüfen statt bis zur nächsten Minute zu warten.
  async wake() {
    this.used.main = 0;
    clearTimeout(this.timer);
    if (this.conns.watch) await this.check(); else this._rewatch(0);
  }

  async connect() {
    this._guard();
    await this._conn('main');
    await this.folders();
    this._watch().catch(() => this._rewatch(5000));
  }

  // Eigene Verbindung für den Posteingang, damit neue Mails sofort ankommen (IDLE).
  async _watch() {
    const c = await this._conn('watch');
    c.on('exists', (e) => e.count > e.prevCount && this.emit('changed', { fresh: true }));
    c.on('expunge', () => this.emit('changed', { fresh: false }));
    c.on('flags', () => this.emit('changed', { fresh: false }));
    await c.mailboxOpen('INBOX', { readOnly: true });
    c.idle().catch(() => {});
    this.emit('status', 'online');
  }

  _rewatch(ms) {
    if (this.closed) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this._watch().then(() => this.emit('changed', { fresh: true }), (e) => {
        if (e.expired || e.authenticationFailed) this.emit('status', 'login');
        else { this.emit('status', 'offline'); this._rewatch(Math.min(Math.max(ms, 1500) * 2, 60000)); }
      });
    }, ms);
  }

  async close() {
    this.closed = true;
    clearTimeout(this.timer);
    clearInterval(this.pulse);
    for (const c of Object.values(this.conns)) { try { c.close(); } catch { /* schon zu */ } }
    this.conns = {};
  }

  // Führt fn im Ordner aus. Ist die Verbindung tot, gibt es einen zweiten Versuch mit einer neuen.
  // twice nur für Schritte, die zweimal ausgeführt keinen Schaden machen.
  async _in(folder, fn, twice = false) {
    for (let last = false; ; last = true) {
      const c = await this._conn('main');
      let lock, t;
      try {
        const wait = c.getMailboxLock(folder);
        const late = new Promise((_, no) => { t = setTimeout(() => (this.busy ? null : no(Object.assign(new Error('stumm'), { code: 'NoConnection' }))), 10000); });
        lock = await Promise.race([wait, late]);
      } catch (e) {
        if (c.usable && e.code !== 'NoConnection') throw e; // etwa: Ordner gibt es nicht
        this._drop('main', c);
        if (last) throw e;
        continue;
      } finally { clearTimeout(t); }
      this.busy = (this.busy || 0) + 1;
      try { return await fn(c); } catch (e) {
        if (c.usable || !twice || last) throw e;
        this._drop('main', c);
      } finally { this.busy--; this.used.main = Date.now(); lock.release(); }
    }
  }

  async folders() {
    const c = await this._conn('main');
    const taken = new Set(), raw = await c.list();
    // Bei Gmail ist \\All das Archiv. Ein Label namens „Archive“ ist dann ein gewöhnlicher Ordner.
    const gmail = c.capabilities.has('X-GM-EXT-1') && raw.some((f) => f.specialUse === '\\All');
    const list = raw.filter((f) => !f.flags?.has('\\Noselect') && !f.flags?.has('\\NonExistent')).map((f) => {
      let role = f.path.toUpperCase() === 'INBOX' ? 'inbox' : (f.specialUse === (gmail ? '\\Archive' : '\\All') ? null : ROLES[f.specialUse]) || null;
      if (role && taken.has(role)) role = null;
      if (role) taken.add(role);
      return { path: f.path, name: f.name, role, all: gmail && f.specialUse === '\\All', parts: f.path.split(f.delimiter || '\n') };
    });
    nest(list);
    this.roles = Object.fromEntries(list.filter((f) => f.role).map((f) => [f.role, f.path]));
    const rank = (f) => (f.role ? ORDER.indexOf(f.role) : 99);
    return list.sort((a, b) => rank(a) - rank(b) || comparePaths(a.parts, b.parts)).map(({ parts, ...f }) => f);
  }

  async _rows(c, range, opts, folder) {
    const rows = [], parts = new Map();
    for await (const m of c.fetch(range, { uid: true, envelope: true, flags: true, internalDate: true, bodyStructure: true, headers: HEADERS }, opts)) {
      const headers = parseHeaders(m.headers?.toString('utf8'));
      const from = person(m.envelope.from?.[0]);
      let attach = false, plain = null, html = null;
      walk(m.bodyStructure, (n) => {
        if (n.disposition === 'attachment' || n.dispositionParameters?.filename || n.parameters?.name) { if (!n.id || n.disposition === 'attachment') attach = true; }
        else if (n.type === 'text/plain') plain ||= n;
        else if (n.type === 'text/html') html ||= n;
      });
      const node = plain || html;
      if (node) {
        const key = node.part || '1';
        if (!parts.has(key)) parts.set(key, []);
        parts.get(key).push({ uid: m.uid, node });
      }
      rows.push({
        uid: m.uid, folder, from, to: (m.envelope.to || []).map(person),
        subject: m.envelope.subject || '',
        date: new Date(m.internalDate || m.envelope.date || 0).getTime(),
        seen: m.flags.has('\\Seen'), flagged: m.flags.has('\\Flagged'),
        attach, ...classify({ from, subject: m.envelope.subject || '', headers }), unsubscribe: unsubscribeUrl(headers), snippet: '',
      });
    }
    // Textanfänge gebündelt nachladen: ein Abruf je Teilnummer statt einer je Mail.
    const byUid = new Map(rows.map((r) => [r.uid, r]));
    for (const [key, items] of parts) {
      const nodes = new Map(items.map((i) => [i.uid, i.node]));
      const html = items.some((i) => i.node.type === 'text/html');
      try {
        for await (const m of c.fetch(items.map((i) => i.uid).join(','), { uid: true, bodyParts: [{ key, start: 0, maxLength: html ? 6000 : 700 }] }, { uid: true })) {
          const node = nodes.get(m.uid), buf = m.bodyParts && [...m.bodyParts.values()][0];
          if (node && buf) byUid.get(m.uid).snippet = toSnippet(decodePart(buf, node.encoding, node.parameters?.charset), node.type === 'text/html');
        }
      } catch (e) { if (!c.usable) throw e; /* Vorschau ist verzichtbar */ }
    }
    return rows.sort((a, b) => b.date - a.date || b.uid - a.uid);
  }

  list(folder, { offset = 0, limit = 60 } = {}) {
    return this._in(folder, async (c) => {
      await c.noop();
      const end = c.mailbox.exists - offset;
      if (end < 1) return { items: [], more: false };
      const start = Math.max(1, end - limit + 1);
      return { items: await this._rows(c, `${start}:${end}`, {}, folder), more: start > 1 };
    }, true);
  }

  search(folder, query) {
    return this._in(folder, async (c) => {
      const q = c.capabilities.has('X-GM-EXT-1') ? { gmraw: query } : { or: [{ subject: query }, { from: query }, { to: query }, { body: query }] };
      const uids = ((await c.search(q, { uid: true })) || []).slice(-100);
      return { items: uids.length ? await this._rows(c, uids.join(','), { uid: true }, folder) : [], more: false };
    }, true);
  }

  async get(folder, uid) {
    const key = `${folder}\n${uid}`;
    if (!this.bodies.has(key)) {
      const msg = await this._in(folder, (c) => c.fetchOne(String(uid), { source: true }, { uid: true }), true);
      if (!msg?.source) throw new Error('Diese Mail gibt es auf dem Server nicht mehr.');
      const p = await simpleParser(msg.source);
      const people = (x) => [].concat(x || []).flatMap((g) => g.value).flatMap((v) => v.group || [v]).map(person);
      this.bodies.set(key, {
        view: {
          folder, uid, subject: p.subject || '', from: people(p.from)[0] || person(), to: people(p.to), cc: people(p.cc), replyTo: people(p.replyTo),
          date: p.date?.getTime() || 0, html: p.html || null, text: p.text || '',
          messageId: p.messageId || null, references: [].concat(p.references || []),
          attachments: p.attachments.map((a, id) => ({ id, name: a.filename || 'Anhang', size: a.size, inline: Boolean(a.related) })).filter((a) => !a.inline),
        },
        files: p.attachments,
      });
      if (this.bodies.size > 40) this.bodies.delete(this.bodies.keys().next().value);
    }
    return this.bodies.get(key).view;
  }

  async attachment(folder, uid, id) {
    await this.get(folder, uid);
    const a = this.bodies.get(`${folder}\n${uid}`).files[id];
    if (!a) throw new Error('Der Anhang wurde nicht gefunden.');
    return { name: a.filename || 'Anhang', content: a.content };
  }

  async unread() {
    const c = await this._conn('main');
    return (await c.status('INBOX', { unseen: true })).unseen || 0;
  }

  async ensureFolder(path) {
    this.made ||= new Map();
    if (!this.made.has(path)) {
      const r = await (await this._conn('main')).mailboxCreate(path);
      this.made.set(path, r.path); // Manche Server setzen "INBOX." davor
      if (r.created) this.emit('folders');
    }
    return this.made.get(path);
  }

  flag(folder, uids, name, on) {
    const flag = { seen: '\\Seen', flagged: '\\Flagged' }[name];
    if (!flag) throw new Error('Unbekannte Markierung');
    return this._in(folder, (c) => c[on ? 'messageFlagsAdd' : 'messageFlagsRemove'](uids.join(','), [flag], { uid: true }), true);
  }

  // Verschiebt in eine Rolle (archive, trash, inbox) oder einen festen Pfad. Liefert die neuen UIDs, damit "Rückgängig" geht.
  async move(folder, uids, { role, path }) {
    let target = path || this.roles[role];
    if (!target && (role === 'archive' || role === 'trash')) {
      const c = await this._conn('main');
      target = (await c.mailboxCreate(role === 'archive' ? 'Archiv' : 'Papierkorb')).path;
      this.roles[role] = target;
      this.emit('folders');
    }
    if (!target) throw new Error('Dieser Ordner fehlt auf dem Server.');
    if (target === folder) return { folder, uids };
    return this._in(folder, async (c) => {
      const res = await c.messageMove(uids.join(','), target, { uid: true });
      if (!res) throw new Error('Der Server hat das Verschieben abgelehnt.');
      return { folder: target, uids: res.uidMap ? uids.map((u) => res.uidMap.get(u)).filter(Boolean) : [] };
    });
  }

  async _transport() {
    const { smtp } = this.account, auth = await this.getAuth();
    return nodemailer.createTransport({
      host: smtp.host, port: smtp.port, secure: smtp.secure,
      requireTLS: !smtp.secure && !LOCAL.has(smtp.host),
      connectionTimeout: 15000, greetingTimeout: 10000,
      auth: auth.accessToken ? { type: 'OAuth2', user: auth.user, accessToken: auth.accessToken } : { user: auth.user, pass: auth.pass },
    });
  }

  async verifySend() { await (await this._transport()).verify(); }

  async send({ to, cc, bcc, replyTo, subject, text, html, inReplyTo, references, files = [] }) {
    const { email, name } = this.account;
    const raw = await new MailComposer({
      from: name ? { name, address: email } : email, to, cc, bcc, replyTo: replyTo || undefined, subject, text, html,
      inReplyTo: inReplyTo || undefined, references: references?.length ? references : undefined,
      attachments: files,
    }).compile();
    const envelope = raw.getEnvelope();
    if (!envelope.to.length) throw new Error('Es fehlt eine gültige Empfängeradresse.');
    const message = await raw.build();
    const transport = await this._transport();
    await transport.sendMail({ envelope, raw: message });
    // Gmail legt gesendete Mails selbst ab, alle anderen brauchen eine Kopie.
    if (this.account.imap.host !== 'imap.gmail.com') {
      try {
        if (!this.roles.inbox) await this.folders(); // geplante Mail eines Kontos, das gerade nicht offen ist
        if (!this.roles.sent) this.roles.sent = await this.ensureFolder('Gesendet');
        await (await this._conn('main')).append(this.roles.sent, message, ['\\Seen']);
      } catch { return { copied: false }; }
    }
    return { copied: true };
  }
}

module.exports = { MailEngine, nest, comparePaths, decodePart, toSnippet };
