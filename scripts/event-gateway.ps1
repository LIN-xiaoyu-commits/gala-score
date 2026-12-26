# Event gateway: starts the local ballot backend, publishes it through an SSH
# tunnel, writes the current public backend URL into the GitHub Pages config,
# and keeps both sides alive. ASCII-only for Windows PowerShell 5.1.
param(
  [int]$Port = 8789,
  [string]$ProjectRoot = ''
)

$ErrorActionPreference = 'Stop'
if (-not $ProjectRoot) {
  $ProjectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
}
Set-Location -LiteralPath $ProjectRoot

$eventUrl = 'https://lin-xiaoyu-commits.github.io/gala-score'
$pagesOrigin = 'https://lin-xiaoyu-commits.github.io'
$repo = 'LIN-xiaoyu-commits/gala-score'
$credentialTarget = 'GitHub - https://api.github.com/LIN-xiaoyu-commits'

$logDir = Join-Path $ProjectRoot 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$logFile = Join-Path $logDir 'event-gateway.log'
$backendOut = Join-Path $logDir 'backend.out.log'
$backendErr = Join-Path $logDir 'backend.err.log'
$tunnelOut = Join-Path $logDir 'tunnel.out.log'
$tunnelErr = Join-Path $logDir 'tunnel.err.log'

function Write-Log {
  param([string]$Message)
  $line = '[{0}] {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
  Write-Host $line
  try { Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8 } catch {}
}

function Test-Backend {
  try {
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/health" -UseBasicParsing -TimeoutSec 3
    return ($response.StatusCode -eq 200 -and $response.Content -match '"ok":true')
  } catch {
    return $false
  }
}

function Test-PublicBackend {
  param([string]$Url)
  try {
    $response = Invoke-WebRequest -Uri "$Url/api/health" -UseBasicParsing -TimeoutSec 5
    return ($response.StatusCode -eq 200 -and $response.Content -match '"ok":true')
  } catch {
    return $false
  }
}

function Read-FileShared {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return '' }
  try {
    $stream = [System.IO.File]::Open($Path, 'Open', 'Read', 'ReadWrite')
    try {
      $reader = New-Object System.IO.StreamReader($stream)
      return $reader.ReadToEnd()
    } finally {
      $stream.Dispose()
    }
  } catch {
    return ''
  }
}

function Start-Backend {
  $node = (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
  if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }
  if (-not (Test-Path -LiteralPath $node)) {
    Write-Log 'ERROR: node.exe was not found.'
    return $false
  }
  Remove-Item -LiteralPath $backendOut, $backendErr -Force -ErrorAction SilentlyContinue
  $env:NODE_ENV = 'production'
  $env:PORT = [string]$Port
  $env:HOST = '127.0.0.1'
  $env:PUBLIC_URL = $eventUrl
  $env:CORS_ORIGIN = $pagesOrigin
  $env:DATABASE_PATH = './data/live.db'
  $process = Start-Process -FilePath $node -ArgumentList @('server/src/index.js') -WorkingDirectory $ProjectRoot -WindowStyle Hidden -RedirectStandardOutput $backendOut -RedirectStandardError $backendErr -PassThru
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 1
    if (Test-Backend) {
      Write-Log "Backend ready (pid $($process.Id), port $Port)."
      return $true
    }
    if ($process.HasExited) { break }
  }
  $details = (Read-FileShared $backendErr).Trim()
  if ($details.Length -gt 600) { $details = $details.Substring($details.Length - 600) }
  Write-Log ("ERROR: backend did not become ready. " + $details)
  return $false
}

function Start-TunnelOnce {
  param([string]$Provider)
  $ssh = (Get-Command ssh.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
  if (-not $ssh) { $ssh = Join-Path $env:SystemRoot 'System32\OpenSSH\ssh.exe' }
  if (-not (Test-Path -LiteralPath $ssh)) {
    Write-Log 'ERROR: ssh.exe was not found.'
    return $null
  }
  $node = (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
  if (-not $node) { $node = 'C:\Program Files\nodejs\node.exe' }
  Remove-Item -LiteralPath $tunnelOut, $tunnelErr -Force -ErrorAction SilentlyContinue
  $startFile = $ssh
  if ($Provider -eq 'tunnelmole') {
    $tmole = Join-Path $ProjectRoot 'node_modules\tunnelmole\dist\bin\tunnelmole.js'
    if (-not (Test-Path -LiteralPath $tmole)) {
      Write-Log 'WARN: local tunnelmole package is not installed.'
      return $null
    }
    $arguments = @(('"' + $tmole + '"'), [string]$Port)
    $startFile = $node
    $pattern = 'https://[A-Za-z0-9-]+\.tunnelmole\.net'
  } elseif ($Provider -eq 'localhost.run') {
    $arguments = @(
      '-T',
      '-o', 'StrictHostKeyChecking=no',
      '-o', 'UserKnownHostsFile=NUL',
      '-o', 'BatchMode=yes',
      '-o', 'ServerAliveInterval=30',
      '-o', 'ServerAliveCountMax=3',
      '-o', 'ExitOnForwardFailure=yes',
      '-R', "80:127.0.0.1:$Port",
      'nokey@localhost.run'
    )
    $pattern = 'https://[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.lhr\.life'
  } else {
    $arguments = @(
      '-o', 'StrictHostKeyChecking=no',
      '-o', 'UserKnownHostsFile=NUL',
      '-o', 'BatchMode=yes',
      '-o', 'ServerAliveInterval=30',
      '-o', 'ServerAliveCountMax=3',
      '-o', 'ExitOnForwardFailure=yes',
      '-R', "80:127.0.0.1:$Port",
      'serveo.net'
    )
    $pattern = 'https://[A-Za-z0-9-]+\.serveousercontent\.com'
  }
  $process = Start-Process -FilePath $startFile -ArgumentList $arguments -WorkingDirectory $ProjectRoot -WindowStyle Hidden -RedirectStandardOutput $tunnelOut -RedirectStandardError $tunnelErr -PassThru
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 750
    $text = (Read-FileShared $tunnelErr) + "`n" + (Read-FileShared $tunnelOut)
    $match = [regex]::Match($text, $pattern)
    if ($match.Success) {
      Write-Log ("Tunnel ready via $Provider`: " + $match.Value + " (pid $($process.Id)).")
      return [pscustomobject]@{ Process = $process; Url = $match.Value; Provider = $Provider }
    }
    if ($process.HasExited) { break }
  }
  if (-not $process.HasExited) {
    try { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue } catch {}
  }
  $details = (Read-FileShared $tunnelErr).Trim()
  if ($details.Length -gt 400) { $details = $details.Substring($details.Length - 400) }
  Write-Log ("WARN: provider $Provider did not provide a URL. " + $details)
  return $null
}

function Start-Tunnel {
  foreach ($provider in @('tunnelmole', 'localhost.run', 'serveo.net')) {
    $result = Start-TunnelOnce -Provider $provider
    if ($null -ne $result) { return $result }
  }
  return $null
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class GalaEventCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public int Flags;
    public int Type;
    public string TargetName;
    public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize;
    public IntPtr CredentialBlob;
    public int Persist;
    public int AttributeCount;
    public IntPtr Attributes;
    public string TargetAlias;
    public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool CredRead(string target, int type, int reservedFlag, out IntPtr credentialPtr);
  [DllImport("advapi32.dll", SetLastError = true)]
  public static extern void CredFree(IntPtr credentialPtr);
  public static string ReadToken(string target) {
    IntPtr ptr;
    if (!CredRead(target, 1, 0, out ptr)) throw new Exception("CredRead failed");
    try {
      CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(ptr, typeof(CREDENTIAL));
      byte[] bytes = new byte[c.CredentialBlobSize];
      Marshal.Copy(c.CredentialBlob, bytes, 0, bytes.Length);
      return System.Text.Encoding.ASCII.GetString(bytes).TrimEnd('\0');
    } finally {
      CredFree(ptr);
    }
  }
}
'@

function Get-GitHubToken {
  if ($env:GALA_GITHUB_TOKEN) { return $env:GALA_GITHUB_TOKEN }
  try {
    return [GalaEventCred]::ReadToken($credentialTarget)
  } catch {
    return $null
  }
}

function Set-PagesApiConfig {
  param([string]$ApiBase)
  $token = Get-GitHubToken
  if (-not $token) {
    Write-Log 'ERROR: no GitHub token available; cannot update GitHub Pages api-config.json.'
    return $false
  }
  $headers = @{
    Authorization = "Bearer $token"
    'User-Agent' = 'gala-event-gateway'
    Accept = 'application/vnd.github+json'
  }
  $uri = "https://api.github.com/repos/$repo/contents/api-config.json"
  $body = @{ apiBase = $ApiBase } | ConvertTo-Json -Compress
  $content = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($body + "`n"))
  for ($attempt = 1; $attempt -le 4; $attempt++) {
    try {
      $current = Invoke-RestMethod -Uri ($uri + '?ref=gh-pages') -Headers $headers -TimeoutSec 20
      $payload = @{
        message = 'Update event backend address'
        content = $content
        branch = 'gh-pages'
        sha = $current.sha
      } | ConvertTo-Json -Compress
      $null = Invoke-RestMethod -Uri $uri -Method Put -Headers $headers -Body ([System.Text.Encoding]::UTF8.GetBytes($payload)) -ContentType 'application/json' -TimeoutSec 30
      Write-Log ("GitHub Pages api-config.json updated. Pages may take 30-60 seconds to serve it; refresh open pages.")
      return $true
    } catch {
      Write-Log ("WARN: GitHub Pages update attempt $attempt failed: " + $_.Exception.Message)
      Start-Sleep -Seconds 4
    }
  }
  return $false
}

$mutex = $null
$owned = $false
try {
  $mutex = New-Object System.Threading.Mutex($false, 'Global\GalaScoreEventGateway_v1')
  $owned = $mutex.WaitOne(0)
} catch {
  $owned = $false
}
if (-not $owned) {
  Write-Host 'Gala event gateway is already running.'
  exit 0
}

Write-Log '=== Gala event gateway starting ==='
if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot '.env'))) {
  Write-Log 'ERROR: .env is missing. Copy .env.example to .env and set ADMIN_PASSWORD.'
  exit 1
}

$tunnel = $null
$pagesSynced = $false
$tunnelFailures = 0
$lastTunnelCheck = Get-Date

while ($true) {
  try {
    if (-not (Test-Backend)) {
      Write-Log 'Backend is not responding; starting it.'
      $started = Start-Backend
      if (-not $started) {
        Start-Sleep -Seconds 15
        continue
      }
    }

    if ($null -eq $tunnel -or $tunnel.Process.HasExited) {
      if ($null -ne $tunnel) {
        Write-Log 'Tunnel closed; reconnecting.'
      }
      $tunnel = Start-Tunnel
      $pagesSynced = $false
      $tunnelFailures = 0
      $lastTunnelCheck = Get-Date
      if ($null -eq $tunnel) {
        Write-Log 'Tunnel start failed; retrying in 15 seconds.'
        Start-Sleep -Seconds 15
        continue
      }
    }

    if ($null -ne $tunnel -and (-not $pagesSynced)) {
      $pagesSynced = Set-PagesApiConfig $tunnel.Url
      if (-not $pagesSynced) {
        Write-Log 'GitHub Pages address update failed; will retry.'
      }
    }

    if ($null -ne $tunnel -and ((Get-Date) - $lastTunnelCheck).TotalSeconds -ge 20) {
      $lastTunnelCheck = Get-Date
      if (Test-PublicBackend $tunnel.Url) {
        $tunnelFailures = 0
      } else {
        $tunnelFailures++
        Write-Log ("Public health check failed ($tunnelFailures/3).")
        if ($tunnelFailures -ge 3) {
          Write-Log 'Tunnel is unhealthy; restarting it.'
          try { Stop-Process -Id $tunnel.Process.Id -Force -ErrorAction SilentlyContinue } catch {}
          $tunnel = $null
          $pagesSynced = $false
          $tunnelFailures = 0
        }
      }
    }
  } catch {
    Write-Log ("WARN: gateway loop error: " + $_.Exception.Message)
  }

  if (-not $pagesSynced) {
    Start-Sleep -Seconds 30
  } else {
    Start-Sleep -Seconds 5
  }
}
