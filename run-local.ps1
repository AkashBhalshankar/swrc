$ErrorActionPreference = "Stop"

$projectRoot = $PSScriptRoot
$logDirectory = Join-Path $projectRoot ".logs"
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null

function Test-LocalPort([int]$Port) {
    $client = [Net.Sockets.TcpClient]::new()
    try {
        $connection = $client.ConnectAsync("127.0.0.1", $Port)
        return $connection.Wait(500) -and $client.Connected
    }
    catch {
        return $false
    }
    finally {
        $client.Dispose()
    }
}

function Start-LocalService {
    param(
        [string]$Name,
        [int]$Port,
        [string]$FilePath,
        [string[]]$Arguments,
        [string]$WorkingDirectory
    )

    if (Test-LocalPort $Port) {
        Write-Host "$Name is already running on port $Port." -ForegroundColor DarkGreen
        return
    }

    $safeName = $Name.ToLowerInvariant().Replace(" ", "-")
    Start-Process `
        -FilePath $FilePath `
        -ArgumentList $Arguments `
        -WorkingDirectory $WorkingDirectory `
        -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logDirectory "$safeName.out.log") `
        -RedirectStandardError (Join-Path $logDirectory "$safeName.err.log")

    $deadline = [DateTime]::UtcNow.AddSeconds(12)
    while ([DateTime]::UtcNow -lt $deadline) {
        Start-Sleep -Milliseconds 300
        if (Test-LocalPort $Port) {
            Write-Host "$Name started on port $Port." -ForegroundColor Green
            return
        }
    }

    throw "$Name did not start. Check .logs/$safeName.err.log"
}

$liveKitDirectory = Join-Path $projectRoot "livekit"
$apiDirectory = Join-Path $projectRoot "api"
$webDirectory = Join-Path $projectRoot "web"
$liveKitExecutable = Join-Path $liveKitDirectory "livekit-server.exe"
$pythonExecutable = Join-Path $apiDirectory ".venv\Scripts\python.exe"
$npmExecutable = (Get-Command npm.cmd -ErrorAction Stop).Source

if (-not (Test-Path -LiteralPath $liveKitExecutable)) {
    throw "Missing LiveKit executable: $liveKitExecutable"
}
if (-not (Test-Path -LiteralPath $pythonExecutable)) {
    throw "Missing API environment. Follow the first-time setup in README.md."
}

Start-LocalService -Name "LiveKit" -Port 7880 -FilePath $liveKitExecutable -Arguments @("--dev", "--bind", "0.0.0.0") -WorkingDirectory $liveKitDirectory
Start-LocalService -Name "API" -Port 8000 -FilePath $pythonExecutable -Arguments @("-m", "uvicorn", "main:app", "--port", "8000") -WorkingDirectory $apiDirectory
Start-LocalService -Name "Web" -Port 3000 -FilePath $npmExecutable -Arguments @("run", "dev") -WorkingDirectory $webDirectory

Write-Host ""
Write-Host "SRWC is ready: http://localhost:3000" -ForegroundColor Cyan
Write-Host "Main guest link: http://localhost:3000/join/srwc-main" -ForegroundColor Cyan
