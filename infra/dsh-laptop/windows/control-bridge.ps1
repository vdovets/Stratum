# Управление ноутбуком с сервера: OpenSSH-сервер Windows, ключ агента, только loopback.
# Запускается из control-bridge.bat от имени администратора. Повторный запуск безопасен.
$ErrorActionPreference = 'Stop'
$user = $env:USERNAME
$dir = 'C:\Program Files\OpenSSH-Win64'

if (-not (Test-Path "$dir\sshd.exe")) {
  Write-Host '== ставлю OpenSSH-сервер (ZIP Microsoft, без Windows Update)'
  $zip = Join-Path $env:TEMP 'OpenSSH-Win64.zip'
  Invoke-WebRequest 'https://github.com/PowerShell/Win32-OpenSSH/releases/latest/download/OpenSSH-Win64.zip' -OutFile $zip -UseBasicParsing
  Expand-Archive $zip -DestinationPath 'C:\Program Files\' -Force
}
if (-not (Get-Service sshd -ErrorAction SilentlyContinue)) {
  & "$dir\install-sshd.ps1"
}
Set-Service sshd -StartupType Automatic
Start-Service sshd

Write-Host '== ключ агента'
$keyDir = Join-Path $env:ProgramData 'ssh'
New-Item -ItemType Directory -Force -Path $keyDir | Out-Null
$auth = Join-Path $keyDir 'administrators_authorized_keys'
$pub = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGCM+H+YwM98Qve287kdto04GaoB2MWeKgay6xjIvCH4 dsh-agent@stratum'
$has = (Test-Path $auth) -and ((Get-Content $auth -Raw) -match [regex]::Escape('dsh-agent@stratum'))
if (-not $has) { Add-Content -Path $auth -Value $pub }
icacls $auth /inheritance:r /grant '*S-1-5-32-544:F' /grant '*S-1-5-18:F' | Out-Null

Write-Host "== конфиг sshd: только ключ, только 127.0.0.1, только $user"
$cfg = Join-Path $keyDir 'sshd_config'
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
Restart-Service sshd

Write-Host '== проверка'
Get-Service sshd | Select-Object Name,Status,StartType | Format-Table -AutoSize
Select-String -Path $cfg -Pattern '^(PasswordAuthentication|PubkeyAuthentication|ListenAddress|AllowUsers)'
Write-Host 'готово: сервер может войти на ноутбук через туннель (порт 8411)'
