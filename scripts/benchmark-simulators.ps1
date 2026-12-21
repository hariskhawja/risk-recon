[CmdletBinding()]
param(
    [string]$PythonExecutable = 'python',
    [string]$BuildDirectory = 'build'
)

$ErrorActionPreference = 'Stop'
$paths = 1000000
$days = 252
$seed = 42
$trialCount = 5
$model = 'analysis/exports'

Push-Location (Join-Path $PSScriptRoot '..')
try {
    $cases = @(
        @{ Name = 'Simulator-base'; Command = $PythonExecutable; Prefix = @('scripts/simulator-base.py') }
        foreach ($version in 'I', 'II', 'III') {
            @{ Name = "Simulator-$version"; Command = (Join-Path $BuildDirectory "risk-recon-$version.exe") }
        }
        foreach ($workers in 6, 8, 10, 12) {
            @{ Name = 'Simulator-IV'; Command = (Join-Path $BuildDirectory 'risk-recon-IV.exe'); Workers = $workers }
        }
    )

    foreach ($case in $cases) {
        Get-Command $case.Command -ErrorAction Stop | Out-Null
        $case.Trials = [System.Collections.Generic.List[object]]::new()
    }

    $order = @(0..($cases.Count - 1))
    $reverseOrder = $order.Clone()
    [array]::Reverse($reverseOrder)

    foreach ($trial in 1..$trialCount) {
        # Alternate forward and reverse rounds; never run benchmarks concurrently.
        $roundOrder = if ($trial % 2 -eq 1) { $order } else { $reverseOrder }
        foreach ($index in $roundOrder) {
            $case = $cases[$index]
            $runArgs = @($case.Prefix | Where-Object { $_ }) + @($model, $paths, $days, $seed)
            $label = $case.Name
            if ($case.Workers) {
                $runArgs += $case.Workers
                $label += " ($($case.Workers) workers)"
            }

            Write-Host "Trial $trial/$trialCount - $label"
            $output = & $case.Command @runArgs
            if ($LASTEXITCODE -ne 0) {
                throw "$label exited with code ${LASTEXITCODE}: $($output -join [Environment]::NewLine)"
            }
            if ($case.Workers -and $output -notcontains "Workers: $($case.Workers)") {
                throw "$label did not report the requested worker count."
            }

            $timing = @($output | Select-String '^Simulation Only:\s+([0-9.]+) Seconds \(([0-9]+) paths/second\)\s*$')
            if ($timing.Count -ne 1) {
                throw "Expected one simulation timing from ${label}: $($output -join [Environment]::NewLine)"
            }
            $groups = $timing[0].Matches[0].Groups
            $seconds = [double]::Parse($groups[1].Value, [Globalization.CultureInfo]::InvariantCulture)
            $rate = [int]$groups[2].Value
            $case.Trials.Add([ordered]@{ trial = $trial; simulation_seconds = $seconds; paths_per_second = $rate })
            Write-Host "  $seconds s | $rate paths/s"
        }
    }

    $middle = [int][math]::Floor($trialCount / 2)
    $results = @(foreach ($case in $cases) {
        $seconds = @($case.Trials | ForEach-Object { $_.simulation_seconds } | Sort-Object)
        $rates = @($case.Trials | ForEach-Object { $_.paths_per_second } | Sort-Object)
        [ordered]@{
            simulator = $case.Name
            workers = $case.Workers
            trials = $case.Trials.ToArray()
            median_simulation_seconds = $seconds[$middle]
            median_paths_per_second = $rates[$middle]
        }
    })

    $report = [ordered]@{
        paths = $paths
        trading_days = $days
        seed = $seed
        trials_per_configuration = $trialCount
        model_directory = $model
        timing = 'Simulation-only timings. One trial per configuration per round; odd rounds run in results order and even rounds reverse it.'
        results = $results
    }
    $reportPath = Join-Path (Resolve-Path 'analysis/profile').Path 'simulator-benchmark.json'
    [IO.File]::WriteAllText($reportPath, ($report | ConvertTo-Json -Depth 8))
    Write-Host "Saved $reportPath"
} finally {
    Pop-Location
}
