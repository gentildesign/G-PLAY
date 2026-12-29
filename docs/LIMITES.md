# Limites connues

Ces limites viennent de Windows, d'Apple ou du pilote. G PLAY ne les cache pas et propose à chaque fois un autre chemin.

## Windows

- **Quatre manettes XInput au plus.** Windows n'a que quatre places, toutes marques confondues. Un cinquième téléphone est prévenu qu'il n'a pas de place.
- **Le bouton central ouvre la Game Bar.** Tant qu'elle est ouverte, Windows lui réserve toutes les manettes et le jeu ne reçoit plus rien. C'est aussi le cas avec une vraie manette. On peut couper ce bouton dans les réglages de G PLAY.
- **La manette virtuelle repose sur ViGEmBus.** Ce pilote est signé et marche sous Windows 10 et 11, mais son auteur ne le développe plus depuis novembre 2023 ([annonce](https://docs.nefarius.at/projects/ViGEm/End-of-Life/)). Si une future version de Windows le bloquait, il faudrait en changer. Seul le dossier `windows/src/Emulation/` en dépend.
- **Manettes visibles : Xbox 360 et DualShock 4.** ViGEmBus ne sait pas imiter une DualSense. Les gâchettes à résistance et les vibrations fines de la PS5 sont donc absentes.
- **Certains anti-triche refusent les manettes virtuelles.** Ce choix appartient au jeu. G PLAY ne cherche pas à le contourner.
- **Une fenêtre lancée en administrateur** ne reçoit pas les mouvements de souris du pavé tactile, sauf si G PLAY l'est aussi. La manette n'est pas concernée.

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

## Sécurité

- Les messages ne sont pas chiffrés. Sur un Wi-Fi public, préférez le câble ou le partage de connexion du téléphone.
- Un téléphone inconnu doit être accepté sur le PC ou scanner le code. Il ne peut envoyer que des commandes de manette, et des mouvements de souris si l'option est active.
