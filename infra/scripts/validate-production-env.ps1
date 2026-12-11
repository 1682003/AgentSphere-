param(
    [string]$EnvironmentFile = ".env.production"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $EnvironmentFile)) {
    throw "Missing $EnvironmentFile."
}

$values = @{}

Get-Content $EnvironmentFile | ForEach-Object {
    $line = $_.Trim()

    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
        $parts = $line.Split("=", 2)
        $values[$parts[0].Trim()] = $parts[1].Trim()
    }
}

$required = @(
    "NODE_ENV",
    "POSTGRES_DB",
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "JWT_ACCESS_SECRET",
    "JWT_REFRESH_SECRET",
    "MODEL_GATEWAY_SERVICE_TOKEN",
    "MODEL_GATEWAY_ENV",
    "MODEL_GATEWAY_PROVIDER",
    "MODEL_GATEWAY_FALLBACK_PROVIDER",
    "MODEL_GATEWAY_ALLOW_MOCK_IN_PRODUCTION",
    "DOMAIN_NAME",
    "PUBLIC_WEB_ORIGIN",
    "NEXT_PUBLIC_API_URL"
)

foreach ($key in $required) {
    if (-not $values.ContainsKey($key) -or [string]::IsNullOrWhiteSpace($values[$key])) {
        throw "Missing required setting: $key"
    }

    if ($values[$key] -match "REPLACE_|CHANGE_THIS|example\.com") {
        throw "Placeholder value detected in: $key"
    }
}

if ($values.NODE_ENV -ne "production") {
    throw "NODE_ENV must be production."
}

if ($values.MODEL_GATEWAY_ENV -ne "production") {
    throw "MODEL_GATEWAY_ENV must be production."
}

foreach ($key in @(
    "JWT_ACCESS_SECRET",
    "JWT_REFRESH_SECRET",
    "MODEL_GATEWAY_SERVICE_TOKEN"
)) {
    if ($values[$key].Length -lt 32) {
        throw "$key must contain at least 32 characters."
    }
}

if ($values.JWT_ACCESS_SECRET -eq $values.JWT_REFRESH_SECRET) {
    throw "JWT secrets must be different."
}

if ($values.POSTGRES_PASSWORD -notmatch '^[a-fA-F0-9]{32,}$') {
    throw "PostgreSQL password must be at least 32 hexadecimal characters."
}

if ($values.MODEL_GATEWAY_ALLOW_MOCK_IN_PRODUCTION -ne "false") {
    throw "Mock inference must be disabled in production."
}

$primary = $values.MODEL_GATEWAY_PROVIDER.ToLowerInvariant()
$fallback = $values.MODEL_GATEWAY_FALLBACK_PROVIDER.ToLowerInvariant()

if ($primary -notin @("openai", "anthropic")) {
    throw "Production primary provider must be openai or anthropic."
}

if ($fallback -notin @("none", "openai", "anthropic")) {
    throw "Production fallback must be none, openai, or anthropic."
}

if ($primary -eq "openai" -and [string]::IsNullOrWhiteSpace($values.OPENAI_API_KEY)) {
    throw "OPENAI_API_KEY is required for the OpenAI provider."
}

if ($primary -eq "anthropic" -and [string]::IsNullOrWhiteSpace($values.ANTHROPIC_API_KEY)) {
    throw "ANTHROPIC_API_KEY is required for the Anthropic provider."
}

if ($fallback -eq "openai" -and [string]::IsNullOrWhiteSpace($values.OPENAI_API_KEY)) {
    throw "OPENAI_API_KEY is required for the OpenAI fallback."
}

if ($fallback -eq "anthropic" -and [string]::IsNullOrWhiteSpace($values.ANTHROPIC_API_KEY)) {
    throw "ANTHROPIC_API_KEY is required for the Anthropic fallback."
}

if ($primary -eq $fallback -and $fallback -ne "none") {
    throw "Primary and fallback providers must be different."
}

if ($primary -eq "openai" -and [string]::IsNullOrWhiteSpace($values.OPENAI_MODEL)) {
    throw "OPENAI_MODEL is required."
}

if (($primary -eq "anthropic" -or $fallback -eq "anthropic") -and
    [string]::IsNullOrWhiteSpace($values.ANTHROPIC_MODEL)) {
    throw "ANTHROPIC_MODEL is required."
}

$domain = $values.DOMAIN_NAME

if ($domain -notmatch '^(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?$') {
    throw "DOMAIN_NAME is invalid."
}

if ($values.PUBLIC_WEB_ORIGIN -ne "https://$domain") {
    throw "PUBLIC_WEB_ORIGIN must equal https://$domain."
}

if ($values.NEXT_PUBLIC_API_URL -ne "https://$domain/api/v1") {
    throw "NEXT_PUBLIC_API_URL must equal https://$domain/api/v1."
}

Write-Host "Production environment validation PASSED." -ForegroundColor Green
Write-Host "Primary provider: $primary"
Write-Host "Fallback provider: $fallback"
Write-Host "Secrets and credentials: structurally valid."
