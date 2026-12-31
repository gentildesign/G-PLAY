#!/bin/sh
# Tous les essais, sur ce PC (Git Bash). Quatre manettes virtuelles au plus en même temps : c'est la limite de Windows.
# Une manette déjà branchée prend une place : PLACES=3 sh tester.sh saute alors l'essai à quatre joueurs.
PLACES=${PLACES:-4}
cd "$(dirname "$0")" && sh windows/tests/build-tests.sh || exit 1
L=$(mktemp -d); N=0; PORT=48500
lancer() { while [ "$(jobs -rp | wc -l)" -ge "$PLACES" ]; do sleep 0.2; done; N=$((N + 1)); PORT=$((PORT + 20)); (GPLAY_PORT=$PORT timeout 100 "$@" > "$L/$(printf %02d $N)-$(basename "$2" .mjs | tr -d ' ')${3:+-$3}.txt" 2>&1 || echo "ARRET $?" >> "$L/$(printf %02d $N)-$(basename "$2" .mjs | tr -d ' ')${3:+-$3}.txt") & }
T=mobile/tests
# La latence d'abord, seule : rien ne doit la fausser
lancer node $T/reseau.mjs 2 4; wait
lancer node $T/reseau.mjs 3; lancer node $T/reseau.mjs 1; lancer node $T/cable.mjs; lancer node $T/ecran.mjs 1; lancer node $T/commandes.mjs; lancer node windows/tests/qr.cjs; wait
lancer node $T/ecran.mjs 2; lancer node $T/ecran.mjs 3; lancer node $T/application.mjs 1; lancer node $T/faux-pc-essai.mjs; wait
for i in 1 2 3 4 5 6 7 8; do lancer node $T/console.mjs $i; done; lancer node $T/console-calculs.mjs; for i in 1 2 3 4; do lancer node $T/console-ecran.mjs $i; done; wait
lancer node $T/application.mjs 2; lancer node $T/application.mjs 3; lancer node $T/reseau.mjs 5; wait
[ "$PLACES" -ge 4 ] && lancer node $T/reseau.mjs 6 || echo "SAUTÉ : quatre joueurs"; wait; lancer node $T/web.mjs; wait; lancer node $T/application.mjs 4; lancer build/essais/EmulationTest.exe emulation; wait
for f in "$L"/*.txt; do echo "$(basename "$f" .txt) : $(grep -c '  OK' "$f") bons, $(grep -cE '  ECHEC|ARRET|Error' "$f") échecs"; grep -E '  ECHEC|ARRET|Error' "$f" | head -5; done
echo "TOTAL : $(cat "$L"/*.txt | grep -c '  OK') bons, $(cat "$L"/*.txt | grep -cE '  ECHEC|ARRET|Error') échecs"; grep -hE "médiane|médian" "$L"/*.txt; rm -r "$L"
