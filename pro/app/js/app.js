// Assemble G PLAY PRO : la liaison de la manette G PLAY, l'image, et les écrans.
// SPDX-License-Identifier: AGPL-3.0-only
import './bridge.js';
import { native } from '../../js/native.js';
import { flush, save, store } from '../../js/store.js';
import { ICONS } from '../../js/icons.js';
import { h } from '../../js/dom.js';
import { finder } from '../../js/finder.js';
import { consoles } from '../../js/consoles.js';
import { ConsoleLink } from '../../js/console/link.js';
import { measureDevice, pro } from './options.js';
import { Game } from './game.js';
import { Home } from './home.js';
import { Pads } from './pads.js';
import { Settings } from './settings.js';

const stage = document.getElementById('stage'), safe = document.getElementById('safe'), line = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
ICONS.screen = line('<path d="M3.500 5.500h17v11h-17zM8.500 20h7"/>'); ICONS.sound = line('<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.500 4.500 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>'); ICONS.plus = line('<path d="M12 5v14M5 12h14"/>');

export const app = { stage, toast, loud: 100 };

function toast(text, kind = '') { const t = h('div.toast' + (kind && '.' + kind), { role: 'status' }, text); stage.querySelector('.toast')?.remove(); stage.append(t); setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3000); }

// ---------------------------------------------------------------- la dernière image, pour l'accueil

const PICTURE = 'g-play-pro.image.';
app.lastPicture = (id) => { try { return id && localStorage.getItem(PICTURE + id); } catch { return null; } };
app.forgetPicture = (id) => { try { localStorage.removeItem(PICTURE + id); } catch { /* stockage refusé */ } };
app.keepPicture = async (canvas, c) => { try { const w = 1280, s = h('canvas', { width: w, height: 720 }); s.getContext('2d').drawImage(canvas, 0, 0, w, 720); localStorage.setItem(PICTURE + c.id, s.toDataURL('image/webp', 0.82)); } catch { /* pas de place : l'accueil garde son fond */ } };

// ---------------------------------------------------------------- liaison

app.link = new ConsoleLink(null, { state: (s, d) => { app.game.state(s, d); if (s === 'on') save(); }, stats: () => app.game.status(), feedback: (f) => app.game.feedback(f), search: () => { if (pro.road !== 'far') consoles.search.ask(); } }, (c) => consoles.search.wake(c));
/** L'adresse à appeler : celle de la maison, ou celle du VPN. */
app.road = (c) => { const k = consoles.use(c), far = pro.road === 'far' && pro.far[k.id]; return far ? { ...k, address: far } : k; };

app.game = new Game(app); app.home = new Home(app); app.settings = new Settings(app);
app.pads = new Pads({ free: () => app.game.open && !app.game.editor && !app.game.root.classList.contains('covered') && !app.settings.open, state: () => { app.game.push(); app.settings.tick(); }, used: () => { if (app.game.open && app.game.hand !== 'pad') app.game.pads('pad'); }, list: () => { if (app.game.open) app.game.pads(app.pads.name ? 'pad' : undefined); if (app.settings.open && app.settings.tab === 'manette') app.settings.draw(); app.home.refresh(); if (app.pads.name !== app.was) { app.was = app.pads.name; toast(app.pads.name ? `${app.pads.name} reliée` : 'Manette débranchée', app.pads.name ? 'ok' : ''); } } });

finder.begin(); consoles.begin(); app.link.net = consoles.net; consoles.net.onnote = (t) => app.link.log(t); consoles.change = finder.change = () => app.home.refresh(); consoles.moved = (c) => { if (app.link.console?.id === c.id && pro.road !== 'far') app.link.console.address = c.address; };

// ---------------------------------------------------------------- appareil

function fit() { const s = getComputedStyle(safe); for (const [k, n] of [['--st', 'Top'], ['--sr', 'Right'], ['--sb', 'Bottom'], ['--sl', 'Left']]) stage.style.setProperty(k, (parseFloat(s['padding' + n]) || 0) + 'px'); if (app.game.open) app.game.surface.layout(); }
addEventListener('resize', fit); native.on('safe', fit);
// Sur un téléphone, le clavier couvre la moitié basse : le champ touché monte au-dessus
addEventListener('focusin', (e) => { const f = e.target, box = f.closest?.('.body, .page'); if (!box || !f.matches('input:not([type=range])') || native.info.platform === 'windows' || innerHeight > 620) return; const t = f.closest('.field, .set') ?? f; box.style.transform = `translateY(${Math.min(0, 16 - t.getBoundingClientRect().top)}px)`; stage.classList.add('typing'); });
addEventListener('focusout', (e) => { const box = e.target.closest?.('.body, .page'); if (box) box.style.transform = ''; stage.classList.remove('typing'); app.home.stale && setTimeout(() => { if (!document.activeElement?.matches('input')) { app.home.stale = false; app.home.refresh(); } }, 200); });
let back = -9999; const goBack = () => { if (app.settings.open) app.settings.hide(); else if (app.game.open) app.game.back(); else if (app.home.step && store.consoles.length) app.home.go(null); else if (native.info.platform === 'windows') return; else if (performance.now() - back < 2000) native.quit(); else { back = performance.now(); toast('Encore une fois pour quitter'); } };
native.on('back', goBack); addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); goBack(); } });
native.on('gone', () => toast('G PLAY PRO s’est arrêté. Relancez-le.'));
// Application cachée : on raccroche au lieu de garder la console occupée ; au retour, un toucher reprend
const hang = () => { flush(); if (native.info.platform !== 'android' || !app.link.transport) return; app.away = app.game.console; app.link.log('application cachée : console libérée'); app.link.close(); };
native.on('hide', hang); document.addEventListener('visibilitychange', () => { if (document.hidden) hang(); else if (app.away) { const c = app.away; app.away = null; if (app.game.open) app.game.play({ ...c, ready: true }); } });
addEventListener('pagehide', () => { flush(); app.link.close(); });

fit(); app.pads.begin(); await measureDevice(); app.home.show(); document.documentElement.classList.add('ready');
// Pour les essais automatiques
window.gplaypro = { app, store, pro, consoles, finder, native };
