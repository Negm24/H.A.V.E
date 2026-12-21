param(
    [string]$ConfigPath = (Join-Path $PSScriptRoot '..\..\development\host-agent.local.json'),
    [switch]$Scheduled
)
$agentScript = Join-Path $PSScriptRoot 'agent.mjs'
if (-not (Test-Path -LiteralPath $ConfigPath)) { throw 'Create the private host-agent configuration first.' }
$agentConfig = (Resolve-Path -LiteralPath $ConfigPath).Path
$nodeExecutable = (Get-Command node -ErrorAction Stop).Source
$arguments = @('"' + $agentScript + '"', '"' + $agentConfig + '"')
if ($Scheduled) {
    # A separate hidden console keeps the agent independent of console-close
    # signals sent to the scheduled PowerShell launcher.
    $agent = Start-Process -FilePath $nodeExecutable -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru
    exit $agent.ExitCode
}
Start-Process -FilePath $nodeExecutable -ArgumentList $arguments -WindowStyle Hidden
