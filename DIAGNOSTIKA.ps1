$ErrorActionPreference = 'Continue'
Set-Location $PSScriptRoot
$ports = @(8000..8009)
$homeDir = if ($env:OPENJARVIS_HOME) { $env:OPENJARVIS_HOME } elseif ($env:XDG_DATA_HOME) { Join-Path $env:XDG_DATA_HOME 'openjarvis' } else { Join-Path $HOME '.openjarvis' }
$state = Join-Path $homeDir 'ports.json'
if (Test-Path $state) {
    try {
        $p = Get-Content $state -Raw | ConvertFrom-Json
        Write-Host "Published API: $($p.api); HUD: $($p.hud)"
        if ($p.api -as [int]) { $ports = @([int]$p.api) + $ports }
    } catch { Write-Host 'Invalid ports.json' }
} else { Write-Host 'ports.json missing' }
foreach ($port in ($ports | Select-Object -Unique)) {
    $base = "http://127.0.0.1:$port"
    try {
        $schema = Invoke-RestMethod "$base/openapi.json" -TimeoutSec 3 -ErrorAction Stop
        Write-Host "API $port : $($schema.info.title)"
        foreach ($route in @('/v1/ultron/pilot','/v1/ultron/health','/v1/ultron/stats','/v1/ultron/team/providers','/v1/ultron/slovak')) {
            $exists = $null -ne $schema.paths.PSObject.Properties[$route]
            Write-Host "  $route : registered=$exists"
            if ($exists -and $route -ne '/v1/ultron/pilot') {
                try {
                    $null = Invoke-RestMethod "$base$route" -TimeoutSec 15 -ErrorAction Stop
                    Write-Host '    GET OK'
                } catch {
                    if ($_.Exception.Response) { Write-Host "    HTTP $([int]$_.Exception.Response.StatusCode)" } else { Write-Host '    Connection or timeout error' }
                }
            }
        }
    } catch { Write-Host "API $port : unavailable or no OpenAPI schema" }
}
Write-Host "Desktop control disabled flag: $env:ULTRON_DISABLE_DESKTOP_CONTROL"
Write-Host 'Read-only diagnostics complete. No Pilot actions executed and no API keys printed.'
