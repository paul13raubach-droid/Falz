// Automatisches Sortieren. kind: people (Menschen), news (Newsletter), auto (automatisch erzeugt). shop: gehört zu einem Einkauf.
const ROBOT = /^(no-?reply|do-?not-?reply|nicht-?antworten|keine-?antwort|notifications?|notify|benachrichtigung(en)?|alerts?|mailer-daemon|postmaster|bounces?|system|automat(ed|isch)|versand|rechnung(en)?|billing|receipts?|security)([+._-].*)?$/i;
const AWAY = /^\s*(automatische antwort|abwesenheit|abwesend|out of office|automatic reply|auto(matic)?[- ]?reply|autoreply|undeliverable|unzustellbar|delivery status notification|mail delivery (failed|subsystem))/i;
const SHOP_SENDER = /(^|[.@])(amazon|ebay|ebay-kleinanzeigen|kleinanzeigen|paypal|klarna|zalando|otto|mediamarkt|saturn|thomann|alternate|ikea|etsy|aliexpress|dhl|deutschepost|myhermes|hermes|hermesworld|dpd|gls|gls-pakete|gls-group|ups|fedex)\.(de|com|net|eu|at|ch|co\.uk)$/i;
const SHOP_LOCAL = /^(kundensupport|order|orders|bestellung(en)?|shop|store|service|kundenservice|kundendienst|support|info|versand|shipping|shipment|rechnung(en)?|billing|invoice|receipts?|sales|buchhaltung)([+._-].*)?$/i;
const SHOP_SUBJECT = /^\s*(bestellt|versendet|versandt|in zustellung|zugestellt|geliefert|unterwegs|ordered|shipped|dispatched|delivered|out for delivery|arriving)\b[^:]{0,20}:|ausgangsrechnung|bestell(ung|bestätigung|nummer|status)|auftragsbestätigung|(deine|ihre|eure) rechnung|rechnung (nr|zu|für)|zahlungs(eingang|bestätigung)|kaufbeleg|quittung|versandbestätigung|wurde versandt|(dein|ihr) paket|paket (kommt|ist|wurde)|sendung(sverfolgung|snummer)?\b|zustellung|(deine|ihre) lieferung|retoure|rückerstattung|\border (confirm|number|#|no\b|status)|your order|your receipt|\breceipt (for|from)|\binvoice\b|has (been )?shipped|out for delivery|payment (received|confirm)|\brefund\b/i;

function classify({ from, subject = '', headers = {} }) {
  const address = (from?.address || '').toLowerCase();
  const local = address.split('@')[0];
  const robot = ROBOT.test(local) || /(^|[._-])no-?reply([._-]|$)/i.test(local);
  const bulk = /bulk|list|junk|auto_reply/i.test(headers.precedence || '');
  const auto = (headers['auto-submitted'] && !/^no\b/i.test(headers['auto-submitted'].trim())) || headers['x-autoreply'] || headers['x-autorespond'] || AWAY.test(subject);
  const list = headers['list-unsubscribe'] || headers['list-id'];
  const kind = auto ? 'auto' : list || bulk ? 'news' : robot ? 'auto' : 'people';
  const seller = SHOP_SENDER.test(address);
  const shop = (seller && /versand|bestell|order|ship|rechnung|invoice|zustell|paket/i.test(local)) || (SHOP_SUBJECT.test(subject) && (kind !== 'people' || seller || SHOP_LOCAL.test(local)));
  // Bestellmails schreibt kein Mensch: Ohne eigenes Einkaufsbündel gehören sie zu den automatischen Mails.
  return { kind: shop && kind === 'people' ? 'auto' : kind, shop };
}

// Wendet eigene Absenderregeln und die Schalter aus den Einstellungen an.
function decide(mail, sort, rules = {}) {
  const on = (k) => sort[k]?.mode !== 'off';
  const own = rules[(mail.from.address || '').toLowerCase()];
  let kind = own || (mail.shop && on('shop') ? 'shop' : mail.kind);
  if (kind !== 'people' && !on(kind)) kind = 'people';
  return kind;
}

// Zerlegt rohe Kopfzeilen in ein Objekt mit kleingeschriebenen Namen.
function parseHeaders(raw) {
  const out = {};
  for (const line of String(raw || '').replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return out;
}

const unsubscribeUrl = (h) => (h['list-unsubscribe'] || '').match(/<(https:\/\/[^>]+)>/i)?.[1] || null;

module.exports = { classify, decide, parseHeaders, unsubscribeUrl };
