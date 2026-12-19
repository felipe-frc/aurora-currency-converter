<#
.SYNOPSIS
    Safely saves an API credential for Aurora FX using Windows DPAPI (Export-Clixml).
.DESCRIPTION
    Validates that the secret is at least 8 characters and contains no control characters
    (preventing the Windows Read-Host -AsSecureString Ctrl+V capture bug). Never prints the secret.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("Postgres", "CoinGecko", "EIA", "BLS", "BEA", "NeonDirect", "NeonPooled", "UpstashRedis")]
    [string]$Provider
)

$ErrorActionPreference = "Stop"
$secDir = Join-Path $env:LOCALAPPDATA "AuroraFX\Secrets"
if (-not (Test-Path $secDir)) {
    New-Item -ItemType Directory -Path $secDir -Force | Out-Null
}

Write-Host "Saving DPAPI credential for provider '$Provider'." -ForegroundColor Cyan
Write-Host "Tip: In Windows Terminal / PowerShell, paste using Right-Click or Shift+Insert (avoid Ctrl+V in masked prompts)." -ForegroundColor Yellow

$secure = Read-Host -Prompt "Enter API key for $Provider" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
    if ([string]::IsNullOrWhiteSpace($plain) -or $plain.Trim().Length -lt 8) {
        throw "API key appears empty or too short (< 8 characters). No file was overwritten."
    }
    foreach ($ch in $plain.Trim().ToCharArray()) {
        if ([char]::IsControl($ch)) {
            throw "API key contains control characters (e.g. from Ctrl+V in Read-Host). Use Right-Click or Shift+Insert instead."
        }
    }
    $cleanSecure = ConvertTo-SecureString $plain.Trim() -AsPlainText -Force
    $cred = New-Object System.Management.Automation.PSCredential($Provider, $cleanSecure)
    $targetPath = Join-Path $secDir "$Provider.xml"
    $cred | Export-Clixml -Path $targetPath
    Write-Host "DPAPI credential saved securely to $targetPath (length=$($plain.Trim().Length))." -ForegroundColor Green
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    $plain = $null
}
