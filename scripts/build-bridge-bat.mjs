#!/usr/bin/env node
// Собирает infra/laptop-bridge/laptop/bridge.bat из bridge.ps1:
// PowerShell упакован в base64 (строки rem B64:) и переводы строк CRLF —
// cmd.exe не исполняет встроенный скрипт, окно не закрывается с ошибками cmd.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const psPath = path.join(repo, 'infra/laptop-bridge/laptop/bridge.ps1')
const batPath = path.join(repo, 'infra/laptop-bridge/laptop/bridge.bat')
const ps = fs.readFileSync(psPath)
const b64 = ps.toString('base64')
const chunks = b64.match(/.{1,1800}/g) || []
const header = [
  '@echo off',
  'setlocal',
  'chcp 65001 >nul',
  'net session >nul 2>&1',
  'if errorlevel 1 (',
  '  powershell -NoProfile -Command "$a=\'%*\'; if ($a) { Start-Process -FilePath \'%~f0\' -Verb RunAs -ArgumentList $a } else { Start-Process -FilePath \'%~f0\' -Verb RunAs }"',
  '  exit /b',
  ')',
  'set "ARGS=%*"',
  'if "%~1"=="" set "ARGS=-All"',
  'set "DSH_BRIDGE_BAT=%~f0"',
  'set "PSFILE=%TEMP%\\dsh-bridge-%RANDOM%-%RANDOM%.ps1"',
  'powershell -NoProfile -Command "$b64=((Get-Content -LiteralPath \'%~f0\' | Where-Object { $_ -match \'^rem B64:\' }) -replace \'^rem B64:\',\'\') -join \'\'; [IO.File]::WriteAllBytes(\'%PSFILE%\',[Convert]::FromBase64String($b64))"',
  'if errorlevel 1 (',
  '  echo bridge.bat: cannot extract PowerShell block',
  '  pause',
  '  exit /b 1',
  ')',
  'powershell -NoProfile -ExecutionPolicy Bypass -File "%PSFILE%" %ARGS%',
  'set "RC=%ERRORLEVEL%"',
  'del "%PSFILE%" >nul 2>&1',
  'if not "%RC%"=="0" pause',
  'exit /b %RC%',
]
const data = chunks.map((c) => 'rem B64:' + c)
const out = header.concat(data).join('\r\n') + '\r\n'
fs.writeFileSync(batPath, out, 'utf8')
console.log('bridge.bat:', out.length, 'chars,', chunks.length, 'base64 lines, PS bytes', ps.length)
