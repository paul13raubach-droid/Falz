// Läuft vor jedem Bauen: sucht den Google-Zugang und sagt klar, ob er in die Pakete kommt.
const fs = require('node:fs');
const path = require('node:path');
const { parseClient, isPersonal } = require('../src/google');

const root = path.join(__dirname, '..'), target = path.join(root, 'google-client.json');
if (!fs.existsSync(target)) {
  // Auch den Originalnamen von Google und "google-client.json.json" annehmen.
  const found = fs.readdirSync(root).filter((f) => /^(client_secret.*|google-client.*)\.json$/i.test(f));
  if (found.length > 1) { console.error(`\nMehrere Google-Dateien gefunden: ${found.join(', ')}\nLass nur die richtige im Ordner.\n`); process.exit(1); }
  if (found.length) fs.copyFileSync(path.join(root, found[0]), target);
}
if (!fs.existsSync(target)) {
  console.log(`\nHINWEIS: Kein Google-Zugang gefunden. Nutzer müssen ihn dann selbst einrichten.\nFür den direkten Login lege die JSON-Datei von Google hierhin:\n${target}\n`);
} else {
  let client;
  try { client = parseClient(fs.readFileSync(target, 'utf8')); } catch (e) { console.error(`\ngoogle-client.json ist nicht brauchbar: ${e.message}\n`); process.exit(1); }
  if (isPersonal(client)) { console.error('\nDas ist der alte persönliche Zugang, er gilt nur für ein Konto. Nimm die JSON-Datei aus dem neuen Projekt.\n'); process.exit(1); }
  console.log(`\nGoogle-Zugang gefunden (Projekt ${client.project}). Der Login ist eingebaut.\n`);
}
