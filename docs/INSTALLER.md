# Installer et jouer

## Sur le PC (Windows 10 ou 11, 64 bits)

1. Lancez le fichier `G PLAY Controller … - Installation.exe` (le numéro de version est dans son nom). L'installation se fait pour votre compte, sans droits d'administrateur.
2. Windows peut afficher « Windows a protégé votre ordinateur », car le programme n'est pas signé par un certificat payant. Cliquez sur « Informations complémentaires », puis « Exécuter quand même ».
3. Laissez cochée la case du pare-feu et acceptez la demande de Windows. Sans cette règle, les téléphones ne peuvent pas entrer en Wi-Fi. Elle n'ouvre le PC qu'aux appareils du même réseau.
4. Si G PLAY signale que le pilote manque, installez **ViGEmBus** depuis sa [page officielle](https://github.com/nefarius/ViGEmBus/releases/latest).

Pour retirer G PLAY : Paramètres de Windows, Applications, G PLAY Controller, Désinstaller.

## Sur le téléphone

**Sans rien installer (Android et iPhone).** Ouvrez G PLAY sur le PC et scannez le code affiché. La manette s'ouvre dans le navigateur, déjà autorisée. Ajoutez la page à l'écran d'accueil pour l'avoir en plein écran.

**Application Android.** Copiez `G-PLAY.apk` sur le téléphone, ouvrez-le et acceptez l'installation depuis cette source. Si le fichier est placé à côté du programme sur le PC, la page de la manette propose aussi de le télécharger.

**Application iPhone.** Apple demande que chaque application soit signée par un compte Apple. Voir [Construire](CONSTRUIRE.md).

## Se connecter

| Chemin | Android | iPhone |
|---|---|---|
| **Wi-Fi** | Même réseau que le PC. L'application trouve le PC seule ; sinon, tapez son adresse. | Pareil |
| **USB** | Branchez le câble, activez « Partage de connexion par USB ». | Application : branchez, touchez « Se fier », c'est tout. Il faut « Appareils Apple » (Microsoft Store) sur le PC. Navigateur : activez le partage de connexion. |
| **Bluetooth** | Application : associez le téléphone au PC, puis choisissez le PC dans la liste. | Activez le partage de connexion, puis rejoignez-le en Bluetooth depuis le PC. |

Le premier contact demande votre accord sur le PC, sauf si vous avez scanné le code. Ensuite, le téléphone se reconnecte seul.

Le câble et le Wi-Fi 5 GHz sont les plus rapides. Le Bluetooth convient aux jeux calmes.

## Jouer

1. Choisissez Xbox ou PlayStation.
2. Attendez que le numéro de joueur s'affiche en haut.
3. Lancez le jeu. Certains jeux ne cherchent les manettes qu'au démarrage : connectez le téléphone avant.

**Choix de la manette vue par Windows.** « Xbox 360 » marche avec presque tous les jeux. « DualShock 4 » affiche les symboles PlayStation dans les jeux qui le prévoient et active le pavé tactile, mais certains jeux ne la reconnaissent pas, ou seulement par Steam.

**Profils par jeu.** Dans G PLAY sur le PC, page « Profils de jeu », associez un programme à une configuration : le téléphone change de disposition quand le jeu démarre.

## Jouer à un jeu web (Chrome, Edge, Firefox)

La plupart des jeux web ne lisent pas les manettes : ils ne connaissent que le clavier et la souris. Quand un navigateur est devant, G PLAY appuie donc sur les touches à votre place. Il n'y a rien à régler.

| Sur le téléphone | Dans le jeu web |
|---|---|
| Joystick gauche | Flèches |
| Croix | Lettres Z Q S D (W A S D) |
| Joystick droit, pavé tactile | Souris |
| RT, R3 | Clic gauche |
| LT | Clic droit |
| A | Espace |
| B, X, Y | X, E, F |
| LB, RB | Maj, R |
| Menu, View | Entrée, Échap |
| L3 | Échange flèches et lettres |

- **Rien ne bouge ?** Appuyez une fois sur L3 : le joystick passe des flèches aux lettres. Le téléphone vibre pour confirmer. Cliquez aussi une fois dans le jeu.
- **Jeu de voiture ?** Page « Jeux web » sur le PC, choisissez « Voiture » : RT accélère, LT freine.
- **Le jeu lit vraiment la manette** (LIPAPU, GeForce NOW, Xbox Cloud Gaming) ? Ajoutez un mot du titre de la page dans « Jeux web qui lisent la manette ». Il reçoit alors la vraie manette, avec ses joysticks progressifs.
- **Deux téléphones** jouent sur un même clavier : le premier a les flèches, le second les lettres.
- La souris reste dans la fenêtre du navigateur, et un clic ne part jamais vers une autre fenêtre.
- Le bouton « Essayer dans le navigateur » ouvre une page qui montre ce que le navigateur reçoit.

## Si quelque chose ne va pas

| Ce que vous voyez | Ce qu'il faut faire |
|---|---|
| Aucun PC trouvé | Même Wi-Fi des deux côtés ? Pare-feu autorisé (page Diagnostic) ? Certains Wi-Fi d'hôtel ou d'entreprise isolent les appareils : passez par le câble ou le partage de connexion du téléphone. |
| iPhone : rien ne se passe | Réglages, Confidentialité et sécurité, Réseau local : activez G PLAY. |
| Connecté, mais le jeu ne réagit pas | Fermez la Game Bar (Win + G) et le menu Démarrer. Si le numéro de joueur affiché est 2 alors que le téléphone est seul, quittez puis rouvrez G PLAY sur le PC. Fermez DS4Windows, qui peut doubler ou cacher la manette. Vérifiez la page Test sur le PC. Dans Steam, désactivez Steam Input pour ce jeu s'il double les commandes. |
| « Quatre au plus » | Débranchez une autre manette : Windows n'a que quatre places XInput. |
| Commandes saccadées | Passez en Wi-Fi 5 GHz ou par câble, et coupez l'économie d'énergie du téléphone. |

Le journal et les réglages du PC sont dans `%APPDATA%\G PLAY Controller`.
