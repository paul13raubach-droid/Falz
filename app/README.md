# Falz

Ein schlichtes E-Mail-Programm für Linux und Windows, für Gmail und alle Anbieter mit IMAP.

## Starten

Du brauchst [Node.js](https://nodejs.org) ab Version 22 (Garuda/Arch: `sudo pacman -S nodejs npm`).

```bash
npm install
npm start
```

Falls Electron unter Linux über die Sandbox klagt, starte mit `npm start -- --no-sandbox` nur zur Fehlersuche, nicht im Alltag.

## Mit Google anmelden

Google verlangt, dass jede App registriert ist. Falz führt dich beim ersten Mal hindurch:

1. In der Google Cloud Console ein Projekt anlegen.
2. Unter „Google Auth Platform“ die App-Angaben ausfüllen, Zielgruppe „Extern“.
3. Unter „Audience“ die App veröffentlichen. Im Testmodus läuft jede Anmeldung nach sieben Tagen ab.
4. Unter „Clients“ einen Client vom Typ „Desktop-App“ erstellen und die JSON-Datei herunterladen.
5. Die Datei in Falz auswählen.

Danach kannst du bis zu 100 Konten anmelden. Google warnt dabei jedes Mal, weil die App nicht geprüft ist. Ein Zugang aus dem „Personal mode“ gilt dagegen nur für das Konto, das ihn angelegt hat.

**Ohne Einrichtung in der App:** Lege die JSON-Datei von Google in diesen Ordner (der Originalname `client_secret_….json` geht auch) und baue die Pakete neu. Beim Bauen steht im Terminal, ob der Zugang gefunden wurde. Dann startet Falz direkt mit dem Login-Knopf. Willst du Falz an andere weitergeben, brauchst du bei Google einen Zugang vom Typ „Extern“ und für mehr als 100 Personen eine Prüfung durch Google.

## Automatisch bauen mit GitHub

`.github/workflows/bauen.yml` baut alle drei Pakete und veröffentlicht sie als Release. Unter „Actions“ „Falz bauen“ wählen und „Run workflow“ klicken. Der Google-Zugang kommt aus dem Repository-Secret `GOOGLE_CLIENT_JSON`. Vor jeder neuen Ausgabe die Version in `package.json` erhöhen.

## Andere Anbieter

„Andere E-Mail-Adresse“ funktioniert mit jedem Postfach, das IMAP und SMTP mit Passwort erlaubt, auch mit eigenen Domains. Die Server findet Falz über eine eingebaute Liste, Thunderbirds Anbieterliste, die Domain selbst oder deren MX-Eintrag. Übertragen wird dabei nur die Domain. Microsoft-Konten gehen noch nicht, weil Microsoft dafür eine eigene Anmeldung verlangt.

## Beispielpostfach

`npm start -- --demo` öffnet Falz mit erfundenen Mails.

## Installierbare Pakete bauen

```bash
npm run build:linux   # AppImage in dist/
npm run build:win     # Falz-Setup.exe in dist/
npm run build:mac     # Falz-Mac.dmg, geht nur auf einem Mac
```

## Tasten

Alle Kürzel stehen unter Einstellungen > Tastenkürzel und lassen sich dort ändern.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `src/mail.js` | IMAP und SMTP |
| `src/sort.js` | Regeln für Persönliches, Newsletter, Benachrichtigungen |
| `src/providers.js` | Server zu einer Mailadresse finden |
| `src/google.js` | Google-Anmeldung |
| `src/outbox.js` | Geplante Mails |
| `src/settings.js`, `src/lock.js`, `src/system.js` | Einstellungen, App-Sperre, Autostart und mailto |
| `src/store.js` | Konten, verschlüsselte Zugangsdaten |
| `src/main.js` | Fenster, Schnittstelle zur Oberfläche |
| `src/demo.js` | Beispielpostfach |
| `renderer/en.js` | Englische Übersetzung |
| `renderer/compose.js`, `settings.js`, `keys.js`, `darken.js` | Editor, Einstellungen, Tastenkürzel, dunkle Mails |
| `renderer/themes.css` | Farben der Designs |
| `renderer/` | Oberfläche |

## Datenschutz

- Zugangsdaten verschlüsselt der Schlüsselbund des Systems. Gibt es keinen, werden sie nicht gespeichert.
- Mails bleiben auf dem Server, Falz legt keine Kopien auf der Festplatte ab. Ein angefangener Entwurf wird lokal und unverschlüsselt gespeichert.
- Geplante Mails liegen bis zum Senden auf diesem Rechner: der Text verschlüsselt, wenn es einen Schlüsselbund gibt, Anhänge als normale Dateien.
- Die App-Sperre schützt das Fenster, nicht die Festplatte.
- Externe Bilder lädt Falz sofort, außer im Spam-Ordner. Unter Einstellungen > Darstellung lässt sich das abschalten. HTML-Mails laufen ohne Skripte in einem abgeschotteten Rahmen.
- Für die Rechtschreibprüfung lädt Electron unter Linux einmalig Wörterbücher von einem Google-Server.
