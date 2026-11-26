# empacotar.ps1 - gera o pacote do Helmet Select
#
# Uso (na raiz do projeto):
#   powershell -ExecutionPolicy Bypass -File .\empacotar.ps1
#
# Antes de empacotar: compila o programinha (atalhos/) e roda os testes do painel e do programinha.
# Resultado:
#   dist\HelmetSelect-<versao>.ccx  o painel (conteudo da pasta plugin\, com o manifest.json na raiz)
#   dist\HelmetSelect-<versao>.zip  o .ccx + HelmetSelectHotkeys.exe + instalar-hotkeys.bat +
#                                   desinstalar-hotkeys.bat + READMEs + LICENSE + CHANGELOG
# O caminho oficial da Adobe para gerar o .ccx e o UXP Developer Tool (menu ... > Package);
# este script faz o mesmo sem abrir o programa. Ver README.
# Para com erro se os testes falharem, as versoes nao baterem ou encontrar certificado/chave.

$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$plugin = Join-Path $root "plugin"

# --- versao ----------------------------------------------------------------------------
$version = (Get-Content -Raw -Encoding UTF8 (Join-Path $plugin "manifest.json") | ConvertFrom-Json).version
if (-not $version) { throw "Nao achei a versao no plugin\manifest.json" }

# --- programinha e testes --------------------------------------------------------------
Write-Host "Compilando o programinha..."
# numa pasta propria (dist\build), para nao esbarrar no .exe aberto em atalhos\bin
$build = Join-Path $root "dist\build\atalhos"
& dotnet build (Join-Path $root "atalhos") -c Release --nologo -v quiet -o $build
if ($LASTEXITCODE -ne 0) { throw "O programinha nao compilou." }

Write-Host "Testes do painel..."
& node (Join-Path $root "tests\run-tests.js")
if ($LASTEXITCODE -ne 0) { throw "Testes do painel falharam; nada foi empacotado." }

Write-Host "Testes do programinha..."
& dotnet run --project (Join-Path $root "atalhos-testes") -c Release
if ($LASTEXITCODE -ne 0) { throw "Testes do programinha falharam; nada foi empacotado." }

$exe = Join-Path $build "HelmetSelectHotkeys.exe"
$exeVersion = (Get-Item $exe).VersionInfo.FileVersion
if (-not $exeVersion.StartsWith($version)) { throw "Programinha na versao $exeVersion, painel na $version." }

# --- .ccx ------------------------------------------------------------------------------
$dist = Join-Path $root "dist"
$stage = Join-Path $dist "stage-$version"
$bundle = Join-Path $dist "bundle-$version"
$ccx = Join-Path $dist "HelmetSelect-$version.ccx"
$zip = Join-Path $dist "HelmetSelect-$version.zip"
foreach ($p in @($stage, $bundle, $ccx, $zip)) { if (Test-Path $p) { Remove-Item -Recurse -Force $p } }

Copy-Item -Recurse $plugin $stage
$junk = @("__*", "*.tmp", "*.log", "*.bak", "Thumbs.db", "desktop.ini", ".DS_Store")
Get-ChildItem -Recurse -Force $stage -Include $junk | Remove-Item -Recurse -Force

$secrets = Get-ChildItem -Recurse -Force $stage -Include @("*.p12", "*.pfx", "*.key", "*.pem", "*.crt", "*.cer")
if ($secrets) {
    Remove-Item -Recurse -Force $stage
    throw ("Encontrei certificado/chave no pacote (nada foi gerado): " + ($secrets.FullName -join ", "))
}

# ZipFile (e nao Compress-Archive): o Compress-Archive do Windows PowerShell grava os caminhos com
# barra invertida, e o .ccx precisa de "/" para o Creative Cloud achar as subpastas.
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::Open($ccx, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    $base = (Resolve-Path $stage).Path.TrimEnd('\') + '\'
    Get-ChildItem -Recurse -File $stage | ForEach-Object {
        $entry = $_.FullName.Substring($base.Length).Replace('\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $_.FullName, $entry, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
    }
} finally {
    $archive.Dispose()
}
Remove-Item -Recurse -Force $stage

# --- zip de distribuicao ---------------------------------------------------------------
New-Item -ItemType Directory -Force $bundle | Out-Null
Copy-Item $ccx $bundle
Copy-Item $exe $bundle
foreach ($f in @("instalar-hotkeys.bat", "desinstalar-hotkeys.bat", "README.md", "README.pt-BR.md", "LICENSE", "CHANGELOG.md")) {
    Copy-Item (Join-Path $root $f) $bundle
}
Compress-Archive -Path (Join-Path $bundle "*") -DestinationPath $zip
Remove-Item -Recurse -Force $bundle

Write-Host "Pronto: $ccx"
Write-Host "        $zip"
