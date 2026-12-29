#!/bin/sh
# Compile les outils d'essai dans build/essais (Git Bash)
cd "$(dirname "$0")/.." && mkdir -p ../build/essais
CSC=/c/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe; O='-nologo -optimize+ -platform:x64 -target:exe'
TARGET=exe sh build.sh build/essais gplay-console > /dev/null
"$CSC" $O '-r:..\build\essais\gplay-console.exe' '-out:..\build\essais\ReceveurWeb.exe' 'tests\ReceveurWeb.cs' | grep -v '^\s*$' &
"$CSC" $O '-out:..\build\essais\XWatch.exe' 'src\Diagnostics\XInputReader.cs' 'tests\XWatch.cs' | grep -v '^\s*$' &
"$CSC" $O '-out:..\build\essais\BluetoothProbe.exe' 'src\Core\Protocol.cs' 'src\Emulation\*.cs' 'tests\BluetoothProbe.cs' | grep -v '^\s*$' &
"$CSC" $O '-out:..\build\essais\EmulationTest.exe' 'src\Emulation\*.cs' 'src\Diagnostics\*.cs' 'tests\EmulationTest.cs' | grep -v '^\s*$' &
"$CSC" $O '-out:..\build\essais\IndexProbe.exe' 'src\Emulation\*.cs' 'src\Diagnostics\*.cs' 'tests\IndexProbe.cs' | grep -v '^\s*$' &
"$CSC" $O '-out:..\build\essais\Places.exe' 'src\Diagnostics\XInputReader.cs' 'tests\Places.cs' | grep -v '^\s*$' &
"$CSC" $O "-out:..\build\essais\QrProbe.exe" "src\App\QrCode.cs" "tests\QrProbe.cs" | grep -v "^\s*$" &
wait
