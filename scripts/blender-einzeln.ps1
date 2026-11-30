# Run Blender in the background, one instance at a time on this machine.
#
#   pwsh -NoProfile -File scripts\blender-einzeln.ps1 --python scripts\modell_bauen.py -- ziegelhof demo\ziegelhof
#
# Every argument goes to Blender after "-b". A named mutex makes a second caller wait until the
# first Blender has ended: two Blenders starting at the same time once broke Bonsai (its
# extension files were deleted at start-up). Set BLENDER to use another blender.exe.

$ErrorActionPreference = 'Stop'
$blender = if ($env:BLENDER) { $env:BLENDER } else { 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe' }
$mutex = New-Object System.Threading.Mutex($false, 'Global\bauablauf-studio-blender')
$warten = [System.Diagnostics.Stopwatch]::StartNew()
try {
    try { $null = $mutex.WaitOne() } catch [System.Threading.AbandonedMutexException] { }  # the last holder died: the lock is ours
    if ($warten.Elapsed.TotalSeconds -gt 1) { Write-Host ("[blender-einzeln] {0:N0} s auf eine andere Blender-Instanz gewartet" -f $warten.Elapsed.TotalSeconds) }
    & $blender -b @args
    $code = $LASTEXITCODE
} finally {
    $mutex.ReleaseMutex()
    $mutex.Dispose()
}
exit $code
