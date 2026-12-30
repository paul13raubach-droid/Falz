// "Mit Google anmelden": OAuth 2.0 mit PKCE im normalen Browser, Rückkehr über 127.0.0.1.
const http = require('node:http');
const crypto = require('node:crypto');

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const b64 = (b) => b.toString('base64url');

function parseClient(json) {
  const c = JSON.parse(json);
  const d = c.installed;
  if (!d?.client_id) throw new Error(c.web ? 'Das ist ein Web-Zugang. Bitte lege ihn bei Google als „Desktop-App“ an.' : 'In dieser Datei steckt kein Google-Zugang.');
  return { id: d.client_id, secret: d.client_secret || '', project: d.project_id || '' };
}

async function token(params) {
  const res = await fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams(params), signal: AbortSignal.timeout(15000) });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error === 'invalid_grant' ? 'Die Google-Anmeldung ist abgelaufen. Bitte melde dich neu an.' : `Google meldet: ${data.error_description || data.error}`);
    err.expired = data.error === 'invalid_grant';
    throw err;
  }
  return data;
}

let cancel = null;

function signIn(client, openBrowser) {
  cancel?.();
  const verifier = b64(crypto.randomBytes(48)), state = b64(crypto.randomBytes(24));
  return new Promise((resolve, reject) => {
    let redirect;
    const done = (fn, v) => { clearTimeout(timer); server.close(); cancel = null; fn(v); };
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== '/' || url.searchParams.get('state') !== state) { res.writeHead(404).end(); return; }
      const code = url.searchParams.get('code');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' });
      res.end(`<!doctype html><title>Falz</title><body style="font:18px system-ui;display:grid;place-items:center;height:90vh">${code ? 'Fertig. Du kannst dieses Fenster schließen und zu Falz zurückgehen.' : 'Die Anmeldung wurde abgebrochen.'}`);
      if (!code) return done(reject, new Error('Die Anmeldung bei Google wurde abgebrochen.'));
      try {
        const t = await token({ client_id: client.id, client_secret: client.secret, code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect });
        const { email, name } = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url'));
        if (!t.refresh_token) throw new Error('Google hat keinen dauerhaften Zugang erteilt. Bitte versuche es noch einmal.');
        if (!String(t.scope).includes('https://mail.google.com/')) throw new Error('Falz braucht die Erlaubnis für Gmail. Bitte setze bei Google das Häkchen.');
        done(resolve, { email, name: name || '', refreshToken: t.refresh_token });
      } catch (e) { done(reject, e); }
    });
    const timer = setTimeout(() => done(reject, new Error('Die Anmeldung hat zu lange gedauert. Bitte versuche es noch einmal.')), 5 * 60000);
    cancel = () => done(reject, new Error('Abgebrochen'));
    server.on('error', (e) => done(reject, e));
    server.listen(0, '127.0.0.1', () => {
      redirect = `http://127.0.0.1:${server.address().port}/`;
      openBrowser('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
        client_id: client.id, redirect_uri: redirect, response_type: 'code', scope: 'openid email profile https://mail.google.com/',
        code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256',
        state, access_type: 'offline', prompt: 'consent select_account',
      }));
    });
  });
}

// Hält das Zugriffstoken frisch (Google-Token gelten etwa eine Stunde).
function tokenSource(client, refreshToken) {
  let current = null, until = 0;
  return async () => {
    if (!current || Date.now() > until) {
      const t = await token({ client_id: client.id, client_secret: client.secret, refresh_token: refreshToken, grant_type: 'refresh_token' });
      current = t.access_token;
      until = Date.now() + (t.expires_in - 120) * 1000;
    }
    return current;
  };
}

// Gmail-Server. App-Passwörter bleiben als Ausweg, falls Google den eigenen Zugang ablehnt.
const SERVERS = {
  imap: { host: 'imap.gmail.com', port: 993, secure: true },
  smtp: { host: 'smtp.gmail.com', port: 465, secure: true },
};

// Persönliche Zugänge heißen bei Google von sich aus personal-mode-app. Ältere Einträge kennen ihr Projekt nicht und waren immer persönlich.
const isPersonal = (c) => !c?.project || /^personal-mode-app/.test(c.project);

module.exports = { isPersonal, SERVERS, cancel: () => cancel?.(), parseClient, signIn, tokenSource };
