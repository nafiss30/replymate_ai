$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $projectRoot ".env.local"
$tsxPath = Join-Path $projectRoot "node_modules\.bin\tsx.cmd"

if (-not (Test-Path -LiteralPath $envPath)) {
  throw ".env.local was not found. Create it from .env.example first."
}

if (-not (Test-Path -LiteralPath $tsxPath)) {
  throw "Project dependencies are missing. Run npm.cmd install first."
}

$firstSecure = Read-Host "Enter your NEW owner password" -AsSecureString
$secondSecure = Read-Host "Enter the SAME password again" -AsSecureString
$firstPassword = [System.Net.NetworkCredential]::new("", $firstSecure).Password
$secondPassword = [System.Net.NetworkCredential]::new("", $secondSecure).Password

try {
  if ($firstPassword -cne $secondPassword) {
    throw "The passwords did not match. Nothing was changed."
  }

  if ($firstPassword.Length -lt 12 -or $firstPassword.Length -gt 200) {
    throw "Use a password between 12 and 200 characters. Nothing was changed."
  }

  $env:REPLYMATE_PASSWORD_TO_HASH = $firstPassword
  $hashOutput = & $tsxPath (Join-Path $projectRoot "scripts\hash-password.ts")
  if ($LASTEXITCODE -ne 0) {
    throw "Password hashing failed. Nothing was changed."
  }

  $hash = [string]($hashOutput | Select-Object -Last 1)
  if ($hash -notmatch '^scrypt\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{86}$') {
    throw "The generated password hash was invalid. Nothing was changed."
  }

  $escapedHash = $hash.Replace('$', '\$')
  $lines = [System.IO.File]::ReadAllLines($envPath)
  $hashLineFound = $false

  for ($index = 0; $index -lt $lines.Length; $index++) {
    if ($lines[$index].StartsWith("OWNER_PASSWORD_HASH=")) {
      $lines[$index] = "OWNER_PASSWORD_HASH=$escapedHash"
      $hashLineFound = $true
      break
    }
  }

  if (-not $hashLineFound) {
    $lines = @($lines) + "OWNER_PASSWORD_HASH=$escapedHash"
  }

  [System.IO.File]::WriteAllLines(
    $envPath,
    [string[]]$lines,
    [System.Text.UTF8Encoding]::new($false)
  )

  Write-Host "OWNER PASSWORD UPDATED" -ForegroundColor Green
  Write-Host "Restart the development server before logging in." -ForegroundColor Yellow
}
finally {
  $firstPassword = $null
  $secondPassword = $null
  $hash = $null
  $escapedHash = $null
  Remove-Item Env:REPLYMATE_PASSWORD_TO_HASH -ErrorAction SilentlyContinue
}
