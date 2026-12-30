# For the local admin@demo.invalid fixture only. Run with -Reset after activation.
param([switch]$Reset)

$ErrorActionPreference = 'Stop'
$previousPassword = $env:SMS_LOCAL_ACCOUNT_PASSWORD
$previousPermission = $env:SMS_ALLOW_LOCAL_ACCOUNT
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $first = Read-Host 'New local admin password (15-128 characters)' -AsSecureString
    $second = Read-Host 'Confirm password' -AsSecureString
    $password = [System.Net.NetworkCredential]::new('', $first).Password
    if (-not [string]::Equals($password, [System.Net.NetworkCredential]::new('', $second).Password)) {
        throw 'The passwords did not match. Try again.'
    }
    $length = [regex]::Replace($password, '[\uD800-\uDBFF][\uDC00-\uDFFF]', 'x').Length
    if ($length -lt 15 -or $length -gt 128) {
        throw 'Use 15-128 characters.'
    }
    $env:SMS_LOCAL_ACCOUNT_PASSWORD = $password
    $env:SMS_ALLOW_LOCAL_ACCOUNT = '1'
    $options = @(if ($Reset) { '--reset' })
    & .\node_modules\.bin\tsx.cmd scripts/provision-local-account.ts admin @options
    if ($LASTEXITCODE -ne 0) {
        throw 'Check the local database and account status. Use -Reset only for an already active admin.'
    }
} finally {
    $env:SMS_LOCAL_ACCOUNT_PASSWORD = $previousPassword
    $env:SMS_ALLOW_LOCAL_ACCOUNT = $previousPermission
    Remove-Variable password, first, second -ErrorAction SilentlyContinue
    Pop-Location
}
