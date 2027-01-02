# Sécurité et licences

## Ce qui est gardé, et où

| Donnée | Windows | Android |
|---|---|---|
| Clés d'association, numéro de compte, réglages | `%LOCALAPPDATA%\G PLAY PRO\reglages.dat`, chiffré par Windows pour votre session (DPAPI) | Fichier privé de l'application, chiffré en AES-256-GCM. La clé reste dans le coffre du téléphone (Android Keystore). |
| Dernière image du jeu, pour l'accueil | Dossier privé de la fenêtre, non chiffrée | Dossier privé de l'application, non chiffrée |
| Mot de passe PlayStation | Jamais demandé | Jamais demandé |

- « Oublier » une console efface sa clé. Sur la PS5, **Lecture à distance › Historique des connexions** retire aussi l'appareil.
- Les sauvegardes automatiques d'Android sont coupées : les clés ne partent pas dans le nuage.
- Le journal partagé ne contient ni clé, ni compte, ni adresse, ni nom de console. Un essai automatique le vérifie.

## Réseau

- Sous Windows, les pages sont servies sur `127.0.0.1` seulement, avec une clé tirée à chaque lancement. Le programme refuse toute demande sans cette clé, venue d'un autre site ou d'une autre adresse. Un essai automatique le vérifie.
- Sur Android, l'image passe par une liaison du même genre, réservée à l'application.
- Aucun port n'est ouvert vers l'extérieur et aucun serveur G PLAY n'existe. L'image, le son et les commandes vont directement de la console à l'appareil.
- **Un seul site extérieur** : `psn.flipscreen.games` reçoit le pseudo PlayStation, une fois, et rend le numéro public du compte. C'est un site indépendant. Pour l'éviter, tapez directement le numéro du compte à la place du pseudo.
- Permissions Android : Internet, état du réseau et du Wi-Fi, écran allumé, vibreur. Ni stockage, ni position, ni micro, ni caméra.

## À savoir

- Le chiffrement entre la console et l'appareil est celui de la lecture à distance de la PS5. G PLAY PRO ne l'affaiblit pas et ne le renforce pas.
- Le programme Windows et l'APK d'essai ne portent pas encore de signature définitive.

## Licences

| Composant | Version | Licence | Livré avec l'application |
|---|---|---|---|
| [chiaki-ng](https://github.com/streetpea/chiaki-ng), porté en JavaScript (liaison, chiffrement, réparation des pertes) | source consultée en décembre 2026 | AGPL-3.0 | oui, réécrit |
| G PLAY et G PLAY PRO | 0.1 | AGPL-3.0, car ils contiennent le précédent | oui |
| .NET Framework, Edge ou Chrome, Android WebView | ceux de l'appareil | leurs propres licences | non |
| Gradle, Android Gradle Plugin | 8.11, voir `android/build.gradle` | Apache-2.0 | non, construction |
| playwright-core | poste de développement | Apache-2.0 | non, essais |

Aucune autre bibliothèque n'est embarquée. Le décodage utilise celui du système : l'application n'apporte aucun décodeur H.264 ou HEVC.

**Ce que demande l'AGPL.** On peut distribuer et même vendre G PLAY PRO, à condition de donner le code source complet sous la même licence et de garder les crédits. Une version à code fermé n'est pas possible avec cette base. La boutique d'Apple pose un problème connu avec cette licence, à étudier avant l'iPhone.

**Marques.** PlayStation, PS5, PS4, DualSense et DualShock appartiennent à Sony Interactive Entertainment. L'application les cite pour dire ce qui est compatible, sans logo, et affiche qu'elle n'a aucun lien avec Sony.
