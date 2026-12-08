param(
    [switch]$NoBrowser,
    [switch]$PromptForGeminiKey,
    [string]$PublicOrigin
)

$ErrorActionPreference = 'Stop'
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
$node = if ($nodeCommand) {
    $nodeCommand.Source
} else {
    $registeredInstall = (Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Node.js' -ErrorAction SilentlyContinue).InstallPath
    $installDirs = @($registeredInstall, (Join-Path $env:ProgramFiles 'nodejs'),
        (Join-Path $PSScriptRoot '.runtime\node')) | Where-Object { $_ }
    foreach ($directory in $installDirs) {
        $installedNode = Join-Path $directory 'node.exe'
        if (Test-Path -LiteralPath $installedNode -PathType Leaf) { $installedNode; break }
    }
}
if (-not $node) {
    Write-Host 'Node.js was not found. Install Node.js 22.13 or later from https://nodejs.org'
    exit 1
}
$nodeVersion = [version](& $node -p "process.versions.node")
if ($nodeVersion -lt [version]'22.13.0') {
    Write-Host "Node.js $nodeVersion is too old. Install Node.js 22.13 or later from https://nodejs.org"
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
$previousHostSettings = @{}
$serverArgs = @()
if (-not $NoBrowser) { $serverArgs += '--open' }
$exitCode = 1
try {
    if ($PublicOrigin) {
        $site = [Uri]$PublicOrigin
        if (-not $site.IsAbsoluteUri -or $site.Scheme -ne 'https' -or
            $site.AbsolutePath -ne '/' -or $site.Query -or $site.Fragment -or $site.UserInfo) {
            throw 'PublicOrigin must be an HTTPS origin without a path, query or credentials.'
        }
        $origin = $site.GetLeftPart([System.UriPartial]::Authority)
        $hostSettings = @{
            DIET_HOST = '127.0.0.1'
            DIET_PUBLIC_ORIGIN = $origin
            DIET_DATA_DIR = Join-Path $PSScriptRoot '.runtime'
            DIET_GOOGLE_REDIRECT_URI = "$origin/api/account/google/callback"
            PORT = '8080'
        }
        foreach ($name in $hostSettings.Keys) {
            $previousHostSettings[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
            [Environment]::SetEnvironmentVariable($name, $hostSettings[$name], 'Process')
        }
    }
    if ($PromptForGeminiKey) { Read-SessionKey 'Gemini API key' 'GEMINI_API_KEY' }
    & $node @nodeOptions $server @serverArgs
    $exitCode = $LASTEXITCODE
} finally {
    foreach ($name in $addedKeys) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
    foreach ($name in $previousHostSettings.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previousHostSettings[$name], 'Process')
    }
}
exit $exitCode
