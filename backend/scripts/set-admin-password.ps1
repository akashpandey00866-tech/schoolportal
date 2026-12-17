<#
.SYNOPSIS
  Set or verify the owner/super-admin password without relying on npm or
  Node's interactive readline. Useful on Windows when `npm run
  admin:set-password` cannot keep a hidden prompt open.

.EXAMPLE
  .\scripts\set-admin-password.ps1

.EXAMPLE
  .\scripts\set-admin-password.ps1 -Verify
#>
param(
  [switch]$Verify
)

$ErrorActionPreference = 'Stop'
$backendRoot = Split-Path -Parent $PSScriptRoot
$scriptPath = Join-Path $backendRoot 'src\scripts\setAdminPassword.js'
$exitCode = 0
$firstPlain = $null
$secondPlain = $null

function ConvertTo-PlainText {
  param([System.Security.SecureString]$SecureString)

  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureString)
  try {
    return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  }
  finally {
    [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
  }
}

Push-Location $backendRoot
try {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error 'Node.js was not found on PATH. Open a new terminal or install Node.js.'
    $exitCode = 1
  }
  else {
    if ($Verify) {
      $firstSecure = Read-Host -AsSecureString 'Enter current admin password to verify (input hidden)'
      $firstPlain = ConvertTo-PlainText $firstSecure

      if ([string]::IsNullOrEmpty($firstPlain)) {
        Write-Error 'No password was entered. Nothing was changed.'
        $exitCode = 1
      }
      else {
        $env:ADMIN_PASSWORD = $firstPlain
        try {
          & node $scriptPath --verify
          $exitCode = $LASTEXITCODE
        }
        finally {
          Remove-Item Env:\ADMIN_PASSWORD -ErrorAction SilentlyContinue
        }
      }
    }
    else {
      $firstSecure = Read-Host -AsSecureString 'Enter new admin password (input hidden)'
      $secondSecure = Read-Host -AsSecureString 'Confirm new admin password (input hidden)'
      $firstPlain = ConvertTo-PlainText $firstSecure
      $secondPlain = ConvertTo-PlainText $secondSecure

      if ([string]::IsNullOrEmpty($firstPlain)) {
        Write-Error 'No password was entered. Nothing was changed.'
        $exitCode = 1
      }
      elseif ($firstPlain -ne $secondPlain) {
        Write-Error 'Passwords do not match. Nothing was changed.'
        $exitCode = 1
      }
      else {
        $env:ADMIN_NEW_PASSWORD = $firstPlain
        try {
          & node $scriptPath
          $exitCode = $LASTEXITCODE
        }
        finally {
          Remove-Item Env:\ADMIN_NEW_PASSWORD -ErrorAction SilentlyContinue
        }
      }
    }
  }
}
finally {
  Remove-Item Env:\ADMIN_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:\ADMIN_NEW_PASSWORD -ErrorAction SilentlyContinue
  $firstPlain = $null
  $secondPlain = $null
  Pop-Location
}

exit $exitCode
