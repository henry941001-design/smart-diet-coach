@echo off
setlocal
cd /d "%~dp0"
set "NODE=node.exe"
where node.exe >nul 2>&1
if errorlevel 1 set "NODE=C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1203-760-0_26.1203.760.0_x64__3k8sg7r9htsxt\dependencies\node\bin\node.exe"
set "DIET_HOST=127.0.0.1"
set "PORT=8080"
echo Open http://127.0.0.1:8080 after the server starts.
powershell.exe -NoProfile -Command "& $env:NODE --env-file-if-exists=.env -e 'process.exit(process.env.GEMINI_API_KEY?.trim() ? 0 : 1)'; if ($LASTEXITCODE -ne 0) { $key = Read-Host 'Gemini API key (input is hidden, Enter to skip)' -AsSecureString; if ($key.Length -gt 0) { $env:GEMINI_API_KEY = [System.Net.NetworkCredential]::new('', $key).Password.Trim() } }; & $env:NODE --env-file-if-exists=.env server.mjs; exit $LASTEXITCODE"
if errorlevel 1 pause
