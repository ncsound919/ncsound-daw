<#
.SYNOPSIS
Post-install verification for RELEASE-GATES.md Gate 3. Run inside the clean VM after installing.

.EXAMPLE
  .\tools\verify-gate3-vm.ps1 -InstallDir "C:\Program Files\NCSound DAW"
#>
[CmdletBinding()]
param(
  [string]$InstallDir = "C:\Program Files\NCSound DAW",
  [string]$CommonVst3Dir = "$env:CommonProgramFiles\VST3"
)

$ErrorActionPreference = "Continue"
$failures = New-Object System.Collections.Generic.List[string]
function Check([string]$Name, [scriptblock]$Test) {
  try {
    $ok = & $Test
    if ($ok) { Write-Host "[PASS] $Name" }
    else { Write-Host "[FAIL] $Name"; $script:failures.Add($Name) }
  } catch {
    Write-Host "[FAIL] $Name :: $($_.Exception.Message)"
    $script:failures.Add($Name)
  }
}

Write-Host "== Gate 3 VM verification =="
Write-Host "InstallDir: $InstallDir"
Write-Host "CommonVst3Dir: $CommonVst3Dir"

Check "Install dir exists" { Test-Path $InstallDir }
Check "NCSound Music Hub.exe exists" { Test-Path (Join-Path $InstallDir "NCSound Music Hub.exe") }
Check "LICENSE exists" { Test-Path (Join-Path $InstallDir "LICENSE") }
Check "THIRD-PARTY-NOTICES.md exists" { Test-Path (Join-Path $InstallDir "THIRD-PARTY-NOTICES.md") }
Check "MSVC runtime DLL present" { Test-Path (Join-Path $InstallDir "vcruntime140.dll") }
Check "Common Files VST3 Chop Station exists" { Test-Path (Join-Path $CommonVst3Dir "Chop Station.vst3") }
Check "Common Files VST3 808 Designer exists" { Test-Path (Join-Path $CommonVst3Dir "808 Designer.vst3") }

Check "WebView2 runtime registry present" {
  $paths = @(
    "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}",
    "HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
  )
  foreach ($p in $paths) {
    if (Test-Path $p) {
      $pv = (Get-ItemProperty -Path $p -ErrorAction SilentlyContinue).pv
      if ($pv) { return $true }
    }
  }
  return $false
}

Check "VC++ 2015-2022 x64 redistributable registry present" {
  $keys = @(
    "HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64",
    "HKLM:\SOFTWARE\WOW6432Node\Microsoft\VisualStudio\14.0\VC\Runtimes\x64"
  )
  foreach ($k in $keys) {
    if (Test-Path $k) {
      $installed = (Get-ItemProperty -Path $k -ErrorAction SilentlyContinue).Installed
      if ($installed -eq 1) { return $true }
    }
  }
  return $false
}

$signtool = Get-Command signtool.exe -ErrorAction SilentlyContinue
if ($signtool) {
  Check "Installer/app signature verifies (if signed)" {
    & $signtool.Source verify /pa (Join-Path $InstallDir "NCSound Music Hub.exe") | Out-Null
    return $LASTEXITCODE -eq 0
  }
} else {
  Write-Host "[SKIP] Signature verification (signtool not found)"
}

Write-Host ""
if ($failures.Count -eq 0) {
  Write-Host "GATE 3 VM CHECK: PASS"
  exit 0
}
Write-Host "GATE 3 VM CHECK: FAIL ($($failures.Count))"
$failures | ForEach-Object { Write-Host " - $_" }
exit 1