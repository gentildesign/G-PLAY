#!/bin/sh
# Compile G PLAY PRO avec le compilateur fourni par Windows : aucun téléchargement (Git Bash).
# Usage : build.sh [dossier de sortie] [nom du programme]   (TARGET=exe pour la version des essais)
cd "$(dirname "$0")/../.." && OUT="${1:-build/pro}" && NAME="${2:-G PLAY PRO}" && mkdir -p "$OUT"
F=/c/Windows/Microsoft.NET/Framework64/v4.0.30319; set --
# Les pages sont incluses dans le programme : celles de PRO sous /pro, celles partagées avec la manette à la racine
for f in $(cd mobile/app && find . -type f ! -name "icone-*" ! -name "manette-*" ! -name index.html ! -name "*.webmanifest" | sed 's|^\./||'); do set -- "$@" "-resource:mobile\\app\\$(echo "$f" | tr / '\\'),web/$f"; done
for f in $(cd pro/app && find . -type f | sed 's|^\./||'); do set -- "$@" "-resource:pro\\app\\$(echo "$f" | tr / '\\'),web/pro/$f"; done
[ -f pro/windows/icone.ico ] && set -- "$@" '-win32icon:pro\windows\icone.ico'
"$F/csc.exe" -nologo -optimize+ -platform:x64 -target:${TARGET:-winexe} "-out:$(cygpath -w "$OUT/$NAME.exe")" '-win32manifest:windows\res\programme.manifest' -r:System.Windows.Forms.dll -r:System.Web.Extensions.dll -r:System.Security.dll "$@" '-recurse:pro\windows\src\*.cs' && ls -l "$OUT/$NAME.exe"
