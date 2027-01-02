// Préférences, configurations et ordinateurs connus, gardés sur le téléphone.
import { native } from './native.js';

const KEY = 'g-play.v1';
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export const stickDefaults = () => ({ dead: 0.06, sens: 1, curve: 'lineaire', reach: 1, float: false });
export const newProfile = (name, pad = 'xbox', more = {}) => ({ id: hex(crypto.getRandomValues(new Uint8Array(4))), name, pad, output: 'xbox', preset: 'fidele', size: 1, alpha: 1, moves: {}, ls: stickDefaults(), rs: stickDefaults(), trigger: 'progressif', ...more });

const fresh = () => {
  const p = newProfile('Par défaut');
  return { key: hex(crypto.getRandomValues(new Uint8Array(16))), chosen: false, profiles: [p], active: p.id, haptic: true, hapticPower: 2, rumble: 100, stats: true, auto: true, pcs: [], last: null, name: '', mode: 'pc', consoles: [], last_console: null, account: '', psn: '' };
};

function load() {
  try {
    const s = JSON.parse((native.info.vault ? null : localStorage.getItem(KEY)) ?? native.info.saved ?? null);
    if (s && s.key?.length === 32 && s.profiles?.length) {
      const base = fresh(); delete base.profiles; delete base.active; delete base.key;
      s.profiles = s.profiles.map((p) => ({ ...newProfile(p.name, p.pad), ...p, ls: { ...stickDefaults(), ...p.ls }, rs: { ...stickDefaults(), ...p.rs } }));
      return { ...base, ...s };
    }
  } catch { /* fichier abîmé ou stockage refusé : on repart à neuf */ }
  return fresh();
}

export const store = load();
let timer = 0;
export function save() { clearTimeout(timer); timer = setTimeout(flush, 150); }
export function flush() { clearTimeout(timer); const text = JSON.stringify(store); native.keep(text); if (native.info.vault) return; try { localStorage.setItem(KEY, text); } catch { /* navigation privée */ } }
export const profile = () => store.profiles.find((p) => p.id === store.active) ?? store.profiles[0];
export const keyBytes = () => Uint8Array.from(store.key.match(/../g), (x) => parseInt(x, 16));

/** Retient un PC pour s'y reconnecter tout seul. */
export function rememberPc(pc) { store.pcs = [pc, ...store.pcs.filter((x) => x.pc !== pc.pc)].slice(0, 6); store.last = pc; save(); }
