# G PLAY PRO

Joue à distance sur sa propre PS5 : l'image, le son et les commandes, sur un PC Windows ou un téléphone Android. Développé par Gentil Design.

G PLAY PRO prolonge [G PLAY](../README.md), la manette. Les deux s'installent côte à côte et gardent chacun leurs réglages.

**État au 2 janvier 2027 : version bêta.** L'image, le son et les commandes marchent ensemble avec une console *simulée*. Avec une vraie PS5, seules les commandes sont prouvées (G PLAY 1.0.21). L'image et le son restent à essayer.

| Dossier | Contenu |
|---|---|
| `app/` | Les écrans, communs à Windows et à Android |
| `windows/` | Le programme Windows (C#) : réseau, réglages chiffrés, fenêtre |
| `android/`, `../android/pro/` | Les icônes et l'application Android |
| `../mobile/app/js/console/` | La liaison avec la console, partagée avec G PLAY |
| `../mobile/app/js/media/` | L'image et le son |
| `tests/` | Les essais sur console simulée |
| `docs/` | [Guide](docs/GUIDE.md), [limites](docs/LIMITES.md), [audit et décision](docs/AUDIT.md), [architecture](docs/ARCHITECTURE.md), [sécurité et licences](docs/SECURITE.md) |

## Construire

**Windows.** Rien à installer, sauf Git Bash : le compilateur C# est fourni avec Windows.

```sh
sh pro/windows/build.sh            # build/pro/G PLAY PRO.exe
```

**Android.** GitHub le fait à chaque envoi sur la branche `pro` (`.github/workflows/pro.yml`). Sur un ordinateur, il faut JDK 17, le SDK Android 35 et Gradle 8.11 :

```sh
cd android && gradle :pro:assembleRelease
```

Sans clé, l'APK porte une signature provisoire : il faut alors désinstaller la version précédente avant d'installer la suivante. Voir [la clé définitive](../docs/CONSTRUIRE.md).

## Essayer

```sh
TARGET=exe sh pro/windows/build.sh build/essais gplay-pro   # le programme, avec sa console de texte
node mobile/tests/image-calculs.mjs     # déchiffrer, réparer, lire : comparé à de vrais paquets de console
node pro/tests/noyau.mjs                # image et son : débit, retard, pertes, coupures
node pro/tests/ecrans.mjs               # l'application entière, de l'association au jeu
node pro/tests/endurance.mjs 6          # six minutes d'affilée : mémoire et son
node pro/tests/vues.mjs <dossier>       # une photo de chaque écran
```

Ces essais demandent Node 24, Chrome ou Edge (`GPLAY_NAVIGATEUR=msedge`) et `playwright-core`.
