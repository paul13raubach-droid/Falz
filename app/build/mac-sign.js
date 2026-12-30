// Ohne Apple-Zertifikat: Falz bekommt eine lokale Signatur. Ohne sie startet macOS die App auf Apple-Chips gar nicht.
const { execFileSync } = require('node:child_process');
const path = require('node:path');

module.exports = async ({ electronPlatformName, arch, appOutDir, packager }) => {
  if (electronPlatformName !== 'darwin' || process.platform !== 'darwin' || arch !== 4) return; // 4: fertige Universal-App
  const app = path.join(appOutDir, `${packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
};
