<#
.SYNOPSIS
Signs NCSound DAW release artifacts with signtool.

.DESCRIPTION
Signs one or more files using an Authenticode certificate. Use this on a release
machine before publishing artifacts. CPack has no built-in NSIS signing hook, so
sign after packaging; for binaries inside the installer, sign them before
packaging/rebuilding the installer.

.EXAMPLE
  .\tools\sign-release.ps1 -Thumbprint ABCD... -Files build\pkg\ncsound-daw-0.1.0-AMD64.exe

.EXAMPLE
  .\tools\sign-release.ps1 -PfxPath .\cert.pfx -PfxPassword (Read-Host -AsSecureString) -Files build\pkg\*.exe
#>
[CmdletBinding()]
param(
  [string]$Thumbprint,
  [string]$PfxPath,
  [SecureString]$PfxPassword,
  [string]$TimestampUrl = "http://timestamp.digicert.com",
  [string]$DigestAlgorithm = "SHA256",
  [string]$Signtool,
  [Parameter(Mandatory = $true)]
  [string[]]$Files
)

$ErrorActionPreference = "Stop"

if (-not $Thumbprint -and -not $PfxPath) {
  throw "Provide -Thumbprint or -PfxPath."
}

if (-not $Signtool) {
  $candidates = @(
    "C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64\signtool.exe",
    "C:\Program Files (x86)\Windows Kits\10\bin\10.0.22621.0\x64\signtool.exe"
  )
  $Signtool = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $Signtool) {
    $cmd = Get-Command signtool.exe -ErrorAction SilentlyContinue
    if ($cmd) { $Signtool = $cmd.Source }
  }
}
if (-not $Signtool -or -not (Test-Path $Signtool)) {
  throw "signtool.exe not found. Install Windows SDK or pass -Signtool."
}

$resolved = @()
foreach ($pattern in $Files) {
  $resolved += @(Get-Item $pattern -ErrorAction Stop | Select-Object -ExpandProperty FullName)
}
$resolved = $resolved | Select-Object -Unique
if ($resolved.Count -eq 0) { throw "No files matched." }

foreach ($file in $resolved) {
  $args = @("sign", "/fd", $DigestAlgorithm, "/tr", $TimestampUrl, "/td", $DigestAlgorithm)
  if ($Thumbprint) {
    $args += @("/sha1", $Thumbprint)
  } else {
    $args += @("/f", $PfxPath)
    if ($PfxPassword) {
      $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($PfxPassword)
      try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
      $args += @("/p", $plain)
    }
  }
  $args += $file

  Write-Host "Signing $file"
  & $Signtool @args
  if ($LASTEXITCODE -ne 0) { throw "signtool sign failed for $file (exit $LASTEXITCODE)" }

  & $Signtool verify /pa $file | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "signtool verify failed for $file (exit $LASTEXITCODE)" }
}

Write-Host "Signed $($resolved.Count) file(s)."