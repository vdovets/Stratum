<#
.SYNOPSIS
  Накатывает переносимые плагины на чистую установку dgs (Windows).

.DESCRIPTION
  Список и порядок — из docs/dgs-clean-install.md § «Что накатываем на чистый dgs».
  Правило то же, что в docs/dsh-plugins.md: по одному, проверка после каждого,
  сломалось — остановиться, а не идти дальше.

  Два вида установки:
    - локальные (наши): `dsh plugin add link:<repo>\infra\<каталог>` — правки
      видны сразу, версия из package.json;
    - из реестра: имя@версия, версия закреплена в таблице ниже — не «последняя».

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\windows-plugins.ps1 -DryRun
  powershell -ExecutionPolicy Bypass -File .\scripts\windows-plugins.ps1
#>
param(
  [string]$ProfileName = 'default',
  [string]$Repo = "$env:USERPROFILE\dsh\repo",
  [switch]$DryRun,
  [string[]]$Only = @()
)

$ErrorActionPreference = 'Stop'

# Порядок важен: control и reconnect первыми — они дают карточки подтверждений
# и сторож связи, без них остальное проверять неудобно.
$Plugins = @(
  @{ Name = '@stratum/control';        Kind = 'link'; Path = 'infra\dsh-control';        Check = 'карточка подтверждения: «Риск / Что будет / Где»' },
  @{ Name = '@stratum/reconnect';      Kind = 'link'; Path = 'infra\dsh-reconnect';      Check = 'чип «переподключаюсь» после сна вкладки' },
  @{ Name = 'dsh-plugin-vetting';      Kind = 'npm';  Version = '0.5.6';                 Check = 'запрос установки стороннего плагина проходит проверку' },
  @{ Name = 'dsh-trust-check';         Kind = 'npm';  Version = '0.2.8';                 Check = 'проверка внешнего адреса отрабатывает' },
  @{ Name = 'dsh-diff-approval';       Kind = 'npm';  Version = '0.37.6';                Check = 'правка файла — диффом, Keep/Revert не рвёт сессию' },
  @{ Name = 'dsh-better-edit';         Kind = 'npm';  Version = '1.4.0';                 Check = 'правка файла без перечитывания всей страницы' },
  @{ Name = 'dsh-fast';                Kind = 'npm';  Version = '0.2.33';                Check = 'отчёт по контексту отвечает' },
  @{ Name = 'dsh-manage-session';      Kind = 'npm';  Version = '2.1.4';                 Check = 'переключение сессий в шапке работает' },
  @{ Name = 'dsh-deeplink';            Kind = 'npm';  Version = '0.7.0';                 Check = 'ссылка ?session=<id> открывает ту же сессию' },
  @{ Name = 'dsh-command-context';     Kind = 'npm';  Version = '0.4.6';                 Check = 'подсказки команд в поле ввода' },
  @{ Name = 'dsh-genui';               Kind = 'npm';  Version = '0.3.5';                 Check = 'карточка рисуется, подписи по-русски' },
  @{ Name = '@stratum/push';           Kind = 'link'; Path = 'infra\dsh-push';           Check = 'раздел уведомлений; на ноутбуке нужен свой VAPID' }
)

if (-not (Get-Command dsh -ErrorAction SilentlyContinue)) {
  throw 'dsh не найден в PATH — запустите из каталога установки dgs или добавьте его в PATH'
}

$missingLocal = $Plugins | Where-Object { $_.Kind -eq 'link' } | ForEach-Object {
  if (-not (Test-Path (Join-Path $Repo $_.Path))) { $_.Path }
}
if ($missingLocal) {
  Write-Host ("предупреждение: в {0} нет каталогов: {1} — локальные плагины пропустятся" -f $Repo, ($missingLocal -join ', ')) -ForegroundColor Yellow
}
$installed = @()
try {
  $installed = (& dsh plugin --profile $ProfileName ls 2>$null) -join "`n"
} catch {
  Write-Host 'не удалось прочитать список плагинов профиля; продолжаю вслепую' -ForegroundColor Yellow
}

$failed = @()
foreach ($p in $Plugins) {
  if ($Only.Count -gt 0 -and $Only -notcontains $p.Name) { continue }
  # pnpm лучше понимает ссылки с прямыми слэшами; обратные на Windows всё ещё опасны.
  $localPath = (Join-Path $Repo $p.Path) -replace '\\', '/'
  $spec = if ($p.Kind -eq 'link') { "link:$localPath" } else { "$($p.Name)@$($p.Version)" }

  # Пропускаем только когда стоит именно эта версия: по одному имени можно
  # замолчатно оставить старую версию, хотя пин говорит другую.
  $pinnedPattern = '' + [regex]::Escape($p.Name) + '[@\s]+' + [regex]::Escape([string]$p.Version)
  $already = $p.Kind -eq 'link'
    ? ($installed -match [regex]::Escape($p.Name))
    : ($installed -match $pinnedPattern)
  if ($installed -and $already) {
    Write-Host "= $($p.Name) — уже стоит, пропускаю" -ForegroundColor DarkGray
    continue
  }
  if ($p.Kind -eq 'link' -and -not (Test-Path (Join-Path $Repo $p.Path))) {
    Write-Host "- $($p.Name) — нет каталога $(Join-Path $Repo $p.Path), пропускаю" -ForegroundColor Yellow
    continue
  }

  Write-Host "> $($p.Name): $spec" -ForegroundColor Cyan
  if ($DryRun) { Write-Host "  [dry-run] дальше не иду" -ForegroundColor DarkGray; continue }

  & dsh plugin --profile $ProfileName add $spec
  if ($LASTEXITCODE -ne 0) {
    Write-Host "! $($p.Name) не встал (код $LASTEXITCODE). Дальше не иду." -ForegroundColor Red
    $failed += $p.Name
    break
  }
  Write-Host "  проверьте: $($p.Check)" -ForegroundColor Green
}

Write-Host ''
if ($failed.Count -gt 0) {
  Write-Host "остановились на: $($failed -join ', ')" -ForegroundColor Red
  Write-Host 'снимите его тем же dsh plugin remove и продолжите с -Only <следующий>' -ForegroundColor Yellow
  exit 1
}
Write-Host 'готово. Перезапустите dgs и проверьте веб: сессия открывается, карточка подтверждения рисуется.' -ForegroundColor Green
