// Les réglages propres à G PLAY PRO, et la demande d'image qui en découle.
// SPDX-License-Identifier: AGPL-3.0-only
import { newProfile, save, store } from '../../js/store.js';
import { PRESETS } from '../../js/layouts.js';
import { Screen, SIZES } from '../../js/media/screen.js';

const DEFAULTS = { seen: false, size: 0, fps: 60, rate: 0, kind: 'h264', volume: 100, reserve: 45, show: 'auto', full: true, measures: false, buzz: true, far: {}, road: 'local' };
export const pro = store.pro = { ...DEFAULTS, ...store.pro };

// Sur une image, les commandes vont aux bords : le milieu reste au jeu
const at = (ax, x, ay, y, w, h = w) => ({ ax, x, ay, y, w, h });
PRESETS.ecran = { name: 'Écran', about: 'Le milieu de l’image reste libre', ps: {
  lt: at(0, 58, 0, 36, 100, 58), l1: at(0, 168, 0, 30, 100, 46), rt: at(1, -58, 0, 36, 100, 58), r1: at(1, -168, 0, 30, 100, 46),
  touch: at(0.5, 0, 0, 34, 148, 56), back: at(0.5, -104, 0, 26, 36), start: at(0.5, 104, 0, 26, 36), guide: at(0.5, -32, 1, -26, 40), l3: at(0, 30, 1, -28, 40), r3: at(1, -30, 1, -28, 40),
  dpad: at(0, 82, 0.5, -20, 118), ls: at(0, 164, 1, -76, 126), north: at(1, -86, 0.5, -66, 52), south: at(1, -86, 0.5, 26, 52), west: at(1, -132, 0.5, -20, 52), east: at(1, -40, 0.5, -20, 52), rs: at(1, -164, 1, -76, 126) } };

const stick = () => ({ dead: 0.08, sens: 1, curve: 'lineaire' });
export const makeProfile = (name) => newProfile(name, 'ps', { output: 'ds4', preset: 'ecran', alpha: 0.75, pl: stick(), pr: stick() });
if (!pro.ready) { pro.ready = true; const p = makeProfile('Par défaut'); store.profiles = [p]; store.active = p.id; store.mode = 'console'; save(); }
for (const p of store.profiles) { p.pl ??= stick(); p.pr ??= stick(); if (!PRESETS[p.preset]?.ps) p.preset = 'ecran'; }

/** Ce que cet appareil sait décoder : 'puce', 'processeur' ou null, pour chaque format. */
export const able = { h264: null, h265: null, best: 720 };
export async function measureDevice() {
  const [full, hevc] = await Promise.all([Screen.can('h264', SIZES[1080]), Screen.can('h265', SIZES[1080])]); able.h264 = full; able.h265 = hevc;
  // Sans puce de décodage, le 1080p coûterait trop cher au processeur
  able.best = full === 'puce' ? 1080 : 720; if (pro.kind === 'h265' && !hevc) pro.kind = 'h264';
}

/** L'image demandée à cette console. Une PS4 simple ne dépasse pas 720p et ne connaît pas le HEVC. */
export function viewFor(ps5) {
  const size = Math.min(pro.size || able.best, ps5 ? 1080 : 720), [width, height, rate] = SIZES[size]; return { width, height, fps: pro.fps, rate: pro.rate ? pro.rate * 1000 : Math.round(rate * (pro.fps === 30 ? 0.7 : 1)), kind: ps5 ? pro.kind : 'h264' };
}
export const sayView = (v) => `${v.height}p, ${v.fps} images par seconde`;
