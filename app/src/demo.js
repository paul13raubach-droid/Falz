// Beispielpostfach ohne Server, zum Ausprobieren und für Tests der Oberfläche.
const { EventEmitter } = require('node:events');
const { classify } = require('./sort');

const H = 3600e3, D = 24 * H;
const news = { 'list-unsubscribe': '<https://example.org/abmelden>' };
const newsletter = (title, body, color) => `<div style="font-family:Georgia,serif;max-width:560px;margin:0 auto;color:#222"><div style="background:${color};color:#fff;padding:40px 32px;font-size:30px;line-height:1.15">${title}</div><img src="https://example.org/bild.jpg" alt="" width="560"><div style="padding:24px 32px;font-size:16px;line-height:1.6">${body}<p><a href="https://example.org">Weiterlesen</a></p></div></div>`;

const MAILS = [
  ['Mira Lindner', 'mira@example.org', 'Silvester: wer bringt was mit?', 0.4 * H, 'Hey,\n\nwir sind jetzt zu neunt. Raclettegerät habe ich, ein zweites wäre super. Kannst du Kartoffeln und Getränke übernehmen?\n\nLos geht es ab 19 Uhr, das Dach ist offen, also warm anziehen.\n\nBis morgen!\nMira'],
  ['Jonas Behrendt', 'jonas@example.org', 'Fotos vom Wochenende', 3 * H, 'Moin,\n\nhier die besten vom Wochenende. Das vom Grat ist richtig gut geworden.\n\nDen Rest lade ich hoch: https://example.org/album\n\nJonas', { files: [['Grat.jpg', 2400000], ['Hütte.jpg', 1800000]], star: true }],
  ['Kleinteil Versand', 'versand@example.com', 'Dein Paket kommt morgen', 5 * H, 'Hallo,\n\ndeine Bestellung ist unterwegs und kommt voraussichtlich morgen zwischen 10 und 13 Uhr an.\n\nInhalt: 1 Lötkolben, 2 Rollen Lötzinn'],
  ['Der Montagsbrief', 'post@example.net', 'Warum Städte im Winter leiser klingen', 7 * H, newsletter('Warum Städte im Winter leiser klingen', '<p>Frischer Schnee schluckt Schall. Aber das ist nur die halbe Geschichte: Auch wir selbst werden leiser.</p>', '#27425f'), { html: true, headers: news }],
  ['Dr. Sabine Wolters', 'wolters@example.org', 'Re: Termin im Januar', 26 * H, 'Guten Tag,\n\nder 14. Januar um 10:30 Uhr passt. Bitte bringen Sie die Unterlagen vom letzten Mal mit.\n\nMit freundlichen Grüßen\nSabine Wolters', { seen: true }],
  ['Lea Vogt', 'lea@example.org', 'Automatische Antwort: Übergabe', 27 * H, 'Ich bin bis zum 6. Januar nicht im Büro. In dringenden Fällen hilft Jonas weiter.', { seen: true }],
  ['Kontosicherheit', 'no-reply@example.com', 'Neue Anmeldung auf einem Linux-Gerät', 28 * H, 'Wir haben eine neue Anmeldung bemerkt: Linux, Stuttgart.\n\nWarst du das? Dann musst du nichts tun.', { seen: true }],
  ['Plattenkiste', 'news@example.com', 'Zwölf neue Techno-Platten', 30 * H, newsletter('Zwölf neue Platten', '<p>Von hypnotisch bis trocken: Das ist diese Woche frisch im Regal.</p>', '#7a2f3c'), { html: true, headers: news }],
  ['Tarek Aydin', 'tarek@example.org', 'Bouldern am Donnerstag?', 2.2 * D, 'Hast du Donnerstag nach der Arbeit Zeit? Die haben die Wand neu geschraubt.', { seen: true }],
  ['Bahnpost', 'info@example.net', 'Günstig ins neue Jahr reisen', 3 * D, newsletter('Günstig ins neue Jahr', '<p>Früh buchen lohnt sich im Januar besonders.</p>', '#1f6b57'), { html: true, seen: true, headers: news }],
  ['Hausverwaltung Kern', 'kern@example.org', 'Heizungswartung am 12. Januar', 5 * D, 'Sehr geehrte Mieterinnen und Mieter,\n\nam 12. Januar wird zwischen 8 und 12 Uhr die Heizung gewartet. Bitte sorgen Sie dafür, dass die Heizkörper zugänglich sind.\n\nHausverwaltung Kern', { seen: true, files: [['Aushang.pdf', 84000]] }],
  ['Mira Lindner', 'mira@example.org', 'Rezept für die Linsensuppe', 9 * D, 'Wie versprochen: rote Linsen, Kokosmilch, Limette, viel Ingwer. Zwanzig Minuten köcheln, fertig.', { seen: true }],
];

class DemoEngine extends EventEmitter {
  constructor() {
    super();
    this.next = 100;
    const now = Date.now();
    this.mails = MAILS.map(([name, address, subject, age, body, o = {}], i) => ({
      uid: 50 - i, folder: 'INBOX', from: { name, address }, to: [{ name: 'Du', address: 'du@example.org' }], subject, date: now - age,
      seen: !!o.seen, flagged: !!o.star, attach: !!o.files, ...classify({ from: { address }, subject, headers: o.headers }),
      unsubscribe: o.headers ? 'https://example.org/abmelden' : null,
      snippet: body.replace(/<[^>]+>/g, ' ').replace(/https?:\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 160), body, html: !!o.html, files: o.files || [],
    }));
  }
  async connect() { this.emit('status', 'online'); }
  async close() {}
  async folders() { return [['INBOX', 'inbox'], ['Gesendet', 'sent'], ['Archiv', 'archive'], ['Spam', 'junk'], ['Papierkorb', 'trash']].map(([path, role]) => ({ path, name: path, role })).concat([['Reisen', 0], ['Island', 1], ['Wohnung', 0]].map(([name, depth]) => ({ path: name, name, role: null, depth })), (this.extra || []).map((p) => ({ path: p, name: p, role: null, depth: 0 }))); }
  _pub({ body, html, files, ...m }) { return m; }
  async list(folder) { return { items: this.mails.filter((m) => m.folder === folder).sort((a, b) => b.date - a.date).map(this._pub), more: false }; }
  async search(folder, q) {
    q = q.toLowerCase();
    return { items: this.mails.filter((m) => m.folder === folder && `${m.from.name} ${m.from.address} ${m.subject} ${m.body}`.toLowerCase().includes(q)).map(this._pub), more: false };
  }
  _find(folder, uid) { const m = this.mails.find((x) => x.folder === folder && x.uid === uid); if (!m) throw new Error('Diese Mail gibt es nicht mehr.'); return m; }
  async get(folder, uid) {
    const m = this._find(folder, uid);
    return { ...this._pub(m), cc: [], replyTo: [], messageId: `<${uid}@example.org>`, references: [], html: m.html ? m.body : null, text: m.html ? '' : m.body, attachments: m.files.map(([name, size], id) => ({ id, name, size })) };
  }
  async attachment(folder, uid, id) { return { name: this._find(folder, uid).files[id][0], content: Buffer.from('Beispielanhang') }; }
  async unread() { return this.mails.filter((m) => m.folder === 'INBOX' && !m.seen).length; }
  async ensureFolder(p) { if (!this.extra) this.extra = []; if (!this.extra.includes(p)) { this.extra.push(p); this.emit('folders'); } return p; }
  async flag(folder, uids, name, on) { uids.forEach((u) => { this._find(folder, u)[name] = on; }); }
  async move(folder, uids, { role, path }) {
    const target = path || { inbox: 'INBOX', archive: 'Archiv', trash: 'Papierkorb', junk: 'Spam' }[role];
    return { folder: target, uids: uids.map((u) => { const m = this._find(folder, u); m.folder = target; m.uid = this.next++; return m.uid; }) };
  }
  async send(d) {
    this.mails.push({ uid: this.next++, folder: 'Gesendet', from: { name: 'Du', address: 'du@example.org' }, to: [{ name: '', address: d.to }], subject: d.subject, date: Date.now(), seen: true, flagged: false, attach: false, kind: 'people', unsubscribe: null, snippet: d.text.slice(0, 160), body: d.html || d.text, html: !!d.html, files: (d.files || []).map((f) => [f.filename, 1000]) });
    return { copied: true };
  }
}
module.exports = { DemoEngine };
