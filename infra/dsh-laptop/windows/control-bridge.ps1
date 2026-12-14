# Управление ноутбуком с сервера: OpenSSH-сервер Windows, ключ агента, только loopback.
# Запускается из control-bridge.bat (или повторно — это и есть «сброс»): идемпотентен.
$ErrorActionPreference = 'Stop'
$user = $env:USERNAME
$dir = 'C:\Program Files\OpenSSH-Win64'
$svc = Get-Service sshd -ErrorAction SilentlyContinue

if (-not $svc) {
  if (-not (Test-Path "$dir\sshd.exe")) {
    Write-Host '== ставлю OpenSSH-сервер (ZIP Microsoft, без Windows Update)'
    $zip = Join-Path $env:TEMP 'OpenSSH-Win64.zip'
    try { Invoke-WebRequest 'https://github.com/PowerShell/Win32-OpenSSH/releases/latest/download/OpenSSH-Win64.zip' -OutFile $zip -UseBasicParsing -TimeoutSec 60 }
    catch { throw "не скачался OpenSSH (нет интернета/GitHub): $($_.Exception.Message)" }
    Expand-Archive $zip -DestinationPath 'C:\Program Files\' -Force
  }
  & "$dir\install-sshd.ps1"
  $svc = Get-Service sshd -ErrorAction SilentlyContinue
  if (-not $svc) { throw 'sshd не зарегистрировался после install-sshd.ps1' }
}
if (-not (Get-Command ssh.exe -ErrorAction SilentlyContinue)) {
  Write-Host 'ВНИМАНИЕ: нет ssh.exe (OpenSSH Client) — туннель моста не поднимется'
}
Set-Service sshd -StartupType Automatic

Write-Host '== ключ агента'
$keyDir = Join-Path $env:ProgramData 'ssh'
New-Item -ItemType Directory -Force -Path $keyDir | Out-Null
$auth = Join-Path $keyDir 'administrators_authorized_keys'
$pub = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGCM+H+YwM98Qve287kdto04GaoB2MWeKgay6xjIvCH4 dsh-agent@stratum'
$has = (Test-Path $auth) -and ((Get-Content $auth -Raw) -match [regex]::Escape('dsh-agent@stratum'))
if (-not $has) { Add-Content -Path $auth -Value $pub }
icacls $auth /inheritance:r /grant '*S-1-5-32-544:F' /grant '*S-1-5-18:F' | Out-Null
icacls $auth /setowner '*S-1-5-32-544' | Out-Null

Write-Host "== конфиг sshd: только ключ, только 127.0.0.1, только $user"
$cfg = Join-Path $keyDir 'sshd_config'
if (-not (Test-Path $cfg)) { Set-Content -Path $cfg -Value '# created by dsh control-bridge' -Encoding ASCII }
$bak = "$cfg.bak-dsh"
Copy-Item $cfg $bak -Force
$lines = @(Get-Content $cfg)
$out = New-Object System.Collections.Generic.List[string]
$inserted = $false
foreach ($l in $lines) {
  if ($l -match '^\s*(PasswordAuthentication|PubkeyAuthentication|ListenAddress|AllowUsers)\b') { continue }
  if ((-not $inserted) -and ($l -match '^\s*Match\s')) {
    $out.Add('PasswordAuthentication no'); $out.Add('PubkeyAuthentication yes')
    $out.Add('ListenAddress 127.0.0.1'); $out.Add("AllowUsers $user")
    $inserted = $true
  }
  $out.Add($l)
}
if (-not $inserted) {
  $out.Add('PasswordAuthentication no'); $out.Add('PubkeyAuthentication yes')
  $out.Add('ListenAddress 127.0.0.1'); $out.Add("AllowUsers $user")
}
Set-Content -Path $cfg -Value $out -Encoding ASCII
if (-not (Select-String -Path $cfg -Pattern '^Match Group administrators' -Quiet)) {
  Add-Content -Path $cfg -Value "Match Group administrators`r`n       AuthorizedKeysFile __PROGRAMDATA__/ssh/administrators_authorized_keys" -Encoding ASCII
}

try {
  if ($svc.Status -eq 'Running') { Restart-Service sshd -ErrorAction Stop } else { Start-Service sshd -ErrorAction Stop }
} catch {
  Copy-Item $bak $cfg -Force
  Start-Service sshd -ErrorAction SilentlyContinue
  throw "sshd не принял конфиг — вернул прежний из ${bak}: $($_.Exception.Message)"
}

Write-Host '== проверка'
Get-Service sshd | Select-Object Name,Status,StartType | Format-Table -AutoSize
Select-String -Path $cfg -Pattern '^(PasswordAuthentication|PubkeyAuthentication|ListenAddress|AllowUsers)'
try {
  Get-NetTCPConnection -LocalPort 22 -State Listen -ErrorAction Stop |
    Select-Object LocalAddress,LocalPort | Format-Table -AutoSize
} catch { }
Write-Host "готово. Вход с сервера: $user (только через туннель 8411)"
Write-Host 'Если сервер не видит ноутбук — подними туннель моста (bridge.ps1 -All) и повтори этот bat.'
