// Les commandes de chaque manette et leurs dispositions.
// Positions en points, comptées depuis un bord : ax/ay = 0 (gauche, haut), 0.5 (milieu), 1 (droite, bas).
// Un écran plus large écarte donc les mains sans rien déformer.
const at = (ax, x, ay, y, w, h = w) => ({ ax, x, ay, y, w, h });

/** Nom, genre et bit de chaque commande. Pour une nouvelle manette : ajouter une entrée à PADS. */
const round = (id, bit, name, more) => ({ id, kind: 'button', bit, name, ...more });
const common = {
  ls: { id: 'ls', kind: 'stick', side: 'l', name: 'Joystick gauche' },
  rs: { id: 'rs', kind: 'stick', side: 'r', name: 'Joystick droit' },
  dpad: { id: 'dpad', kind: 'dpad', name: 'Croix directionnelle' },
};

export const PADS = {
  xbox: {
    name: 'Xbox', code: 0,
    controls: [
      { id: 'lt', kind: 'trigger', side: 'l', name: 'Gâchette LT', label: 'LT' }, { id: 'rt', kind: 'trigger', side: 'r', name: 'Gâchette RT', label: 'RT' },
      round('l1', 'l1', 'Bouton LB', { label: 'LB', shape: 'bumper' }), round('r1', 'r1', 'Bouton RB', { label: 'RB', shape: 'bumper' }),
      common.ls, common.dpad, common.rs,
      round('north', 'north', 'Bouton Y', { label: 'Y', group: 'face', color: '#f3c33c' }), round('west', 'west', 'Bouton X', { label: 'X', group: 'face', color: '#4b9bff' }),
      round('east', 'east', 'Bouton B', { label: 'B', group: 'face', color: '#ff5a4f' }), round('south', 'south', 'Bouton A', { label: 'A', group: 'face', color: '#6fd34d' }),
      round('back', 'back', 'Bouton View', { icon: 'view', shape: 'small' }), round('guide', 'guide', 'Bouton Xbox', { icon: 'guide', shape: 'guide' }), round('start', 'start', 'Bouton Menu', { icon: 'menu', shape: 'small' }),
      round('l3', 'l3', 'Clic du joystick gauche', { label: 'L3', shape: 'mini' }), round('r3', 'r3', 'Clic du joystick droit', { label: 'R3', shape: 'mini' }),
    ],
  },
  ps: {
    name: 'PlayStation', code: 1,
    controls: [
      { id: 'lt', kind: 'trigger', side: 'l', name: 'Gâchette L2', label: 'L2' }, { id: 'rt', kind: 'trigger', side: 'r', name: 'Gâchette R2', label: 'R2' },
      round('l1', 'l1', 'Bouton L1', { label: 'L1', shape: 'bumper' }), round('r1', 'r1', 'Bouton R1', { label: 'R1', shape: 'bumper' }),
      { id: 'touch', kind: 'touchpad', name: 'Pavé tactile' },
      common.dpad, common.ls, common.rs,
      round('north', 'north', 'Triangle', { icon: 'triangle', group: 'face', color: '#7fd6c2' }), round('west', 'west', 'Carré', { icon: 'square', group: 'face', color: '#e59ac8' }),
      round('east', 'east', 'Rond', { icon: 'circle', group: 'face', color: '#f07c7c' }), round('south', 'south', 'Croix', { icon: 'cross', group: 'face', color: '#8fb2f5' }),
      round('back', 'back', 'Bouton Create', { icon: 'create', shape: 'pill' }), round('start', 'start', 'Bouton Options', { icon: 'menu', shape: 'pill' }), round('guide', 'guide', 'Bouton PS', { icon: 'guide', shape: 'guide' }),
      round('l3', 'l3', 'Clic du joystick gauche', { label: 'L3', shape: 'mini' }), round('r3', 'r3', 'Clic du joystick droit', { label: 'R3', shape: 'mini' }),
    ],
  },
};

const face = (ax, x, ay, y, gap, size) => ({ north: at(ax, x, ay, y - gap, size), south: at(ax, x, ay, y + gap, size), west: at(ax, x - gap, ay, y, size), east: at(ax, x + gap, ay, y, size) });
const corners = { l3: at(0, 38, 1, -34, 42), r3: at(1, -38, 1, -34, 42) };
const shoulders = { lt: at(0, 66, 0, 50, 104, 84), l1: at(0, 178, 0, 32, 104, 48), rt: at(1, -66, 0, 50, 104, 84), r1: at(1, -178, 0, 32, 104, 48) };
const xboxCentre = { back: at(0.5, -52, 0, 118, 36), guide: at(0.5, 0, 0, 48, 56), start: at(0.5, 52, 0, 118, 36) };
const psCentre = { touch: at(0.5, 0, 0, 66, 196, 104), back: at(0.5, -121, 0, 34, 24, 40), start: at(0.5, 121, 0, 34, 24, 40), guide: at(0.5, 0, 0.5, 22, 46) };

/** Dispositions prêtes à l'emploi. */
export const PRESETS = {
  fidele: {
    name: 'Fidèle', about: 'Chaque commande à sa vraie place',
    xbox: { ...shoulders, ...xboxCentre, ...corners, ls: at(0, 106, 0.5, 16, 132), dpad: at(0, 236, 1, -78, 118), ...face(1, -108, 0.5, 14, 47, 56), rs: at(1, -236, 1, -78, 124) },
    ps: { ...shoulders, ...psCentre, ...corners, dpad: at(0, 106, 0.5, 12, 128), ls: at(0, 246, 1, -76, 124), ...face(1, -108, 0.5, 12, 47, 56), rs: at(1, -246, 1, -76, 124) },
  },
  confort: {
    name: 'Confort', about: 'Joystick et boutons sous les pouces',
    xbox: { ...shoulders, ...xboxCentre, ...corners, ls: at(0, 116, 1, -114, 150), dpad: at(0, 258, 1, -66, 104), ...face(1, -114, 1, -118, 48, 58), rs: at(1, -264, 1, -72, 124) },
    ps: { ...shoulders, ...psCentre, ...corners, ls: at(0, 116, 1, -114, 150), dpad: at(0, 258, 1, -66, 104), ...face(1, -114, 1, -118, 48, 58), rs: at(1, -264, 1, -72, 124) },
  },
  course: {
    name: 'Course', about: 'Grandes gâchettes, direction à gauche',
    xbox: { ...shoulders, ...xboxCentre, ...corners, lt: at(0, 76, 0, 66, 126, 118), rt: at(1, -76, 0, 66, 126, 118), l1: at(0, 200, 0, 32, 100, 48), r1: at(1, -200, 0, 32, 100, 48), ls: at(0, 116, 1, -106, 150), dpad: at(0, 256, 1, -62, 96), ...face(1, -108, 1, -106, 43, 50), rs: at(1, -250, 1, -66, 108) },
    ps: { ...shoulders, ...psCentre, ...corners, lt: at(0, 76, 0, 66, 126, 118), rt: at(1, -76, 0, 66, 126, 118), l1: at(0, 196, 0, 32, 92, 48), r1: at(1, -196, 0, 32, 92, 48), ls: at(0, 116, 1, -106, 150), dpad: at(0, 256, 1, -62, 96), ...face(1, -108, 1, -106, 43, 50), rs: at(1, -250, 1, -66, 108) },
  },
};

/** Taille d'un point : la même manette tient sur un petit téléphone et ne devient pas géante sur une tablette. */
export const unit = (w, h) => Math.max(0.72, Math.min(1.32, h / 366, w / 760));

/** Rectangle de chaque commande, en pixels, réglages du joueur compris. */
export function place(pad, profile, w, h) {
  const u = unit(w, h), preset = PRESETS[profile.preset] ?? PRESETS.fidele, moves = profile.moves?.[pad] ?? {}, out = {};
  for (const c of PADS[pad].controls) {
    const b = preset[pad][c.id], m = moves[c.id] ?? {}, k = u * (profile.size ?? 1) * (m.size ?? 1);
    const cw = b.w * k, ch = b.h * k;
    let x = b.ax * w + (b.x + (m.x ?? 0)) * u, y = b.ay * h + (b.y + (m.y ?? 0)) * u;
    // Rien ne sort de l'écran, même après un changement de téléphone
    x = Math.max(cw / 2, Math.min(w - cw / 2, x)); y = Math.max(ch / 2, Math.min(h - ch / 2, y));
    out[c.id] = { x, y, w: cw, h: ch, r: Math.min(cw, ch) / 2, alpha: (profile.alpha ?? 1) * (m.alpha ?? 1), hidden: !!m.hidden };
  }
  return out;
}
