# Protocole GPP, version 1

GPP (G PLAY Protocol) relie le téléphone au récepteur Windows. Les mêmes messages binaires passent par tous les chemins : UDP, WebSocket, câble et Bluetooth.

- Nombres en petit-boutiste (*little-endian*).
- Textes en UTF-8, précédés de leur longueur sur un octet.
- Chaque message commence par 4 octets : `G`, `P`, la version (`1`), le type.

## Chemins

| Chemin | Port ou service | Qui s'en sert |
|---|---|---|
| UDP | 47800 | Applications Android et iOS, en Wi-Fi, par câble (partage de connexion USB) ou par réseau Bluetooth |
| WebSocket `/ws` | TCP 47801 | La manette ouverte dans un navigateur (iPhone sans installation) |
| Câble iPhone | TCP 47802 sur l'iPhone, par le service USB d'Apple | Application iOS, sans réseau. Ici, c'est le PC qui appelle le téléphone |
| Bluetooth RFCOMM | service `7b1f6d0e-5a0c-4a53-9f1e-2f6b1c9d4e10` | Application Android, sans réseau |

En RFCOMM et par le câble de l'iPhone, chaque message est précédé de sa longueur sur 2 octets.

## Messages

Sens : T = téléphone, PC = récepteur.

| Type | Nom | Sens | Contenu après l'en-tête |
|---|---|---|---|
| `01` | DISCOVER | T → PC | nonce u32 |
| `02` | ANNOUNCE | PC → T | nonce u32, identifiant du PC (8 octets), port UDP u16, port web u16, drapeaux u8 (1 = pilote prêt), nom |
| `03` | HELLO | T → PC | clé du téléphone (16 octets), code du QR u32, nonce u32, dessin u8 (0 Xbox, 1 PlayStation), sortie u8 (0 Xbox 360, 1 DualShock 4), plateforme u8 (1 Android, 2 iOS, 3 navigateur), batterie u8 (255 = inconnue), nom, configuration |
| `04` | WELCOME | PC → T | nonce u32, réponse u8, session u32, place u8, joueur u8 (255 = pas encore connu), sortie u8, nom du PC |
| `10` | INPUT | T → PC | voir ci-dessous |
| `11` | PING | T → PC | session u32, heure du téléphone en 1/10 ms u32, dernier aller-retour en 1/10 ms u16, batterie u8, drapeaux u8 (1 = en charge, 2 = mode test) |
| `12` | PONG | PC → T | heure du téléphone recopiée u32, joueur u8, pertes en ‰ u16, moteurs fort et faible u8 u8, voyant rouge, vert, bleu |
| `13` | FEEDBACK | PC → T | moteurs fort et faible u8 u8, voyant rouge, vert, bleu |
| `14` | BYE | les deux | session u32, puis, du PC, la raison u8 (0 session inconnue : se reconnecter, 1 déconnecté sur le PC, 2 récepteur fermé) |
| `16` | ECHO | PC → T | source u8 (1 = relu par XInput), boutons u16, LT u8, RT u8, LX, LY, RX, RY i16 |
| `17` | PROFILE | PC → T | nom du profil actif sur le PC (vide = aucun) |

Réponses de WELCOME : `0` accepté, `1` en attente d'autorisation sur le PC, `2` refusé, `3` déjà quatre manettes, `4` pilote absent, `5` version non prise en charge.

## INPUT, 51 octets

| Position | Champ |
|---|---|
| 4 | session u32 |
| 8 | numéro du paquet u32 |
| 12 | boutons u32 |
| 16, 18, 20, 22 | LX, LY, RX, RY i16, de -32767 à 32767, Y positif vers le haut |
| 24, 25 | gâchettes gauche et droite, 0 à 255 |
| 26 | compteur de changements de boutons u16 |
| 28, 32, 36 | les 3 états de boutons précédents u32, du plus récent au plus ancien |
| 40 | doigts posés sur le pavé tactile (bit 0, bit 1) |
| 41, 42, 44 | doigt 1 : numéro u8, X u16, Y u16 |
| 46, 47, 49 | doigt 2 : numéro u8, X u16, Y u16 |

Bits des boutons : 0 haut, 1 bas, 2 gauche, 3 droite, 4 Menu/Options, 5 View/Create, 6 L3, 7 R3, 8 LB/L1, 9 RB/R1, 10 Xbox/PS, 11 clic du pavé tactile, 12 A/Croix, 13 B/Rond, 14 X/Carré, 15 Y/Triangle, 16 gâchette gauche tirée, 17 gâchette droite tirée. Les bits 18 à 31 sont libres pour d'autres manettes.

## Pourquoi aucune commande ne se perd

- **Chaque paquet porte l'état entier.** Un paquet perdu est réparé par le suivant ; aucun bouton ne reste bloqué.
- **Les changements sont répétés** après environ 5, 10 et 20 ms, puis un rappel part toutes les 50 ms.
- **Les 3 états précédents voyagent avec chaque paquet.** Si un appui bref tombe entièrement dans une coupure, le récepteur le rejoue.
- **Un appui dure au moins 20 ms** du point de vue du jeu, même si le doigt a été plus rapide. Le premier changement n'est jamais retardé.
- **Sans nouvelle du téléphone pendant 0,5 seconde**, toutes les commandes sont relâchées. La manette reste branchée le temps d'une reconnexion.

## Sécurité

- Un téléphone inconnu doit être autorisé une fois sur le PC, ou scanner le QR code affiché par le récepteur.
- Chaque téléphone a une clé de 128 bits tirée au hasard. Le PC la garde pour le reconnaître.
- Le protocole ne sait envoyer que des commandes de manette, et des mouvements de souris si l'option du pavé tactile est active. Il ne donne accès à aucun fichier.
- Les messages ne sont pas chiffrés : sur un Wi-Fi public, préférez le câble ou le partage de connexion du téléphone.
