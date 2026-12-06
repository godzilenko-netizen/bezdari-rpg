import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

/**
 * Generates a crisp 64x64 32-bit Windows .ico file depicting a glowing
 * Gothic Valheim/Diablo rune emblem on dark forged iron.
 */
function buildGothicIconBuffer() {
  const size = 64;
  const xorBytes = size * size * 4;
  const andRowBytes = Math.ceil(size / 32) * 4;
  const andBytes = andRowBytes * size;
  const dibHeaderSize = 40;
  const imageSize = dibHeaderSize + xorBytes + andBytes;

  const buf = Buffer.alloc(6 + 16 + imageSize);

  // ICONDIR header
  buf.writeUInt16LE(0, 0); // Reserved
  buf.writeUInt16LE(1, 2); // Type 1 = ICO
  buf.writeUInt16LE(1, 4); // Count = 1

  // ICONDIRENTRY
  buf.writeUInt8(size, 6);
  buf.writeUInt8(size, 7);
  buf.writeUInt8(0, 8);
  buf.writeUInt8(0, 9);
  buf.writeUInt16LE(1, 10); // Color planes
  buf.writeUInt16LE(32, 12); // 32 bpp
  buf.writeUInt32LE(imageSize, 14);
  buf.writeUInt32LE(22, 18); // Offset

  // BITMAPINFOHEADER
  let o = 22;
  buf.writeUInt32LE(dibHeaderSize, o);
  buf.writeInt32LE(size, o + 4);
  buf.writeInt32LE(size * 2, o + 8); // Combined height of XOR + AND
  buf.writeUInt16LE(1, o + 12);
  buf.writeUInt16LE(32, o + 14);
  buf.writeUInt32LE(0, o + 16);
  buf.writeUInt32LE(xorBytes + andBytes, o + 20);
  o += dibHeaderSize;

  // Bottom-up BGRA pixels
  for (let y = 0; y < size; y++) {
    const py = size - 1 - y;
    for (let x = 0; x < size; x++) {
      const dx = x - 31.5;
      const dy = py - 31.5;
      const dist = Math.hypot(dx, dy);

      let r = 18;
      let g = 21;
      let b = 29;
      let a = 255;

      if (dist > 30.5) {
        a = 0;
      } else if (dist > 27.5) {
        // Aged bronze octagonal-feel border
        r = 186;
        g = 132;
        b = 64;
      } else {
        // Glowing Gothic B-Rune / Sword silhouette in center
        const cx = Math.abs(x - 32);
        const onBlade = cx <= 2 && py >= 10 && py <= 53;
        const onGuard = Math.abs(py - 22) <= 2 && cx <= 12;
        const onRuneDiamond = Math.abs(cx + Math.abs(py - 36) - 11) <= 2.1 && py >= 24 && py <= 48;

        if (onBlade || onGuard || onRuneDiamond) {
          r = 255;
          g = 158;
          b = 58;
        } else {
          const glow = Math.max(0, 1 - dist / 24);
          r = Math.round(18 + glow * 44);
          g = Math.round(21 + glow * 24);
          b = Math.round(30 + glow * 16);
        }
      }

      buf[o] = b;
      buf[o + 1] = g;
      buf[o + 2] = r;
      buf[o + 3] = a;
      o += 4;
    }
  }

  return buf;
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

console.log('[PackageExe] 1/4 Generating Gothic .ico emblem...');
const desktopDir = path.join(projectRoot, 'desktop');
fs.mkdirSync(desktopDir, { recursive: true });
const icoPath = path.join(desktopDir, 'bezdari.ico');
fs.writeFileSync(icoPath, buildGothicIconBuffer());

console.log('[PackageExe] 2/4 Assembling standalone Electron runtime in release/BezdariRPG...');
const electronDist = path.join(projectRoot, 'node_modules', 'electron', 'dist');
if (!fs.existsSync(path.join(electronDist, 'electron.exe'))) {
  throw new Error('Electron runtime binary not found in node_modules/electron/dist/electron.exe');
}

const outAppDir = path.join(projectRoot, 'release', 'BezdariRPG');
if (fs.existsSync(outAppDir)) {
  fs.rmSync(outAppDir, { recursive: true, force: true });
}
copyDirRecursive(electronDist, outAppDir);

// Rename electron.exe -> BezdariRPG.exe inside standalone distribution
fs.renameSync(path.join(outAppDir, 'electron.exe'), path.join(outAppDir, 'BezdariRPG.exe'));

// Remove default_app.asar and populate resources/app
const defaultAsar = path.join(outAppDir, 'resources', 'default_app.asar');
if (fs.existsSync(defaultAsar)) {
  fs.rmSync(defaultAsar, { force: true });
}

const resourcesApp = path.join(outAppDir, 'resources', 'app');
fs.mkdirSync(path.join(resourcesApp, 'desktop'), { recursive: true });
copyDirRecursive(path.join(projectRoot, 'dist'), path.join(resourcesApp, 'dist'));
fs.copyFileSync(
  path.join(desktopDir, 'electron-main.cjs'),
  path.join(resourcesApp, 'desktop', 'electron-main.cjs')
);
fs.copyFileSync(
  path.join(desktopDir, 'preload.cjs'),
  path.join(resourcesApp, 'desktop', 'preload.cjs')
);
fs.copyFileSync(icoPath, path.join(resourcesApp, 'desktop', 'bezdari.ico'));

fs.writeFileSync(
  path.join(resourcesApp, 'package.json'),
  JSON.stringify(
    {
      name: 'bezdari-rpg',
      productName: 'Bezdari RPG',
      version: '0.0.4',
      main: 'desktop/electron-main.cjs',
    },
    null,
    2
  ),
  'utf8'
);

console.log('[PackageExe] 3/4 Compiling root launcher BezdariRPG.exe via Windows csc.exe...');
const cscPath = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
const rootLauncherExe = path.join(projectRoot, 'BezdariRPG.exe');

if (fs.existsSync(cscPath)) {
  const csSource = `
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

static class BezdariLauncher {
    [STAThread]
    static int Main(string[] args) {
        try {
            string rootDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
            string targetExe = Path.Combine(rootDir, "release", "BezdariRPG", "BezdariRPG.exe");
            if (!File.Exists(targetExe)) {
                MessageBox.Show("Не найден игровой клиент: " + targetExe, "Bezdari RPG", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
            ProcessStartInfo psi = new ProcessStartInfo(targetExe);
            psi.WorkingDirectory = Path.GetDirectoryName(targetExe);
            psi.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
            psi.EnvironmentVariables["BEZDARI_ROOT"] = rootDir;
            psi.UseShellExecute = false;
            Process.Start(psi);
            return 0;
        } catch (Exception ex) {
            MessageBox.Show("Ошибка запуска Bezdari RPG:\\n" + ex.Message, "Bezdari RPG", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
`;
  const tempCs = path.join(desktopDir, 'Launcher.cs');
  fs.writeFileSync(tempCs, csSource, 'utf8');

  execFileSync(
    cscPath,
    [
      '/nologo',
      '/optimize+',
      '/target:winexe',
      `/win32icon:${icoPath}`,
      `/out:${rootLauncherExe}`,
      '/r:System.Windows.Forms.dll',
      tempCs,
    ],
    { stdio: 'inherit' }
  );
  fs.rmSync(tempCs, { force: true });
} else {
  throw new Error(`Expected C# compiler not found at ${cscPath}`);
}

console.log('[PackageExe] 4/4 Packaging complete!');
console.log(` -> Root EXE:       ${rootLauncherExe}`);
console.log(` -> Standalone EXE: ${path.join(outAppDir, 'BezdariRPG.exe')}`);
