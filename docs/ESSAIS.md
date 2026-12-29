# Essais faits et à faire

État au 29 décembre 2026, G PLAY 1.1.1 sur le PC et APK 1.0.5.

## Fait, sur ce PC

Le vrai récepteur et le vrai pilote ont servi à tous ces essais. Les commandes sont relues par XInput, comme le fait un jeu. Le téléphone est simulé : la page de la manette tourne dans Chrome avec un écran tactile.

| Sujet | Résultat |
|---|---|
| Toutes les commandes Xbox et PlayStation, une à une et ensemble (5 doigts) | Bon |
| Manette Xbox 360 et DualShock 4 vues par Windows, vibrations en retour | Bon |
| Délai de la page jusqu'au jeu, sans la radio | Environ 0,5 ms (mesuré à ± 0,5 ms près) |
| Pertes de paquets, désordre, coupure, reprise | Aucun appui perdu, tout est relâché à la coupure |
| Endurance : 50 s, 97 700 états envoyés, 233 branchements en cours de jeu | 397 appuis vus sur 397, mémoire stable (36,5 puis 36,8 Mo) |
| Quatre joueurs, cinquième prévenu, téléphone remplacé | Bon |
| Déplacer et agrandir les boutons, calibrage, profils, outil de test, reconnexion | Bon |
| Écrans de 640 × 360 à 1180 × 820 | Bon |
| Page en mode application, avec un pont Android ou iPhone simulé | Bon |
| Câble de l'iPhone, avec un faux service Apple | Bon |
| Jeux web, dans un vrai Chrome au premier plan : touches, clics, souris au joystick, souris gardée dans la fenêtre | Bon |
| Chrome voit la vraie manette (Xbox 360 et DualShock 4), joysticks et gâchettes progressifs | Bon |
| LIPAPU dans un vrai Chrome, geste doux du joystick (35 %) sans aucun bouton | Bon depuis la 1.1.1. Avant, Chrome cachait la manette au jeu |
| Mode clavier : changement de fenêtre, téléphone perdu, deux téléphones, choix des touches | Bon, aucune touche ne reste enfoncée |
| Installateur : installation, mise à jour, retrait, dans un dossier d'essai | Bon |

## Fait par GitHub, sur téléphones simulés

L'APK 1.0.5 a été installé sur deux téléphones Android simulés (Android 12 et Android 14), reliés à un faux PC : ouverture par le lien du PC, liaison dans les deux sens, bouton A, joystick progressif et retour au centre, vibration, plein écran avec encoche, sortie et retour dans l'application. Tout est bon. Sur la version précédente, la connexion avait échoué une fois sur Android 12, sans cause prouvée ; l'application essaie depuis deux chemins réseau.

## Pas encore fait

- **Application iPhone : le code est écrit, il n'a jamais été compilé.** Voir [Construire](CONSTRUIRE.md).
- **Un vrai téléphone en Wi-Fi et par câble.** En Bluetooth, un téléphone Android a joué à GTA V : les appuis arrivent, avec 49 ms d'aller-retour relevés une fois.
- **Edge.** Un premier essai était bon, sauf un relâchement de touche manqué au tout premier appui. Les suivants ont échoué, car les touches n'allaient pas dans la page : aucun clic n'y avait été fait. L'essai clique maintenant d'abord, mais il reste à relancer. Firefox n'a pas été essayé.
- Un vrai jeu web, joué du début à la fin.
- L'essai à quatre joueurs avec la version 1.1.1 : une manette occupait déjà une place. Il était bon avec la 1.0.0.
- La règle du pare-feu, qui demande l'accord de Windows.
- Une partie de plusieurs heures.
- Windows 10. Les essais ont été faits sous Windows 11.

## Pour essayer avec un vrai téléphone

1. Ouvrir G PLAY sur le PC, autoriser le pare-feu, scanner le code.
2. Page Test du PC : presser chaque bouton et regarder la manette s'allumer.
3. Noter le délai et les pertes affichés pour chaque chemin.
4. Lancer un jeu de course (gâchettes), un jeu d'action (joysticks) et un jeu de combat (appuis rapides).
5. Éteindre puis rallumer l'écran, et sortir puis revenir dans le Wi-Fi : la manette doit reprendre seule.
