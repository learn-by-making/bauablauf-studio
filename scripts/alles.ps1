# Generate all demos: IFC, GAEB per lot, CSV, report, room list, 4D videos, storey sections,
# gallery, model analysis and the Bauablauf-Studio app.
param(
    [string]$Blender = "C:\Program Files\Blender Foundation\Blender 5.1\blender.exe",
    [string[]]$Projekte = @("werkhof", "praxishaus", "eichenhain", "buerohaus")
)
$root = Split-Path $PSScriptRoot -Parent
# Python tests first: build no demo from code that fails them
$env:BLENDER = $Blender
& pwsh -NoProfile -File "$root\scripts\python_tests.ps1"
if ($LASTEXITCODE) { throw "Python-Tests fehlgeschlagen, keine Demos gebaut" }
$settings = @{
    werkhof      = @{ ifc = "Werkhof_Muehlbach";        fpw = 30; geschosse = @("EG", "OG");         fokus = @() }
    praxishaus   = @{ ifc = "Praxishaus_Rosengarten";   fpw = 40; geschosse = @("EG", "1OG", "2OG"); fokus = @() }
    eichenhain   = @{ ifc = "Buerohaus_Eichenhain";     fpw = 30; geschosse = @("EG", "1OG", "2OG", "3OG"); fokus = @(); video = $true }
    buerohaus    = @{ ifc = "Buerohaus_Kanalbogen";     fpw = 18; geschosse = @("EG", "2OG", "4OG"); fokus = @() }
    # not in the default list: run with -Projekte ziegelhof (then also scripts/kosten.py, scripts/analyse.py
    # and node scripts/stand_ziegelhof.mjs for the cost page and the project file "Stand Monat 4")
    ziegelhof    = @{ ifc = "Buerohaus_Ziegelhof";      fpw = 24; geschosse = @("EG", "1OG", "3OG"); fokus = @(); video = $true }
}
foreach ($p in $Projekte) {
    $s = $settings[$p]
    $ifc = "$root\demo\$p\$($s.ifc).ifc"
    $out = "$root\demo\$p\render"
    & $Blender -b --python "$root\scripts\erzeugen.py" -- $p
    & $Blender -b --python "$root\blender\render_4d.py" -- $ifc $out "--fpw=$($s.fpw)"
    & $Blender -b --python "$root\blender\render_4d.py" -- $ifc $out --schnitt "--fpw=$($s.fpw)"
    foreach ($g in $s.geschosse) {
        & $Blender -b --python "$root\blender\render_4d.py" -- $ifc $out "--geschoss=$g"
        if ($s.video) { & $Blender -b --python "$root\blender\render_4d.py" -- $ifc $out "--geschoss=$g" --video "--fpw=$($s.fpw)" }
    }
    if ($s.video) {  # collage: whole building large, storeys top-down, cutaway
        $oben_nach_unten = $s.geschosse[($s.geschosse.Count - 1)..0]
        $clips = @("$out\$($s.ifc)_4D.mp4") + ($oben_nach_unten | ForEach-Object { "$out\$($s.ifc)_Geschoss_$_.mp4" }) + @("$out\$($s.ifc)_4D_Schnitt.mp4")
        & $Blender -b --python "$root\blender\collage.py" -- "$out\$($s.ifc)_Collage.mp4" @clips
    }
    foreach ($gf in $s.fokus) {
        $g, $ba = $gf.Split(":")
        & $Blender -b --python "$root\blender\render_4d.py" -- $ifc $out "--geschoss=$g" "--fokus=$ba"
    }
    python "$root\scripts\galerie.py" $p
    $app = "$root\demo\$p\Bauablauf-Studio_$($s.ifc).html"
    & $Blender -b --python "$root\scripts\app_bauen.py" -- $ifc $app
    # click through all layouts in the browser, if playwright-core is installed (npm i --no-save playwright-core)
    if (Test-Path "$root\node_modules\playwright-core") {
        node "$root\scripts\browser_pruefen.mjs" $app | Select-Object -Last 2
        if ($LASTEXITCODE) { Write-Warning "Browser-Prüfung für $p fehlgeschlagen" }
    }
}
