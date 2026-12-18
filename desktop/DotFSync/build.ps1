# Genera dist\DotFSync.exe (un solo archivo, sin consola) con PyInstaller.
# Uso: powershell -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
python -m unittest discover -s tests
if ($LASTEXITCODE -ne 0) { throw 'Las pruebas fallan: no se genera el .exe.' }
python -m PyInstaller --noconfirm --clean --onefile --windowed --name DotFSync `
	--distpath dist --workpath build --specpath build DotFSync.pyw
if ($LASTEXITCODE -ne 0) { throw 'PyInstaller ha fallado.' }
# La configuración (con la clave) va junto al .exe; nunca se sube al repositorio.
if ((Test-Path config.json) -and -not (Test-Path dist\config.json)) {
	Copy-Item config.json dist\config.json
}
Write-Host 'Listo: dist\DotFSync.exe'
