import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const outDir = path.join(projectRoot, 'scratch_studio_captures');
fs.mkdirSync(outDir, { recursive: true });

const runnerScriptPath = path.join(outDir, '_electron_studio_runner.cjs');
const runnerCode = `
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const projectRoot = ${JSON.stringify(projectRoot)};
const outDir = ${JSON.stringify(outDir)};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { shots: [], telemetry: {}, consoleErrors: [], error: null };

app.whenReady().then(async () => {
  try {
    const win = new BrowserWindow({
      width: 1520,
      height: 920,
      show: true,
      backgroundColor: '#d8dee6',
      webPreferences: {
        contextIsolation: false,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });
    win.webContents.on('console-message', (_e, level, msg) => {
      if (level >= 2) report.consoleErrors.push('[L' + level + '] ' + msg);
    });
    const js = (code) => win.webContents.executeJavaScript(code);
    const shot = async (name) => {
      await wait(180);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(outDir, name + '.png'), img.toPNG());
      report.shots.push(name);
    };

    const indexUrl = 'file:///' + path.join(projectRoot, 'dist', 'index.html').replace(/\\\\/g, '/') + '?studio=1';
    await win.loadURL(indexUrl);
    await wait(700);

    // 1. Texture Atlas Contact Sheet
    report.telemetry.textures = await js('window.__BEZDARI_STUDIO__.setTextures()');
    await shot('studio_01_textures');

    // 2. Skeleton Archer: T-Pose, Bow Aim Attack, Death Ragdoll
    report.telemetry.archer_tpose = await js('window.__BEZDARI_STUDIO__.setModel("skeleton_archer", "tpose")');
    await shot('studio_02_skeleton_archer_tpose');

    report.telemetry.archer_attack = await js('window.__BEZDARI_STUDIO__.setModel("skeleton_archer", "attack0")');
    await shot('studio_03_skeleton_archer_attack');

    report.telemetry.archer_ragdoll = await js('window.__BEZDARI_STUDIO__.setModel("skeleton_archer", "ragdoll")');
    await shot('studio_04_skeleton_archer_ragdoll');

    // 3. Goblin: 6-Angle T-Pose, Attack Animation & Death Ragdoll
    report.telemetry.goblin_tpose = await js('window.__BEZDARI_STUDIO__.setModel("goblin", "tpose")');
    await shot('studio_05_goblin_tpose');

    report.telemetry.goblin_attack = await js('window.__BEZDARI_STUDIO__.setModel("goblin", "attack1")');
    await shot('studio_05b_goblin_attack');

    report.telemetry.goblin_ragdoll = await js('window.__BEZDARI_STUDIO__.setModel("goblin", "ragdoll")');
    await shot('studio_06_goblin_ragdoll');

    // 4. Hero (Wanderer with Sword): T-Pose, Bloody Weapon & Armor Close-Up, Death Ragdoll
    report.telemetry.hero_tpose = await js('window.__BEZDARI_STUDIO__.setModel("wanderer", "tpose", true, false)');
    await shot('studio_07_hero_tpose');

    report.telemetry.hero_bloody = await js('window.__BEZDARI_STUDIO__.setModel("wanderer", "idle", true, true)');
    await shot('studio_09_hero_bloody');

    report.telemetry.hero_ragdoll = await js('window.__BEZDARI_STUDIO__.setModel("wanderer", "ragdoll", true, true)');
    await shot('studio_08_hero_ragdoll');

    fs.writeFileSync(path.join(outDir, 'studio-report.json'), JSON.stringify(report, null, 2), 'utf8');
  } catch (err) {
    report.error = String(err && err.stack ? err.stack : err);
    fs.writeFileSync(path.join(outDir, 'studio-report.json'), JSON.stringify(report, null, 2), 'utf8');
  } finally {
    app.quit();
  }
});
`;

fs.writeFileSync(runnerScriptPath, runnerCode, 'utf8');

const electronExe = path.join(projectRoot, 'node_modules', 'electron', 'dist', 'electron.exe');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

console.log('[LookDev Studio] Launching Electron Asset Inspection Studio...');
const res = spawnSync(electronExe, [runnerScriptPath], { env, stdio: 'inherit' });
if (res.status !== 0) {
  console.error('[LookDev Studio] Electron exited with code', res.status);
  process.exit(res.status ?? 1);
}

const reportJson = fs.readFileSync(path.join(outDir, 'studio-report.json'), 'utf8');
console.log('[LookDev Studio] Captures saved in:', outDir);
console.log(reportJson);
