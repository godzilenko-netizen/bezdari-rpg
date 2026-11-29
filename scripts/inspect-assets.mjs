import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const outDir = path.join(projectRoot, 'scratch_studio_captures');
fs.mkdirSync(outDir, { recursive: true });

const ALL_SHOTS = [
  { id: 'textures', group: 'textures', pose: 'textures', shot: 'studio_01_textures', cmd: 'window.__BEZDARI_STUDIO__.setTextures()' },
  { id: 'archer_tpose', group: 'skeleton_archer', pose: 'tpose', shot: 'studio_02_skeleton_archer_tpose', cmd: 'window.__BEZDARI_STUDIO__.setModel("skeleton_archer", "tpose")' },
  { id: 'archer_attack', group: 'skeleton_archer', pose: 'attack0', shot: 'studio_03_skeleton_archer_attack', cmd: 'window.__BEZDARI_STUDIO__.setModel("skeleton_archer", "attack0")' },
  { id: 'archer_ragdoll', group: 'skeleton_archer', pose: 'ragdoll', shot: 'studio_04_skeleton_archer_ragdoll', cmd: 'window.__BEZDARI_STUDIO__.setModel("skeleton_archer", "ragdoll")' },
  { id: 'goblin_tpose', group: 'goblin', pose: 'tpose', shot: 'studio_05_goblin_tpose', cmd: 'window.__BEZDARI_STUDIO__.setModel("goblin", "tpose")' },
  { id: 'goblin_attack', group: 'goblin', pose: 'attack1', shot: 'studio_05b_goblin_attack', cmd: 'window.__BEZDARI_STUDIO__.setModel("goblin", "attack1")' },
  { id: 'goblin_ragdoll', group: 'goblin', pose: 'ragdoll', shot: 'studio_06_goblin_ragdoll', cmd: 'window.__BEZDARI_STUDIO__.setModel("goblin", "ragdoll")' },
  { id: 'hero_tpose', group: 'hero', pose: 'tpose', shot: 'studio_07_hero_tpose', cmd: 'window.__BEZDARI_STUDIO__.setModel("wanderer", "tpose", true, false, "t4_str")' },
  { id: 'hero_bloody', group: 'hero', pose: 'idle', shot: 'studio_09_hero_bloody', cmd: 'window.__BEZDARI_STUDIO__.setModel("wanderer", "idle", true, true, "t4_str")' },
  { id: 'hero_ragdoll', group: 'hero', pose: 'ragdoll', shot: 'studio_08_hero_ragdoll', cmd: 'window.__BEZDARI_STUDIO__.setModel("wanderer", "ragdoll", true, true, "t4_str")' },
  { id: 'armor_t4_str', group: 'armor', pose: 'idle', shot: 'studio_10_armor_t4_str', cmd: 'window.__BEZDARI_STUDIO__.setModel("wanderer", "idle", true, false, "t4_str")' },
  { id: 'armor_t5_str', group: 'armor', pose: 'idle', shot: 'studio_11_armor_t5_str', cmd: 'window.__BEZDARI_STUDIO__.setModel("leva_junior", "idle", true, false, "t5_str")' },
  { id: 'armor_t5_dex', group: 'armor', pose: 'idle', shot: 'studio_12_armor_t5_dex', cmd: 'window.__BEZDARI_STUDIO__.setModel("leva_junior", "idle", true, false, "t5_dex")' },
  { id: 'armor_t5_int', group: 'armor', pose: 'idle', shot: 'studio_13_armor_t5_int', cmd: 'window.__BEZDARI_STUDIO__.setModel("leva_junior", "idle", true, false, "t5_int")' },
  { id: 'armor_t5_str_dex', group: 'armor', pose: 'idle', shot: 'studio_14_armor_t5_str_dex', cmd: 'window.__BEZDARI_STUDIO__.setModel("leva_junior", "idle", true, false, "t5_str_dex")' },
  { id: 'armor_t5_dex_int', group: 'armor', pose: 'idle', shot: 'studio_15_armor_t5_dex_int', cmd: 'window.__BEZDARI_STUDIO__.setModel("leva_junior", "idle", true, false, "t5_dex_int")' },
  { id: 'armor_t5_str_int', group: 'armor', pose: 'idle', shot: 'studio_16_armor_t5_str_int', cmd: 'window.__BEZDARI_STUDIO__.setModel("leva_junior", "idle", true, false, "t5_str_int")' },
];

const GROUP_ALIASES = {
  archer: 'skeleton_archer',
  skeleton: 'skeleton_archer',
  wanderer: 'hero',
  leva: 'hero',
};

const argv = process.argv.slice(2);
if (argv.includes('--list') || argv.includes('-l')) {
  console.log('[LookDev Studio] Available --only filters (groups or shot IDs):');
  const groups = [...new Set(ALL_SHOTS.map((s) => s.group))];
  console.log('  Groups:', groups.join(', '));
  console.log('  Shots: ', ALL_SHOTS.map((s) => s.id).join(', '));
  process.exit(0);
}

const getArgValue = (flag) => {
  const eq = argv.find((a) => a.startsWith(flag + '='));
  if (eq) return eq.slice(flag.length + 1);
  const idx = argv.indexOf(flag);
  if (idx !== -1 && argv[idx + 1] && !argv[idx + 1].startsWith('-')) return argv[idx + 1];
  return null;
};

const onlyRaw = getArgValue('--only');
const poseRaw = getArgValue('--pose');

let selectedShots = ALL_SHOTS;
if (onlyRaw) {
  const tokens = onlyRaw
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .map((t) => GROUP_ALIASES[t] ?? t);
  selectedShots = selectedShots.filter(
    (s) => tokens.includes(s.group) || tokens.includes(s.id) || tokens.includes(s.shot),
  );
}
if (poseRaw) {
  const poses = poseRaw
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  selectedShots = selectedShots.filter((s) => poses.includes(s.pose));
}

if (selectedShots.length === 0) {
  console.error('[LookDev Studio] No shots matched filter:', { only: onlyRaw, pose: poseRaw });
  console.error('Run with --list to see valid groups and shot IDs.');
  process.exit(1);
}

const runnerScriptPath = path.join(outDir, '_electron_studio_runner.cjs');
const runnerCode = `
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const projectRoot = ${JSON.stringify(projectRoot)};
const outDir = ${JSON.stringify(outDir)};
const selectedShots = ${JSON.stringify(selectedShots)};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { filter: ${JSON.stringify({ only: onlyRaw, pose: poseRaw })}, shots: [], telemetry: {}, consoleErrors: [], error: null };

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
      await wait(160);
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(outDir, name + '.png'), img.toPNG());
      report.shots.push(name);
    };

    const indexUrl = 'file:///' + path.join(projectRoot, 'dist', 'index.html').replace(/\\\\/g, '/') + '?studio=1';
    await win.loadURL(indexUrl);
    await wait(600);

    for (const item of selectedShots) {
      report.telemetry[item.id] = await js(item.cmd);
      await shot(item.shot);
    }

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
