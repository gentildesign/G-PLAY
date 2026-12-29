# G PLAY Controller

Le téléphone devient une vraie manette pour les jeux du PC. Windows voit une manette Xbox 360 ou DualShock 4 branchée, pas un clavier. Pour les jeux web, qui ignorent souvent les manettes, G PLAY sait aussi jouer au clavier et à la souris.

| Dossier | Contenu |
|---|---|
| `livraison/` | L'installateur Windows, prêt à lancer |
| `windows/` | Le récepteur Windows (C#), son installateur et ses outils de diagnostic |
| `mobile/app/` | La manette : une seule page, commune à Android, à l'iPhone et au navigateur |
| `android/`, `ios/` | Les applications natives autour de cette page |
| `mobile/tests/`, `windows/tests/` | Les essais automatiques, lancés ensemble par `tester.sh` |
| `docs/` | Les guides |
| `design/` | Les sources des images (Blender, SVG) |

## Guides

- [Installer et jouer](docs/INSTALLER.md)
- [Limites connues](docs/LIMITES.md)
- [Construire les applications](docs/CONSTRUIRE.md)
- [Essais faits et à faire](docs/ESSAIS.md)
- [Protocole entre le téléphone et le PC](docs/PROTOCOLE.md)

## Comment ça marche

```
Téléphone                              PC
doigts → page de la manette  ──────→  récepteur G PLAY → pilote ViGEmBus → Windows (XInput, DirectInput) → jeu
vibration ← page              ←──────  récepteur        ← pilote          ←                               ← jeu
              USB, Wi-Fi ou Bluetooth
```

Pour ajouter un autre type de manette virtuelle, écrire une classe à côté de celles de `windows/src/Emulation/` et l'ajouter à `PadKind`. Pour ajouter une disposition, compléter `mobile/app/js/layouts.js`.
