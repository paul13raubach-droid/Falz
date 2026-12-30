// Findet zu einer Mailadresse die passenden Server. Reihenfolge: bekannte Anbieter, Thunderbirds
// Anbieterliste, Angaben auf der Domain selbst, Mailserver (MX) der Domain. Übertragen wird nur die Domain.
const dns = require('node:dns/promises');

const S = (imap, smtp = imap, { port = 465, hint = null } = {}) => ({ kind: 'password', imap: { host: imap, port: 993, secure: true }, smtp: { host: smtp, port, secure: port === 465 }, hint });
const google = { kind: 'google' };
const microsoft = { kind: 'unsupported' };
const TELEKOM = S('secureimap.t-online.de', 'securesmtp.t-online.de', { hint: 'T-Online verlangt ein eigenes Passwort für E-Mail-Programme. Du legst es im Kundencenter an.' });
const GMX = S('imap.gmx.net', 'mail.gmx.net', { hint: 'Bei GMX und WEB.DE musst du den Zugriff per IMAP einmal in den E-Mail-Einstellungen auf der Website erlauben.' });
const WEBDE = S('imap.web.de', 'smtp.web.de', { port: 587, hint: GMX.hint });
const ICLOUD = S('imap.mail.me.com', 'smtp.mail.me.com', { port: 587, hint: 'Hier brauchst du ein App-Passwort aus deinen Kontoeinstellungen, nicht dein normales.' });
const YAHOO = S('imap.mail.yahoo.com', 'smtp.mail.yahoo.com', { hint: ICLOUD.hint });
const IONOS = S('imap.ionos.de', 'smtp.ionos.de');
const STRATO = S('imap.strato.de', 'smtp.strato.de');

const DOMAINS = {
  'gmail.com': google, 'googlemail.com': google,
  'gmx.de': GMX, 'gmx.net': GMX, 'gmx.at': GMX, 'gmx.ch': GMX, 'web.de': WEBDE,
  't-online.de': TELEKOM, 'magenta.de': TELEKOM, 'icloud.com': ICLOUD, 'me.com': ICLOUD, 'mac.com': ICLOUD, 'yahoo.com': YAHOO, 'yahoo.de': YAHOO,
  'posteo.de': S('posteo.de'), 'posteo.net': S('posteo.de'), 'mailbox.org': S('imap.mailbox.org', 'smtp.mailbox.org'), 'freenet.de': S('mx.freenet.de'),
  'outlook.com': microsoft, 'outlook.de': microsoft, 'hotmail.com': microsoft, 'hotmail.de': microsoft, 'live.com': microsoft, 'live.de': microsoft, 'msn.com': microsoft,
};

// Eigene Domains liegen bei einem Hoster. Welcher das ist, verrät der Mailserver der Domain.
const HOSTERS = [
  [/(^|\.)(google|googlemail)\.com$/, google],
  [/\.(outlook\.com|mx\.microsoft)$/, microsoft],
  [/\.(ionos\.(de|com|co\.uk|fr|es|it)|kundenserver\.de|1and1\.com)$/, IONOS],
  [/\.(rzone|strato)\.de$/, STRATO],
  [/\.mailbox\.org$/, DOMAINS['mailbox.org']], [/\.posteo\.de$/, DOMAINS['posteo.de']], [/\.mail\.icloud\.com$/, ICLOUD],
  [/^w[0-9a-f]+\.kasserver\.com$/, (mx) => S(mx)], // ALL-INKL: Der MX ist zugleich der Mailserver
  [/\.your-server\.de$/, () => S('mail.your-server.de')], // Hetzner Webhosting
];

const domainOf = (email) => { const d = String(email).split('@')[1]?.trim().toLowerCase() || ''; return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : null; };
const lookup = (email) => DOMAINS[domainOf(email)] || null;
function fromMx(hosts) {
  for (const h of hosts) {
    const mx = h.toLowerCase().replace(/\.$/, '');
    const hit = HOSTERS.find(([re]) => re.test(mx));
    if (hit) return typeof hit[1] === 'function' ? hit[1](mx) : hit[1];
  }
  return null;
}

function parseAutoconfig(xml, email) {
  const fill = (s) => s?.replace(/%EMAILADDRESS%/g, email).replace(/%EMAILLOCALPART%/g, email.split('@')[0]).replace(/%EMAILDOMAIN%/g, email.split('@')[1]);
  let oauthOnly = false;
  const pick = (tag, type) => {
    for (const m of xml.matchAll(new RegExp(`<${tag}\\s+type="${type}"[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))) {
      const get = (k) => m[1].match(new RegExp(`<${k}>\\s*([^<]+?)\\s*</${k}>`))?.[1];
      const auth = [...m[1].matchAll(/<authentication>\s*([^<]+?)\s*<\/authentication>/g)].map((a) => a[1]);
      const socket = get('socketType'), host = fill(get('hostname')), port = Number(get('port'));
      if (!['SSL', 'STARTTLS'].includes(socket) || !host || !port) continue; // nie unverschlüsselt
      if (auth.length && auth.every((a) => a === 'OAuth2')) { oauthOnly = true; continue; }
      return { host, port, secure: socket === 'SSL', user: fill(get('username')) };
    }
    return null;
  };
  const imap = pick('incomingServer', 'imap'), smtp = pick('outgoingServer', 'smtp');
  if (imap && smtp) { const { user, ...i } = imap, { user: _u, ...s } = smtp; return { kind: 'password', imap: i, smtp: s, user: user || email, hint: null }; }
  return oauthOnly ? microsoft : null;
}

async function load(url, email) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { accept: 'text/xml' } });
    const text = res.ok && Number(res.headers.get('content-length') || 0) < 2e5 ? await res.text() : '';
    return text.includes('<clientConfig') ? parseAutoconfig(text, email) : null;
  } catch { return null; }
}

async function discover(email) {
  email = String(email).trim();
  const domain = domainOf(email);
  if (!domain) return null;
  if (DOMAINS[domain]) return DOMAINS[domain];
  const mx = dns.resolveMx(domain).then((r) => fromMx(r.sort((a, b) => a.priority - b.priority).map((x) => x.exchange)), () => null);
  const list = load(`https://autoconfig.thunderbird.net/v1.1/${domain}`, email);
  const own = [load(`https://autoconfig.${domain}/mail/config-v1.1.xml`, email), load(`https://${domain}/.well-known/autoconfig/mail/config-v1.1.xml`, email)];
  return (await list) || (await mx) || (await own[0]) || (await own[1]);
}

module.exports = { lookup, discover, fromMx, parseAutoconfig, domainOf };
