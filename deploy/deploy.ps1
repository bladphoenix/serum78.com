<#
  Deploy serum78.com ke VPS 145.79.15.238 (/var/www/serum78.com).
  Pemakaian dari folder proyek:
    powershell -ExecutionPolicy Bypass -File deploy\deploy.ps1
    powershell -ExecutionPolicy Bypass -File deploy\deploy.ps1 -LewatiUji
    powershell -ExecutionPolicy Bypass -File deploy\deploy.ps1 -LewatiCadanganDb   (hanya bila cadangan basis data pra-deploy memang tidak bisa dibuat)
  Langkah: build → uji → paket tar.gz → scp → remote-deploy.sh (lihat berkas itu).
#>
param([switch]$LewatiUji, [switch]$LewatiCadanganDb)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$key = Join-Path $env:USERPROFILE '.ssh\id_ed25519'
$server = 'root@145.79.15.238'

Write-Host '1. Build situs'
node build/build.mjs --quiet
if ($LASTEXITCODE -ne 0) { throw 'Build gagal — perbaiki galat dulu.' }

if (-not $LewatiUji) {
  Write-Host '2. Uji aplikasi'
  node --no-warnings=ExperimentalWarning --test app/test/
  if ($LASTEXITCODE -ne 0) { throw 'Uji aplikasi gagal.' }
  if (Test-Path 'src/assets/js/kalkulator/test') {
    Write-Host '   Uji kalkulator'
    node --test src/assets/js/kalkulator/test/
    if ($LASTEXITCODE -ne 0) { throw 'Uji kalkulator gagal.' }
  }
  if (Test-Path 'build/test') {
    Write-Host '   Uji modul build (OPT & peta potensi)'
    node --test build/test/
    if ($LASTEXITCODE -ne 0) { throw 'Uji modul build gagal.' }
  }
}

$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
$tar = Join-Path $env:TEMP "serum78-$ts.tar.gz"
Write-Host "3. Paket $tar"
tar -czf $tar public app src build docs deploy package.json README.md
if ($LASTEXITCODE -ne 0) { throw 'tar gagal' }

Write-Host '4. Unggah'
scp -i $key -o BatchMode=yes $tar "${server}:/root/serum78-$ts.tar.gz"
if ($LASTEXITCODE -ne 0) { throw 'scp gagal' }

Write-Host '5. Pasang di server'
$sh = [IO.File]::ReadAllText((Join-Path $root 'deploy\remote-deploy.sh')) -replace "`r`n", "`n"
$tmp = Join-Path $env:TEMP "serum78-remote-$ts.sh"
[IO.File]::WriteAllText($tmp, $sh)
$envJauh = if ($LewatiCadanganDb) { 'LEWATI_CADANGAN_DB=1 ' } else { '' }
cmd /c "ssh -i `"$key`" -o BatchMode=yes $server ${envJauh}bash -s -- /root/serum78-$ts.tar.gz < `"$tmp`""
$code = $LASTEXITCODE
Remove-Item $tmp, $tar -ErrorAction SilentlyContinue
if ($code -ne 0) { throw "Pemasangan di server gagal (kode $code)." }
Write-Host 'Selesai: https://serum78.com/'
