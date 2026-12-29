#!/bin/sh
# Fabrique l'installateur en un seul fichier. Si G-PLAY.apk se trouve dans livraison/, il est joint : le PC pourra le donner aux téléphones.
cd "$(dirname "$0")/.." && sh windows/build.sh build/windows > /dev/null && mkdir -p livraison
V=$(sed -n 's/.*AssemblyVersion("\([0-9]*\.[0-9]*\.[0-9]*\).*/\1/p' windows/src/App/AssemblyInfo.cs); rm -f livraison/*Installation.exe
F=/c/Windows/Microsoft.NET/Framework64/v4.0.30319; set -- '-resource:build\windows\G PLAY Controller.exe,fichier/G PLAY Controller.exe'
[ -f livraison/G-PLAY.apk ] && set -- "$@" '-resource:livraison\G-PLAY.apk,fichier/G-PLAY.apk'
for r in WPF/PresentationFramework WPF/PresentationCore WPF/WindowsBase System.Xaml Microsoft.CSharp; do set -- "$@" "-r:$(cygpath -w $F/$r.dll)"; done
"$F/csc.exe" -nologo -optimize+ -platform:x64 -target:winexe "-out:livraison\\G PLAY Controller $V - Installation.exe" '-win32icon:windows\res\icone.ico' '-win32manifest:windows\res\programme.manifest' \
  '-resource:windows\installateur\Installation.xaml,Installation.xaml' '-resource:windows\res\icone.ico,icone.ico' "$@" 'windows\installateur\Installateur.cs' && ls -l livraison
