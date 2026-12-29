#!/bin/sh
# Compile G PLAY Controller avec le compilateur fourni par Windows : aucun téléchargement (Git Bash).
# Usage : build.sh [dossier de sortie] [nom du programme]   (TARGET=exe pour une version console)
cd "$(dirname "$0")/.." && OUT="${1:-build/windows}" && NAME="${2:-G PLAY Controller}" && mkdir -p "$OUT"
F=/c/Windows/Microsoft.NET/Framework64/v4.0.30319; set --
# Les pages de la manette sont incluses dans le programme
for f in $(cd mobile/app && find . -type f | sed 's|^\./||'); do set -- "$@" "-resource:mobile\\app\\$(echo "$f" | tr / '\\'),web/$f"; done
for f in essai-web.html Fenetre.xaml icone.ico manette-xbox.png manette-ps.png; do set -- "$@" "-resource:windows\\res\\$f,$f"; done
for r in WPF/PresentationFramework WPF/PresentationCore WPF/WindowsBase System.Xaml System.Windows.Forms System.Drawing System.Web.Extensions Microsoft.CSharp WPF/UIAutomationTypes WPF/UIAutomationProvider; do set -- "$@" "-r:$(cygpath -w $F/$r.dll)"; done
"$F/csc.exe" -nologo -optimize+ -platform:x64 -target:${TARGET:-winexe} "-out:$(cygpath -w "$OUT/$NAME.exe")" '-win32icon:windows\res\icone.ico' '-win32manifest:windows\res\programme.manifest' "$@" '-recurse:windows\src\*.cs' && ls -l "$OUT/$NAME.exe"
