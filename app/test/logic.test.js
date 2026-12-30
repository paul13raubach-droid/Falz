const test = require('node:test');
const assert = require('node:assert/strict');
const { classify, decide, parseHeaders, unsubscribeUrl } = require('../src/sort');
const { decodePart, toSnippet } = require('../src/mail');
const { parseClient } = require('../src/google');

test('sortiert Menschen, Newsletter und Benachrichtigungen', () => {
  const k = (address, headers) => classify({ from: { address }, headers }).kind;
  assert.equal(k('mira@example.org'), 'people');
  assert.equal(k('no-reply@example.org'), 'auto');
  assert.equal(k('mira@example.org', { 'auto-submitted': 'no' }), 'people');
  assert.equal(k('mira@example.org', { 'auto-submitted': 'auto-generated' }), 'auto');
  assert.equal(k('info@example.org', { 'list-unsubscribe': '<https://example.org>' }), 'news');
});
test('liest umgebrochene Kopfzeilen', () => {
  const h = parseHeaders('List-Unsubscribe: <mailto:a@b.de>,\r\n <https://b.de/x>\r\nPrecedence: bulk\r\n');
  assert.equal(unsubscribeUrl(h), 'https://b.de/x');
  assert.equal(h.precedence, 'bulk');
});
test('dekodiert abgeschnittene Textanfänge', () => {
  assert.equal(decodePart(Buffer.from('Gr=C3=BC=C3=9Fe ='), 'quoted-printable', 'utf-8'), 'Grüße ');
  assert.equal(decodePart(Buffer.from(Buffer.from('Grüße!!').toString('base64') + 'Q'), 'base64', 'utf-8'), 'Grüße!!');
  assert.equal(toSnippet('<style>a{b:c}</style><p>A &amp; B</p><im', true), 'A & B');
});
test('nimmt nur Desktop-Zugänge von Google an', () => {
  assert.equal(parseClient('{"installed":{"client_id":"x","client_secret":"y"}}').id, 'x');
  assert.throws(() => parseClient('{"web":{"client_id":"x"}}'), /Desktop/);
});
test('zeigt Unterordner eingerückt und in Baumreihenfolge', () => {
  const { nest, comparePaths } = require('../src/mail');
  const l = ['Reisen/Island', 'Arbeit', 'Reisen', '[Gmail]/Wichtig', 'Alt/2024'].map((p) => ({ path: p, role: null, parts: p.split('/') }));
  nest(l);
  assert.deepEqual(l.sort((a, b) => comparePaths(a.parts, b.parts)).map((f) => `${f.depth}${f.name}`).sort(), ['0Alt / 2024', '0Arbeit', '0Reisen', '0Wichtig', '1Island']);
  assert.ok(l.findIndex((f) => f.name === 'Island') === l.findIndex((f) => f.name === 'Reisen') + 1);
});
test('erkennt Einkäufe und Abwesenheitsnotizen, aber keine Freunde', () => {
  const c = (address, subject, headers) => classify({ from: { address }, subject, headers });
  assert.equal(c('bestellung@laden.de', 'Bestellbestätigung 1234').shop, true);
  assert.equal(c('auto-confirm@amazon.de', 'Ihre Bestellung').shop, true);
  assert.equal(c('noreply@dhl.de', 'Ihr Paket kommt heute').shop, true);
  assert.deepEqual(c('versandbestaetigung@amazon.de', 'Versendet: „Philips Sonicare Series...“'), { kind: 'auto', shop: true });
  assert.equal(c('info@laden.de', 'In Zustellung: „Zahnbürste“').shop, true);
  assert.equal(c('support@laden.de', 'Hanse&Pepper - Ausgangsrechnung 2053271').shop, true);
  assert.equal(c('mira@gmail.com', 'Unterwegs: bin gleich da').kind, 'people');
  assert.equal(c('mira@gmail.com', 'Deine Rechnung vom Raclette').shop, false);
  assert.equal(c('lea@example.org', 'Automatische Antwort: Urlaub').kind, 'auto');
  assert.equal(c('news@laden.de', 'Neu im Sortiment', { 'list-id': 'x' }).shop, false);
});
test('beachtet Schalter und eigene Regeln', () => {
  const m = { from: { address: 'A@x.de' }, kind: 'auto', shop: true };
  const s = (shop, auto) => ({ shop: { mode: shop }, auto: { mode: auto }, news: { mode: 'bundle' } });
  assert.equal(decide(m, s('bundle', 'bundle')), 'shop');
  assert.equal(decide(m, s('off', 'folder')), 'auto');
  assert.equal(decide(m, s('off', 'off')), 'people');
  assert.equal(decide(m, s('bundle', 'bundle'), { 'a@x.de': 'people' }), 'people');
});
test('jeder deutsche Text hat eine Übersetzung', () => {
  const fs = require('node:fs'), EN = require('../renderer/en');
  for (const f of ['base', 'keys', 'compose', 'settings', 'app']) {
    const src = fs.readFileSync(`${__dirname}/../renderer/${f}.js`, 'utf8');
    for (const [, text] of src.matchAll(/\bt\('([^']+)'/g)) assert.ok(EN[text] !== undefined, `${f}: ${text}`);
  }
});
test('nimmt bei Gmail „Alle Mails“ als Archiv, nicht ein Label namens Archive', async () => {
  const { MailEngine } = require('../src/mail');
  const e = new MailEngine({ account: {} });
  e._conn = async () => ({ capabilities: new Map([['X-GM-EXT-1', true]]), list: async () => [['INBOX', '\\Inbox'], ['Archive', '\\Archive'], ['[Gmail]/All Mail', '\\All']].map(([path, specialUse]) => ({ path, specialUse, name: path.split('/').pop(), delimiter: '/', flags: new Set() })) });
  const f = await e.folders();
  assert.equal(e.roles.archive, '[Gmail]/All Mail');
  assert.deepEqual(f.map((x) => x.role), ['inbox', 'archive', null]);
});
test('erkennt Anbieter an Domain, MX und Autoconfig', () => {
  const { lookup, fromMx, parseAutoconfig, domainOf } = require('../src/providers');
  assert.equal(lookup('a@GMX.de').imap.host, 'imap.gmx.net');
  assert.equal(fromMx(['mx00.ionos.de']).imap.host, 'imap.ionos.de');
  assert.equal(fromMx(['smtpin.rzone.de.']).smtp.host, 'smtp.strato.de');
  assert.equal(fromMx(['w0123abc.kasserver.com']).imap.host, 'w0123abc.kasserver.com');
  assert.equal(fromMx(['aspmx.l.google.com']).kind, 'google');
  assert.equal(fromMx(['firma-de.mail.protection.outlook.com']).kind, 'unsupported');
  assert.equal(fromMx(['mx.boese-ionos.de']), null);
  assert.equal(domainOf('a@b/../c.de'), null);
  const x = (sock, auth) => `<clientConfig><incomingServer type="imap"><hostname>imap.%EMAILDOMAIN%</hostname><port>993</port><socketType>${sock}</socketType><authentication>${auth}</authentication><username>%EMAILLOCALPART%</username></incomingServer><outgoingServer type="smtp"><hostname>s.x.de</hostname><port>587</port><socketType>STARTTLS</socketType></outgoingServer></clientConfig>`;
  const c = parseAutoconfig(x('SSL', 'password-cleartext'), 'simon@x.de');
  assert.deepEqual([c.imap.host, c.user, c.smtp.secure], ['imap.x.de', 'simon', false]);
  assert.equal(parseAutoconfig(x('plain', 'password-cleartext'), 'a@x.de'), null);
  assert.equal(parseAutoconfig(x('SSL', 'OAuth2'), 'a@x.de').kind, 'unsupported');
});
