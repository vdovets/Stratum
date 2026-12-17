<#
.SYNOPSIS
  Полигон ноутбука: Node.js LTS, Python 3, Tesseract OCR и playwright-core.
.DESCRIPTION
  Идемпотентный установщик для Windows. Запуск с -Apply; без него — только проверка.
  Официальные установщики скачиваются в %USERPROFILE%\dsh\tools и ставятся тихо.
  playwright-core ставится в %USERPROFILE%\dsh\polygon (браузер не скачивается).
  Журнал: %USERPROFILE%\dsh\install-test-tools.log.
  Откат: штатное удаление приложений Windows (Node.js, Python 3.15, Tesseract)
  и удаление %USERPROFILE%\dsh\polygon\node_modules\playwright-core.
#>
param([switch]$Apply)
$ErrorActionPreference = 'Stop'
$tools = Join-Path $env:USERPROFILE 'dsh\tools'
$log = Join-Path $env:USERPROFILE 'dsh\install-test-tools.log'
function Log($m) { $line = ((Get-Date -Format o) + ' ' + $m); Add-Content -Path $log -Value $line; Write-Output $line }
function Has($n) { return [bool](Get-Command $n -ErrorAction SilentlyContinue) }
function Refresh-Path {
  $m = [Environment]::GetEnvironmentVariable('Path','Machine')
  $u = [Environment]::GetEnvironmentVariable('Path','User')
  $extra = @('C:\Program Files\nodejs','C:\Program Files\Python315','C:\Program Files\Tesseract-OCR') | Where-Object { Test-Path $_ }
  $env:Path = (@($m, $u) + $extra) -join ';'
}
function Ensure-UserPath($dir) {
  if (-not (Test-Path $dir)) { return }
  $u = [Environment]::GetEnvironmentVariable('Path','User')
  $parts = @($u -split ';' | Where-Object { $_ })
  if ($parts -notcontains $dir) {
    $old = $u
    [Environment]::SetEnvironmentVariable('Path', (($parts + $dir) -join ';'), 'User')
    Log ("user-path-added " + $dir + " old=" + $old)
  }
}
$nodeMsi = Join-Path $tools 'node-v26.15.0-x64.msi'
$pyExe = Join-Path $tools 'python-3.15.3-amd64.exe'
$tessExe = Join-Path $tools 'tesseract-ocr-w64-setup-5.4.0.20240606.exe'
if (-not $Apply) {
  Refresh-Path
  $r = [ordered]@{ mode='check'; node=$(if (Has 'node') { (& node --version) } else { $null }); npm=$(if (Has 'npm') { (& npm --version) } else { $null }); python=$(if (Has 'python') { (& python --version) } else { $null }); tesseract=$(if (Has 'tesseract') { (& tesseract --version 2>&1 | Select-Object -First 1) } else { $null }); playwright=$(if (Test-Path (Join-Path $env:USERPROFILE 'dsh\polygon\node_modules\playwright-core\package.json')) { (Get-Content (Join-Path $env:USERPROFILE 'dsh\polygon\node_modules\playwright-core\package.json') -Raw | ConvertFrom-Json).version } else { $null }) }
  $r | ConvertTo-Json -Compress
  exit 0
}
New-Item -ItemType Directory -Force -Path $tools | Out-Null
Log 'apply-start'
# Node.js LTS MSI, silent; MSI itself creates the system PATH entry.
if (-not (Test-Path 'C:\Program Files\nodejs\node.exe')) {
  if (-not (Test-Path $nodeMsi)) { Log ('download ' + $nodeMsi); Invoke-WebRequest -Uri 'https://nodejs.org/dist/v26.15.0/node-v26.15.0-x64.msi' -OutFile $nodeMsi }
  $p = Start-Process -FilePath 'msiexec.exe' -ArgumentList ('/i "' + $nodeMsi + '" /qn /norestart /L*v "' + (Join-Path $env:TEMP 'node-install.log') + '"') -Wait -PassThru
  Log ('node-install-exit ' + $p.ExitCode)
} else { Log 'node-already' }
Refresh-Path; Ensure-UserPath 'C:\Program Files\nodejs'
# Python 3.15 all-users + PATH + pip, quiet.
if (-not (Test-Path 'C:\Program Files\Python315\python.exe')) {
  if (-not (Test-Path $pyExe)) { Log ('download ' + $pyExe); Invoke-WebRequest -Uri 'https://www.python.org/ftp/python/3.15.3/python-3.15.3-amd64.exe' -OutFile $pyExe }
  $p = Start-Process -FilePath $pyExe -ArgumentList '/quiet InstallAllUsers=1 PrependPath=1 Include_pip=1 Include_test=0' -Wait -PassThru
  Log ('python-install-exit ' + $p.ExitCode)
} else { Log 'python-already' }
Refresh-Path; Ensure-UserPath 'C:\Program Files\Python315'
# Tesseract 5.4 NSIS silent; default directory C:\Program Files\Tesseract-OCR.
if (-not (Test-Path 'C:\Program Files\Tesseract-OCR\tesseract.exe')) {
  if (-not (Test-Path $tessExe)) { Log ('download ' + $tessExe); Invoke-WebRequest -Uri 'https://github.com/UB-Mannheim/tesseract/releases/download/v5.4.0.20240606/tesseract-ocr-w64-setup-5.4.0.20240606.exe' -OutFile $tessExe }
  $p = Start-Process -FilePath $tessExe -ArgumentList '/S' -Wait -PassThru
  Log ('tesseract-install-exit ' + $p.ExitCode)
} else { Log 'tesseract-already' }
Refresh-Path; Ensure-UserPath 'C:\Program Files\Tesseract-OCR'
# playwright-core in dedicated project, no browser download.
$poly = Join-Path $env:USERPROFILE 'dsh\polygon'
New-Item -ItemType Directory -Force -Path $poly | Out-Null
$pkg = Join-Path $poly 'package.json'
if (-not (Test-Path $pkg)) { Set-Content -Path $pkg -Value '{"name":"stratum-polygon","private":true,"version":"1.0.0"}' -Encoding ASCII }
Push-Location $poly
$rc = 0
if (-not (Test-Path (Join-Path $poly 'node_modules\playwright-core\package.json'))) {
  & cmd.exe /c 'npm.cmd install playwright-core@1.66.0 --no-audit --no-fund' 2>&1 | ForEach-Object { Log ('npm: ' + $_) }
  $rc = $LASTEXITCODE
}
Pop-Location
Log ('npm-exit ' + $rc)
Refresh-Path
$ver = [ordered]@{ node=$(if (Has 'node') { (& node --version) } else { 'MISSING' }); npm=$(if (Has 'npm') { (& npm --version) } else { 'MISSING' }); python=$(if (Test-Path 'C:\Program Files\Python315\python.exe') { (& 'C:\Program Files\Python315\python.exe' --version) } else { 'MISSING' }); pip=$(if (Has 'pip') { (& pip --version) } else { 'MISSING' }); tesseract=$(if (Test-Path 'C:\Program Files\Tesseract-OCR\tesseract.exe') { (& 'C:\Program Files\Tesseract-OCR\tesseract.exe' --version 2>&1 | Select-Object -First 1) } else { 'MISSING' }); playwright=$(if (Test-Path (Join-Path $poly 'node_modules\playwright-core\package.json')) { ((Get-Content (Join-Path $poly 'node_modules\playwright-core\package.json') -Raw | ConvertFrom-Json).version) } else { 'MISSING' }) }
Log ('verify ' + ($ver | ConvertTo-Json -Compress))
Log 'apply-done'
