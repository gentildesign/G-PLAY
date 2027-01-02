// Ce que l'application dit quand la console ne répond pas comme prévu.
// SPDX-License-Identifier: AGPL-3.0-only
export const PATH = (ps5) => (ps5 ? 'Paramètres › Système › Lecture à distance' : 'Paramètres › Paramètres de connexion de lecture à distance');
export const WHY = {
  refus: ['La console refuse la connexion', 'Activez la lecture à distance dans ses paramètres, puis réessayez.'],
  attente: ['La console ne répond pas', 'Vérifiez qu’elle est allumée et sur le même réseau que cet appareil.'], reseau: ['La console ne répond pas', 'Vérifiez qu’elle est allumée et sur le même réseau que cet appareil.'],
  oubliee: ['Association à refaire', 'La console ne reconnaît plus cet appareil. Oubliez-la à l’accueil, puis associez-la de nouveau.'],
  occupee: ['La console est déjà prise', 'Un autre appareil utilise la lecture à distance. Arrêtez-le, puis réessayez.'],
  version: ['Version non reconnue', 'Mettez à jour le logiciel de la console, puis réessayez.'], plantage: ['La lecture à distance s’est arrêtée', 'Redémarrez la console, puis réessayez.'],
  prise: ['Code non donné', 'Réessayez et tapez le code d’accès de votre compte.'], ferme: ['La console a fermé la liaison', 'Elle bloque peut-être la lecture à distance pour ce jeu. Revenez à son accueil, puis réessayez.'],
};
export const PAIR = {
  ecran: (ps5) => `La console n’attend pas d’appareil. Ouvrez ${PATH(ps5)}, puis « Associer un appareil », et laissez cet écran affiché.`, code: () => 'Code refusé. Vérifiez les huit chiffres : la console en donne un nouveau à chaque ouverture.',
  reseau: () => 'La console ne répond pas. Vérifiez qu’elle est allumée et sur le même réseau.', attente: () => 'La console ne répond pas. Vérifiez qu’elle est allumée et sur le même réseau.',
  compte: () => 'Ce compte n’est pas celui qui est ouvert sur la console.', refus: () => 'La console refuse. Activez d’abord la lecture à distance dans ses paramètres.',
};
