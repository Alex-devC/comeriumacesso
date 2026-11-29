$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
& node --require ts-node/register src/access/provision.ts --check-operational
if ($LASTEXITCODE -eq 0) { exit 0 }
if ($LASTEXITCODE -ne 2) { throw 'Nao foi possivel verificar o provisionamento.' }
$fullName = Read-Host 'Nome completo'
$username = Read-Host 'Nome de usuario'
$securePassword = Read-Host 'Senha inicial (entrada oculta)' -AsSecureString
$credential = New-Object System.Net.NetworkCredential('', $securePassword)
$previousTarget = $env:PROVISION_DATABASE
try {
  $env:PROVISION_DATABASE = 'comerium_acesso'
  $start = New-Object System.Diagnostics.ProcessStartInfo
  $start.FileName = (Get-Command node).Source
  $start.Arguments = '--require ts-node/register src/access/provision.ts'
  $start.WorkingDirectory = (Get-Location).Path
  $start.UseShellExecute = $false
  $start.CreateNoWindow = $true
  $start.RedirectStandardInput = $true
  $process = [System.Diagnostics.Process]::Start($start)
  $payload = @{ full_name = $fullName; username = $username; password = $credential.Password; provision_platform_admin = $true } | ConvertTo-Json -Compress
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($payload)
  $inputStream = $process.StandardInput.BaseStream
  $inputStream.Write($bytes, 0, $bytes.Length)
  $inputStream.Flush()
  $inputStream.Close()
  $process.WaitForExit()
  if ($process.ExitCode -ne 0) { throw 'Provisionamento recusado.' }
} finally {
  $env:PROVISION_DATABASE = $previousTarget
  if ($bytes) { [Array]::Clear($bytes, 0, $bytes.Length) }
  if ($process) { $process.Dispose() }
  $payload = $null
  $credential = $null
  $securePassword.Dispose()
}
