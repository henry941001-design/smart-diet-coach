$ErrorActionPreference = 'Stop'
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $nodeCommand) {
    # Node.js is installed here by default, but PATH may not be refreshed until the next sign-in.
    $defaultNode = Join-Path $env:ProgramFiles 'nodejs\node.exe'
    if (Test-Path -LiteralPath $defaultNode -PathType Leaf) { $nodeCommand = Get-Command $defaultNode }
}
if (-not $nodeCommand) {
    Write-Host 'Node.js was not found. Install Node.js 22 or later from https://nodejs.org'
    exit 1
}
$node = $nodeCommand.Source
$nodeMajor = [int](& $node -p "process.versions.node.split('.')[0]")
if ($nodeMajor -lt 22) {
    Write-Host "Node.js $nodeMajor is too old. Install Node.js 22 or later from https://nodejs.org"
    exit 1
}
$server = Join-Path $PSScriptRoot 'server.mjs'
$envFile = Join-Path $PSScriptRoot '.env'
$nodeOptions = @()
if (Test-Path -LiteralPath $envFile -PathType Leaf) {
    $nodeOptions += "--env-file=$envFile"
}

function Read-SessionKey([string]$Label, [string]$Name) {
    if ([Environment]::GetEnvironmentVariable($Name, 'Process')) { return }
    if ($nodeOptions.Count) {
        & $node @nodeOptions -e 'process.exit(process.env[process.argv[1]] ? 0 : 1)' $Name
        if ($LASTEXITCODE -eq 0) { return }
    }
    $secure = Read-Host "$Label (optional, Enter to skip)" -AsSecureString
    if ($secure.Length -eq 0) { return }
    $value = [System.Net.NetworkCredential]::new('', $secure).Password.Trim()
    if ($value) {
        [Environment]::SetEnvironmentVariable($Name, $value, 'Process')
        $script:addedKeys += $Name
    }
}

$addedKeys = @()
try {
    Read-SessionKey 'Gemini API key' 'GEMINI_API_KEY'
    Read-SessionKey 'Geoapify API key' 'GEOAPIFY_API_KEY'
    Write-Host 'Starting Smart Diet Coach at http://127.0.0.1:8080/'
    & $node @nodeOptions $server
} finally {
    foreach ($name in $addedKeys) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
}
