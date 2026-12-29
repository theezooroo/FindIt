<#
.SYNOPSIS
    Safely allowlists the current public IPv4 address in MongoDB Atlas (if needed)
    and starts the FindIt Express backend without watch mode.

.DESCRIPTION
    Local development helper for Windows PowerShell 5.1+.
    - Uses the authenticated Atlas CLI UserAccount profile ("findit") for IP management.
    - Never adds 0.0.0.0/0 or broad CIDR ranges, and never modifies or deletes existing entries.
    - Never prints authentication tokens or database credentials.
    - Refuses to proceed if an unrestricted (0.0.0.0/0 or ::/0) access list entry is detected.
    - Adds a temporary 24-hour /32 entry only when the current IP is not already allowlisted.
    - Does NOT forcibly terminate any existing process listening on port 5000.

.PARAMETER ProjectId
    MongoDB Atlas project ID.

.PARAMETER Profile
    Atlas CLI authentication profile name.

.PARAMETER Port
    Local backend HTTP port to check before starting the server.

.PARAMETER MaxPropagationRetries
    Maximum MongoDB connectivity retry attempts while Atlas propagates a new IP entry.

.PARAMETER RetryDelaySeconds
    Seconds to wait between propagation retries.
#>
[CmdletBinding()]
param(
    [string]$ProjectId = '6b32fb99eaf751cf1f34b782',
    [string]$Profile = 'findit',
    [int]$Port = 5000,
    [int]$MaxPropagationRetries = 6,
    [int]$RetryDelaySeconds = 10,
    [switch]$SkipServerStart
)

$ErrorActionPreference = 'Stop'

$script:EntryComment = 'FindIt Local Development'
$script:IpifyUrl = 'https://api.ipify.org'
$script:MaxPages = 50
$script:PageSize = 100

function Resolve-AtlasCliPath {
    $cmd = Get-Command atlas -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) {
        return $cmd.Source
    }

    $candidates = @(
        (Join-Path ${env:ProgramFiles(x86)} 'MongoDB Atlas CLI\atlas.exe'),
        (Join-Path $env:ProgramFiles 'MongoDB Atlas CLI\atlas.exe'),
        (Join-Path $env:ProgramFiles 'MongoDB\Atlas CLI\atlas.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\MongoDB Atlas CLI\atlas.exe')
    )
    $found = @($candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) })

    if ($found.Count -gt 0) {
        return $found[0]
    }

    return $null
}

function Test-Prerequisites {
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if (-not $nodeCmd) {
        throw 'Node.js is not installed or not available on PATH. Install Node.js 20+ and retry.'
    }

    $atlasPath = Resolve-AtlasCliPath
    if (-not $atlasPath) {
        throw 'MongoDB Atlas CLI ("atlas") is not installed or not found in standard paths. Install Atlas CLI and retry.'
    }

    return @{
        NodePath  = $nodeCmd.Source
        AtlasPath = $atlasPath
    }
}

function Test-ValidPublicIPv4 {
    param([string]$Candidate)

    if ([string]::IsNullOrWhiteSpace($Candidate)) {
        return $false
    }

    $trimmed = $Candidate.Trim()
    # Strict dotted-quad IPv4 without CIDR suffix, whitespace, or leading zeros.
    if ($trimmed -notmatch '^(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]{0,2})$') {
        return $false
    }

    $octets = $trimmed.Split('.') | ForEach-Object { [int]$_ }
    foreach ($o in $octets) {
        if ($o -lt 0 -or $o -gt 255) {
            return $false
        }
    }

    $parsed = $null
    if (-not [System.Net.IPAddress]::TryParse($trimmed, [ref]$parsed)) {
        return $false
    }
    if ($parsed.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork) {
        return $false
    }

    # Reject unspecified, loopback, private (RFC 1918), link-local, multicast, and broadcast addresses.
    $a = $octets[0]
    $b = $octets[1]
    if ($a -eq 0 -or $a -eq 10 -or $a -eq 127 -or $a -ge 224) { return $false }
    if ($a -eq 172 -and $b -ge 16 -and $b -le 31) { return $false }
    if ($a -eq 192 -and $b -eq 168) { return $false }
    if ($a -eq 169 -and $b -eq 254) { return $false }

    return $true
}

function Get-PublicIpAddress {
    param([int]$TimeoutSec = 10)

    try {
        $raw = Invoke-RestMethod -Uri $script:IpifyUrl -TimeoutSec $TimeoutSec -UseBasicParsing
    }
    catch {
        throw "Failed to detect public IPv4 address from $($script:IpifyUrl). Check your internet connection and retry."
    }

    $ip = ([string]$raw).Trim()
    if (-not (Test-ValidPublicIPv4 -Candidate $ip)) {
        throw "Received an invalid or non-public IPv4 address from ipify: '$ip'. Aborting for safety."
    }

    return $ip
}

function Format-SafeAtlasError {
    param(
        [string]$RawOutput,
        [int]$ExitCode,
        [string]$ProfileName
    )

    $text = [string]$RawOutput
    if ($text -match '403|FORBIDDEN|USER_UNAUTHORIZED|not authorized|permission') {
        return "Atlas CLI profile '$ProfileName' lacks permission to manage IP access lists on this project. Verify your Atlas project role."
    }
    if ($text -match '401|\bUNAUTHORIZED\b|not logged in|expired|invalid.*token|login|re-authenticate|credentials') {
        return "Atlas CLI authentication failed or expired for profile '$ProfileName'. Run: atlas auth login -P $ProfileName"
    }
    if ($text -match '404|NOT_FOUND|GROUP_NOT_FOUND') {
        return 'Atlas project was not found or is inaccessible with this profile. Verify the project ID and profile.'
    }
    if ($text -match 'timeout|timed out|dial tcp|no such host|connection refused|network') {
        return 'Network error while communicating with MongoDB Atlas API. Check internet connectivity and retry.'
    }

    return "Atlas CLI command failed (exit code $ExitCode). Verify profile '$ProfileName' with: atlas auth whoami -P $ProfileName"
}

function Invoke-AtlasCli {
    param(
        [Parameter(Mandatory = $true)][string]$AtlasPath,
        [Parameter(Mandatory = $true)][string[]]$Arguments
    )

    $previousEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $outputLines = & $AtlasPath @Arguments 2>&1
        $exitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previousEap
    }

    $combined = ($outputLines | ForEach-Object { [string]$_ }) -join "`n"
    return @{
        ExitCode = $exitCode
        Output   = $combined
    }
}

function Get-AtlasAccessListEntries {
    param(
        [Parameter(Mandatory = $true)][string]$AtlasPath,
        [Parameter(Mandatory = $true)][string]$ProjectId,
        [Parameter(Mandatory = $true)][string]$ProfileName
    )

    $allEntries = New-Object System.Collections.Generic.List[object]
    $page = 1

    while ($page -le $script:MaxPages) {
        $argsList = @(
            'accessLists', 'list',
            '--projectId', $ProjectId,
            '-P', $ProfileName,
            '--page', [string]$page,
            '--limit', [string]$script:PageSize,
            '-o', 'json'
        )

        $res = Invoke-AtlasCli -AtlasPath $AtlasPath -Arguments $argsList
        if ($res.ExitCode -ne 0) {
            throw (Format-SafeAtlasError -RawOutput $res.Output -ExitCode $res.ExitCode -ProfileName $ProfileName)
        }

        try {
            $parsed = $res.Output | ConvertFrom-Json
        }
        catch {
            throw 'Atlas CLI returned malformed JSON for the IP access list. Aborting without changes.'
        }

        if ($null -eq $parsed -or $null -eq $parsed.PSObject.Properties['results']) {
            throw 'Atlas CLI access list JSON is missing the expected "results" field. Aborting without changes.'
        }

        $pageResults = @($parsed.results)
        foreach ($entry in $pageResults) {
            $allEntries.Add($entry)
        }

        $totalCount = if ($null -ne $parsed.totalCount) { [int]$parsed.totalCount } else { $allEntries.Count }
        if ($allEntries.Count -ge $totalCount -or $pageResults.Count -lt $script:PageSize) {
            break
        }

        $page += 1
    }

    if ($page -gt $script:MaxPages) {
        throw "Atlas access list exceeded pagination safety limit ($($script:MaxPages) pages). Aborting."
    }

    return ,$allEntries.ToArray()
}

function Assert-NoUnrestrictedAccess {
    param([object[]]$Entries)

    foreach ($entry in $Entries) {
        $cidr = ([string]$entry.cidrBlock).Trim()
        $ip = ([string]$entry.ipAddress).Trim()

        if ($cidr -eq '0.0.0.0/0' -or $cidr -eq '::/0' -or $ip -eq '0.0.0.0' -or $cidr -match '/0$') {
            throw "SECURITY STOP: Unrestricted MongoDB Atlas access entry detected ($cidr$ip). Remove unrestricted entries in Atlas Network Access before using this script."
        }

        if ($cidr -match '/(\d{1,3})$') {
            $prefix = [int]$Matches[1]
            if ($prefix -lt 24) {
                Write-Warning "Detected broad CIDR entry in Atlas access list: $cidr. Prefer individual /32 developer IPs."
            }
        }
    }
}

function Test-IpEntryActive {
    param(
        [object[]]$Entries,
        [Parameter(Mandatory = $true)][string]$IpAddress
    )

    $targetCidr = "$IpAddress/32"
    $nowUtc = [DateTime]::UtcNow

    foreach ($entry in $Entries) {
        $cidr = ([string]$entry.cidrBlock).Trim()
        $ip = ([string]$entry.ipAddress).Trim()
        $matchesTarget = ($cidr -eq $targetCidr) -or ($ip -eq $IpAddress -and (-not $cidr -or $cidr -eq $targetCidr))

        if (-not $matchesTarget) {
            continue
        }

        $deleteAfterRaw = [string]$entry.deleteAfterDate
        if ([string]::IsNullOrWhiteSpace($deleteAfterRaw)) {
            # Permanent /32 entry is valid.
            return $true
        }

        $expiryUtc = [DateTime]::MinValue
        if ([DateTime]::TryParse($deleteAfterRaw, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::AdjustToUniversal, [ref]$expiryUtc)) {
            if ($expiryUtc -gt $nowUtc) {
                return $true
            }
        }
    }

    return $false
}

function Add-TemporaryAtlasIpEntry {
    param(
        [Parameter(Mandatory = $true)][string]$AtlasPath,
        [Parameter(Mandatory = $true)][string]$ProjectId,
        [Parameter(Mandatory = $true)][string]$ProfileName,
        [Parameter(Mandatory = $true)][string]$IpAddress
    )

    if (-not (Test-ValidPublicIPv4 -Candidate $IpAddress)) {
        throw "Refusing to create Atlas access list entry for invalid IPv4 address: '$IpAddress'."
    }

    $deleteAfterUtc = [DateTime]::UtcNow.AddHours(24).ToString('yyyy-MM-ddTHH:mm:ssZ', [System.Globalization.CultureInfo]::InvariantCulture)
    $argsList = @(
        'accessLists', 'create', $IpAddress,
        '--type', 'ipAddress',
        '--projectId', $ProjectId,
        '-P', $ProfileName,
        '--deleteAfter', $deleteAfterUtc,
        '--comment', $script:EntryComment,
        '-o', 'json'
    )

    $res = Invoke-AtlasCli -AtlasPath $AtlasPath -Arguments $argsList
    if ($res.ExitCode -eq 0) {
        return @{
            Created     = $true
            Duplicate   = $false
            DeleteAfter = $deleteAfterUtc
        }
    }

    $isDuplicate = $res.Output -match 'ALREADY_EXISTS|DUPLICATE|PERMANENT_ENTITY_CANNOT_BE_MADE_TEMPORARY|\b409\b|already exists'
    if ($isDuplicate) {
        # Re-check access list in case a concurrent run or permanent entry already covers this IP.
        $recheck = Get-AtlasAccessListEntries -AtlasPath $AtlasPath -ProjectId $ProjectId -ProfileName $ProfileName
        Assert-NoUnrestrictedAccess -Entries $recheck
        if (Test-IpEntryActive -Entries $recheck -IpAddress $IpAddress) {
            return @{
                Created     = $false
                Duplicate   = $true
                DeleteAfter = $null
            }
        }
        throw "Atlas reported an existing/duplicate entry for $IpAddress, but no active /32 entry was found on recheck."
    }

    throw (Format-SafeAtlasError -RawOutput $res.Output -ExitCode $res.ExitCode -ProfileName $ProfileName)
}

function Get-PortListenerPid {
    param([Parameter(Mandatory = $true)][int]$TargetPort)

    $conn = Get-NetTCPConnection -LocalPort $TargetPort -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($conn) {
        return [int]$conn.OwningProcess
    }
    return $null
}

function Test-MongoConnection {
    param([Parameter(Mandatory = $true)][string]$BackendDir)

    $probeScript = "import './src/config/env.js'; import mongoose from 'mongoose'; try { await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 }); await mongoose.disconnect(); process.exit(0); } catch { process.exit(2); }"

    Push-Location -LiteralPath $BackendDir
    $previousEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & node --input-type=module -e $probeScript *> $null
        return ($LASTEXITCODE -eq 0)
    }
    finally {
        $ErrorActionPreference = $previousEap
        Pop-Location
    }
}

function Wait-ForMongoConnection {
    param(
        [Parameter(Mandatory = $true)][string]$BackendDir,
        [int]$MaxRetries = 6,
        [int]$DelaySeconds = 10
    )

    for ($attempt = 1; $attempt -le $MaxRetries; $attempt += 1) {
        Write-Host "Checking MongoDB Atlas connectivity (attempt $attempt/$MaxRetries)..."
        if (Test-MongoConnection -BackendDir $BackendDir) {
            Write-Host 'MongoDB Atlas connectivity verified.' -ForegroundColor Green
            return
        }

        if ($attempt -lt $MaxRetries) {
            Write-Host "Not reachable yet (Atlas rule may still be propagating). Waiting $DelaySeconds s..." -ForegroundColor Yellow
            Start-Sleep -Seconds $DelaySeconds
        }
    }

    throw "Timed out waiting for MongoDB Atlas connectivity after $MaxRetries attempts. Check Atlas Network Access, MONGODB_URI in backend/.env, and database user permissions."
}

function Start-FindItBackend {
    param(
        [string]$ProjectRoot = $PSScriptRoot
    )

    $backendDir = Join-Path $ProjectRoot 'backend'
    if (-not (Test-Path -LiteralPath (Join-Path $backendDir 'src\server.js'))) {
        throw "Backend entry point not found at $backendDir\src\server.js."
    }

    Write-Host '=== FindIt Backend Startup (Local Development) ===' -ForegroundColor Cyan

    # 1. Fail early if backend port is already occupied (never kill existing processes).
    $existingPid = Get-PortListenerPid -TargetPort $Port
    if ($null -ne $existingPid) {
        throw "Port $Port is already in use by PID $existingPid. Stop that process manually if you want to restart the backend."
    }

    # 2. Verify prerequisites (Node.js & Atlas CLI).
    $tools = Test-Prerequisites
    Write-Host "Using Node.js: $($tools.NodePath)"
    Write-Host "Using Atlas CLI: $($tools.AtlasPath)"

    # 3. Detect and strictly validate current public IPv4 address.
    $publicIp = Get-PublicIpAddress -TimeoutSec 10
    Write-Host "Detected public IPv4: $publicIp"

    # 4. Retrieve Atlas access list (also verifies authenticated profile access).
    Write-Host "Checking MongoDB Atlas access list (project $ProjectId, profile '$Profile')..."
    $entries = Get-AtlasAccessListEntries -AtlasPath $tools.AtlasPath -ProjectId $ProjectId -ProfileName $Profile
    Assert-NoUnrestrictedAccess -Entries $entries

    # 5. Reuse existing valid /32 entry or create a temporary 24-hour entry.
    if (Test-IpEntryActive -Entries $entries -IpAddress $publicIp) {
        Write-Host "IP $publicIp/32 is already allowlisted in Atlas. Skipping creation." -ForegroundColor Green
    }
    else {
        Write-Host "Adding temporary 24-hour entry for $publicIp/32..." -ForegroundColor Yellow
        $addResult = Add-TemporaryAtlasIpEntry -AtlasPath $tools.AtlasPath -ProjectId $ProjectId -ProfileName $Profile -IpAddress $publicIp
        if ($addResult.Duplicate) {
            Write-Host "IP $publicIp/32 was concurrently added or already exists. Continuing." -ForegroundColor Green
        }
        else {
            Write-Host "Added $publicIp/32 (auto-expires $($addResult.DeleteAfter))." -ForegroundColor Green
        }
    }

    # 6. Wait for Atlas propagation and verify MongoDB connectivity.
    Wait-ForMongoConnection -BackendDir $backendDir -MaxRetries $MaxPropagationRetries -DelaySeconds $RetryDelaySeconds

    if ($SkipServerStart) {
        Write-Host 'SkipServerStart specified — preflight completed without starting Node server.' -ForegroundColor Cyan
        return
    }

    # 7. Recheck port before starting server without watch mode.
    $recheckPid = Get-PortListenerPid -TargetPort $Port
    if ($null -ne $recheckPid) {
        throw "Port $Port became occupied by PID $recheckPid before server startup. Aborting."
    }

    Write-Host "Starting FindIt backend on port $Port (node src/server.js, no watch mode)..." -ForegroundColor Cyan
    Push-Location -LiteralPath $backendDir
    try {
        & node src/server.js
        if ($LASTEXITCODE -ne 0) {
            exit $LASTEXITCODE
        }
    }
    finally {
        Pop-Location
    }
}

# Only execute automatically when invoked directly (allows dot-sourcing for unit tests).
if ($MyInvocation.InvocationName -ne '.') {
    try {
        Start-FindItBackend
    }
    catch {
        Write-Host "`n[ERROR] $($_.Exception.Message)" -ForegroundColor Red
        exit 1
    }
}
