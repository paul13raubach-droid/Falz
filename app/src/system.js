// Anbindung an das Betriebssystem: Autostart und Standardprogramm für mailto-Links.
const { app } = require('electron');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const linux = process.platform === 'linux';
const config = () => process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
const data = () => process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share');
const quote = (s) => `"${s.replace(/(["\\`$])/g, '\\$1').replace(/%/g, '%%')}"`;
const command = () => [process.env.APPIMAGE || process.execPath, ...(app.isPackaged ? [] : [app.getAppPath()])].map(quote).join(' ');

function entry(args, extra = '') {
  return `[Desktop Entry]\nType=Application\nName=Falz\nComment=E-Mail-Programm\nExec=${command()} ${args}\nIcon=${path.join(data(), 'icons/falz.png')}\nTerminal=false\nCategories=Network;Email;\nStartupWMClass=falz\n${extra}`;
}
function write(file, text) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
function icon() {
  const target = path.join(data(), 'icons/falz.png');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, fs.readFileSync(path.join(__dirname, '../build/icon.png')));
}
const run = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { timeout: 5000 }, (e, out) => resolve(e ? null : String(out).trim())));

function setAutostart(on) {
  if (!linux) return app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] });
  const file = path.join(config(), 'autostart/falz.desktop');
  if (on) { icon(); write(file, entry('--hidden')); } else fs.rmSync(file, { force: true });
}

async function isDefault() {
  if (!linux) return app.isDefaultProtocolClient('mailto');
  return (await run('xdg-mime', ['query', 'default', 'x-scheme-handler/mailto'])) === 'falz.desktop';
}

async function makeDefault() {
  if (!linux) { app.setAsDefaultProtocolClient('mailto'); return isDefault(); }
  icon();
  write(path.join(data(), 'applications/falz.desktop'), entry('%u', 'MimeType=x-scheme-handler/mailto;\n'));
  await run('update-desktop-database', [path.join(data(), 'applications')]);
  await run('xdg-mime', ['default', 'falz.desktop', 'x-scheme-handler/mailto']);
  return isDefault();
}

function parseMailto(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'mailto:') return null;
    const q = Object.fromEntries([...new URLSearchParams(u.search.replace(/\+/g, '%2B'))].map(([k, v]) => [k.toLowerCase(), v]));
    return { to: [decodeURIComponent(u.pathname), q.to].filter(Boolean).join(', '), cc: q.cc || '', bcc: q.bcc || '', subject: q.subject || '', body: q.body || '' };
  } catch { return null; }
}

module.exports = { setAutostart, isDefault, makeDefault, parseMailto };
