<#
.SYNOPSIS
  Слепок Windows-станции с DSH (dgs): что стоит, какие профили и плагины.

.DESCRIPTION
  Только имена, версии и пути — значения ключей, содержимое
  настроек профиля и credential-файлов НЕ читаются и НЕ печатаются
  (AGENTS.md § Секреты). Запускать на ноутбуке в PowerShell 5.1+.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\dgs-snapshot.ps1 | Out-File -Encoding utf8 $env:USERPROFILE\dgs-snapshot.txt
#>

$ErrorActionPreference = 'SilentlyContinue'

function Row([string]$key, $value) {
  Write-Output ("{0,-24} {1}" -f $key, $value)
}

Row 'дата' (Get-Date -Format o)
Row 'ОС' ([System.Environment]::OSVersion.VersionString)
Row 'PowerShell' $PSVersionTable.PSVersion.ToString()

# Приложение dgs: установщик Windows, консольного dsh в PATH может не быть.
$app = Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness'
Row 'dgs в AppData' (Test-Path $app)

$exe = Get-ChildItem $app -Filter '*.exe' | Select-Object -First 1
if ($exe) { Row 'dgs версия' $exe.VersionInfo.ProductVersion }
else { Row 'dgs версия' 'не найдена' }

$dshHome = Join-Path $env:USERPROFILE '.dsh'
$profilesDir = Join-Path $dshHome 'profiles'
$profiles = @(Get-ChildItem $profilesDir -Directory)
Row 'профилей' $profiles.Count

foreach ($p in $profiles) {
  Row ('профиль ' + $p.Name) 'каталог'
  $pkgPath = Join-Path $p.FullName 'package.json'
  if (-not (Test-Path $pkgPath)) {
    Row ('  плагины ' + $p.Name) 'нет package.json'
    continue
  }
  $json = Get-Content -Raw -Encoding UTF8 $pkgPath | ConvertFrom-Json
  $deps = $json.dependencies
  if ($deps) {
    $names = @($deps.PSObject.Properties | ForEach-Object { $_.Name + '@' + $_.Value } | Sort-Object)
    Row ('  плагины ' + $p.Name) ($names -join ', ')
  } else {
    Row ('  плагины ' + $p.Name) 'нет зависимостей'
  }
  # Только имена бандлов, если профиль хранит их списком; без настроек и значений.
  $bundles = $null
  if ($json.dsh -and $json.dsh.profile -and $json.dsh.profile.bundles) { $bundles = $json.dsh.profile.bundles }
  if ($bundles) { Row ('  бандлы ' + $p.Name) (@($bundles) -join ', ') }
}

$skills = @()
foreach ($dir in @((Join-Path $dshHome 'skills'), (Join-Path $env:USERPROFILE 'dsh\workspace\.agents\skills'))) {
  if (Test-Path $dir) {
    Get-ChildItem $dir -Directory | ForEach-Object { $skills += $_.Name }
  }
}
Row 'скиллы' (($skills | Sort-Object -Unique) -join ', ')

$pwm = Get-Command pwm -ErrorAction SilentlyContinue
Row 'сенсор pwm' $(if ($pwm) { 'в PATH' } else { 'нет' })
