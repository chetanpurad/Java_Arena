# Starts JavaArena for local development: API (8000), code runner (8090) and web app (5173).
# Usage (PowerShell, from the project folder):   .\scripts\start.ps1
# Docker Desktop must be running for students to compile and run Java.
$root = Split-Path -Parent $PSScriptRoot
$py = Join-Path $root 'backend\venv\Scripts\python.exe'

# Keep temporary files inside the project folder instead of the system drive.
$tmp = Join-Path $root '.tmp'
New-Item -ItemType Directory -Force $tmp | Out-Null
$env:TEMP = $tmp; $env:TMP = $tmp

docker version --format '{{.Server.Version}}' *> $null
if ($LASTEXITCODE -ne 0) { Write-Warning 'Docker is not running. Start Docker Desktop, otherwise code execution will be unavailable.' }
elseif (-not (docker images -q javaarena-sandbox:java21)) {
  Write-Host 'Building the Java sandbox image (first run only)...'
  docker build -q -t javaarena-sandbox:java21 (Join-Path $root 'runner\sandbox')
}

Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root\backend'; & '$py' manage.py migrate; & '$py' manage.py runserver 127.0.0.1:8000"
Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root\runner'; & '$py' server.py"
Start-Process powershell -ArgumentList '-NoExit', '-Command', "cd '$root\frontend'; npm run dev"
Write-Host 'JavaArena is starting. Open http://localhost:5173'
