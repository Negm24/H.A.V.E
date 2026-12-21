$ErrorActionPreference = 'Stop'
$taskName = 'AutoPharm Host Monitoring'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$node = (Get-Command node -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$source = Join-Path $PSScriptRoot 'HostMonitorLauncher.cs'
$version = (Get-FileHash -LiteralPath $source).Hash.Substring(0, 12)
$launcher = Join-Path $projectRoot "development\host-agent-launcher-$version.local.exe"
if (-not (Test-Path -LiteralPath $launcher)) {
    $compiler = Join-Path $env:SystemRoot 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
    & $compiler /nologo /target:winexe /optimize+ "/out:$launcher" $source
    if ($LASTEXITCODE -ne 0) { throw 'Could not build the windowless host monitor launcher.' }
}
$action = New-ScheduledTaskAction -Execute $launcher -Argument "`"$node`"" -WorkingDirectory $projectRoot
# An omitted repetition duration keeps checking for an idle task indefinitely.
$retry = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 1)
$retry.Repetition.StopAtDurationEnd = $false
$triggers = @((New-ScheduledTaskTrigger -AtLogOn -User $identity), $retry)
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 5 -RestartInterval (New-TimeSpan -Minutes 1) `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
    Set-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggers -Principal $principal -Settings $settings | Out-Null
} else {
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $triggers -Principal $principal -Settings $settings | Out-Null
}
if ((Get-ScheduledTask -TaskName $taskName).State -ne 'Running') {
    Start-ScheduledTask -TaskName $taskName
}
