# Construire les applications

## Windows

Rien à installer : le compilateur C# fourni avec Windows suffit. Il faut seulement Git Bash.

```sh
sh windows/build.sh        # le récepteur seul, dans build/windows
sh windows/installer.sh    # l'installateur, dans livraison
```

Si `livraison/G-PLAY.apk` existe, il est joint à l'installateur, et le PC peut le donner aux téléphones.

## Android et iPhone, par GitHub

Le fichier `.github/workflows/construire.yml` construit l'APK et l'application iPhone, puis les joue sur des téléphones simulés reliés à un faux PC. La partie Android se lance à chaque envoi sur `main`. La partie iPhone se lance à la main depuis l'onglet Actions, ou si le message d'envoi contient `[iphone]`, car GitHub compte une minute de Mac pour dix. Les fichiers se récupèrent en bas de la page de l'exécution : `G-PLAY-apk` et `G-PLAY-iphone`.

**Signature Android.** Sans clé, l'APK est signé avec une clé provisoire : il s'installe, mais une version suivante demandera de désinstaller la précédente. Pour une clé définitive, ajoutez ces secrets au dépôt GitHub. Gardez une copie de la clé : sans elle, plus aucune mise à jour n'est possible.

| Secret | Contenu |
|---|---|
| `GPLAY_KEYSTORE_BASE64` | Le fichier de clé (.p12), en base64 |
| `GPLAY_KEYSTORE_PASSWORD` | Son mot de passe |
| `GPLAY_KEY_ALIAS` | Le nom de la clé dans le fichier |

## Android, sur un ordinateur

Il faut JDK 17, le SDK Android 35 et Gradle 8.11 (Android Studio apporte les trois).

```sh
cd android && gradle assembleRelease   # app/build/outputs/apk/release/app-release.apk
```

## iPhone, sur un Mac

Il faut Xcode 16 ou plus récent.

1. Ouvrez `ios/GPlay.xcodeproj`.
2. Dans « Signing & Capabilities », choisissez votre compte Apple. Un compte gratuit suffit pour essayer sur son propre iPhone.
3. Branchez l'iPhone et lancez.

**Sans Mac.** L'IPA construit par GitHub n'est pas signé. Un outil comme Sideloadly ou AltStore le signe avec votre compte Apple et l'installe depuis Windows. Pour le donner à d'autres personnes, il faut TestFlight et un compte développeur Apple payant.

## Essais

```sh
sh tester.sh                           # tous les essais, un peu plus d'une minute
node mobile/tests/endurance.mjs 50     # une minute à cadence très élevée
```

Ils demandent Node.js, Google Chrome, le pilote ViGEmBus et `playwright-core`. Aucune autre manette ne doit être branchée.
