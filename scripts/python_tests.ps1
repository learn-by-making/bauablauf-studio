# Run every Python test in tests/ (tests/test_*.py), one after another, each in its own background
# Blender through scripts/blender-einzeln.ps1. Stops at the first test that fails.
#
#   pwsh -NoProfile -File scripts\python_tests.ps1
#
# Set BLENDER to use another blender.exe. The JavaScript tests run with "node --test tests/".

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$einzeln = Join-Path $PSScriptRoot 'blender-einzeln.ps1'
$tests = Get-ChildItem (Join-Path $root 'tests') -Filter 'test_*.py' | Sort-Object Name
$uhr = [System.Diagnostics.Stopwatch]::StartNew()
foreach ($t in $tests) {
    Write-Host "== $($t.Name)"
    # --python-exit-code: an uncaught error in the script ends Blender with exit code 1 (default: 0)
    & pwsh -NoProfile -File $einzeln --python-exit-code 1 --python $t.FullName
    if ($LASTEXITCODE) {
        Write-Host "FEHLER in $($t.Name) (Exit $LASTEXITCODE)" -ForegroundColor Red
        exit $LASTEXITCODE
    }
}
Write-Host ("Alle {0} Python-Tests ok ({1:N0} s)" -f $tests.Count, $uhr.Elapsed.TotalSeconds) -ForegroundColor Green
