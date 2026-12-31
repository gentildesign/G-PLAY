# Limites connues

Ces limites viennent de Windows, d'Apple ou du pilote. G PLAY ne les cache pas et propose à chaque fois un autre chemin.

## Windows

- **Quatre manettes XInput au plus.** Windows n'a que quatre places, toutes marques confondues. Un cinquième téléphone est prévenu qu'il n'a pas de place.
- **Le bouton central ouvre la Game Bar.** Tant qu'elle est ouverte, Windows lui réserve toutes les manettes et le jeu ne reçoit plus rien. C'est aussi le cas avec une vraie manette. On peut couper ce bouton dans les réglages de G PLAY.
- **Le menu Démarrer ouvert semble faire de même.** Constaté sous Windows 11 : les essais échouent tant qu'il est ouvert et passent une fois fermé.
- **La manette virtuelle repose sur ViGEmBus.** Ce pilote est signé et marche sous Windows 10 et 11, mais son auteur ne le développe plus depuis novembre 2023 ([annonce](https://docs.nefarius.at/projects/ViGEm/End-of-Life/)). Si une future version de Windows le bloquait, il faudrait en changer. Seul le dossier `windows/src/Emulation/` en dépend.
- **Manettes visibles : Xbox 360 et DualShock 4.** ViGEmBus ne sait pas imiter une DualSense. Les gâchettes à résistance et les vibrations fines de la PS5 sont donc absentes.
- **Certains anti-triche refusent les manettes virtuelles.** Ce choix appartient au jeu. G PLAY ne cherche pas à le contourner.
- **Une fenêtre lancée en administrateur** ne reçoit ni les mouvements de souris du pavé tactile ni les touches du mode clavier, sauf si G PLAY l'est aussi. La manette n'est pas concernée.
- **Dans un jeu web au clavier, rien n'est progressif.** Une touche est enfoncée ou non : une gâchette à moitié pressée accélère à fond. Un jeu web ne vibre pas non plus dans ce mode. Quand le jeu lit les manettes, mieux vaut la vraie manette.
- **Chrome cache la manette à une page tant qu'elle n'a pas servi franchement** : un bouton, ou un joystick à plus de la moitié ([règle de Chrome](https://chromium.googlesource.com/chromium/src/+/main/device/gamepad/gamepad_user_gesture.cc)). Quand une page de la liste « Jeux web qui lisent la manette » passe devant, G PLAY renforce donc le premier geste pendant un dixième de seconde. Après un rechargement de la page, ce renfort peut manquer : appuyez alors sur un bouton.
- **G PLAY ne sait pas deviner si une page lit les manettes**, car le navigateur ne le dit pas. Il choisit donc le clavier, sauf pour les pages de la liste « Jeux web qui lisent la manette ».
- **Ni Ctrl ni Alt dans les touches proposées** : Ctrl + W fermerait l'onglet, Alt + flèche quitterait la page.

## iPhone et iPad

- **iOS 15 ou plus récent.**
- **Pas de Bluetooth direct.** Apple n'ouvre aux applications ni le port série Bluetooth, ni le rôle de manette. Le chemin possible est le partage de connexion rejoint en Bluetooth.
- **Le navigateur ne vibre pas**, car Safari n'offre pas cette fonction. L'application, elle, vibre.
- **La recherche automatique appelle les adresses une par une**, car la diffusion demande une [autorisation spéciale d'Apple](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.networking.multicast). Sur un très grand réseau, il faut taper l'adresse ou scanner le code.
- **Une signature Apple est obligatoire.** Avec un compte gratuit, l'application est à réinstaller tous les 7 jours.

## Android

- **Android 7 ou plus récent, avec un navigateur interne à jour.** Il faut « Android System WebView » version 88 ou plus (janvier 2021). Le Play Store le met à jour ; sinon, l'application l'explique à l'écran.
- **Le câble passe par le partage de connexion USB.** Le PC peut alors utiliser les données mobiles du téléphone. Coupez-les si besoin : la manette marche sans elles.
- **Certaines marques coupent les applications** pour économiser la batterie, surtout quand l'écran s'éteint. G PLAY garde l'écran allumé pendant le jeu.
- **La force de la vibration** n'est réglable que si le moteur du téléphone le permet.

## Consoles PS4 et PS5 (Android seulement)

- **La liaison passe par la lecture à distance de la console.** Sony ne la prévoit que pour ses applications : une mise à jour de la console peut la bloquer. Le code vient du projet libre [chiaki-ng](https://github.com/streetpea/chiaki-ng).
- **Pas encore essayé sur une vraie console.** Les essais utilisent une console simulée, qui vérifie chaque signature et chaque commande.
- **Une seule association, avec un code affiché par la console.** Elle demande aussi le numéro public du compte PlayStation, donc Internet une fois.
- **Certains jeux et certains menus coupent la lecture à distance.** Le jeu en décide.
- **La console envoie aussi l'image du jeu.** G PLAY demande la plus petite et la jette ; il reste environ 2 Mbit/s sur le Wi-Fi local. Aucune donnée mobile n'est utilisée.
- **Manette vue par la console : DualShock 4.** Les gâchettes à résistance et les capteurs de mouvement ne sont pas transmis.
- **Le câble est un câble réseau** : adaptateur USB-C vers Ethernet, puis « Partage de connexion Ethernet », présent sur beaucoup de téléphones depuis Android 11. Une console n'accepte pas un téléphone par sa prise USB.
- **Pas d'iPhone pour l'instant** : seule l'application Android a les prises réseau nécessaires.

## Sécurité

- Les messages ne sont pas chiffrés. Sur un Wi-Fi public, préférez le câble ou le partage de connexion du téléphone.
- Un téléphone inconnu doit être accepté sur le PC ou scanner le code. Il ne peut envoyer que des commandes de manette, des mouvements de souris si l'option est active, et les touches de la page « Jeux web », seulement vers un navigateur au premier plan ou un jeu dont vous avez réglé le profil sur « Clavier et souris ».
