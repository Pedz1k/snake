Add-Type -AssemblyName System.Drawing

# Экран загрузки для iPhone (apple-touch-startup-image): тёмный фон, гирлянда и змейка.
# Размеры соответствуют популярным iPhone в портретной ориентации.

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$iconDir = Join-Path $root 'icons'
New-Item -ItemType Directory -Force -Path $iconDir | Out-Null

function Convert-HsvToRgb {
    param([double]$H, [double]$S, [double]$V)
    $c = $V * $S
    $x = $c * (1 - [Math]::Abs((($H / 60.0) % 2) - 1))
    $m = $V - $c
    if ($H -lt 60) { $r = $c; $g = $x; $b = 0 }
    elseif ($H -lt 120) { $r = $x; $g = $c; $b = 0 }
    elseif ($H -lt 180) { $r = 0; $g = $c; $b = $x }
    elseif ($H -lt 240) { $r = 0; $g = $x; $b = $c }
    elseif ($H -lt 300) { $r = $x; $g = 0; $b = $c }
    else { $r = $c; $g = 0; $b = $x }
    return [System.Drawing.Color]::FromArgb(
        255,
        [int][Math]::Round(($r + $m) * 255),
        [int][Math]::Round(($g + $m) * 255),
        [int][Math]::Round(($b + $m) * 255))
}

function New-Splash {
    param([int]$W, [int]$H, [string]$Path)

    $bmp = New-Object System.Drawing.Bitmap($W, $H)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias

    # фон: тёмно-синий градиент, как у приложения
    $rect = New-Object System.Drawing.Rectangle(0, 0, $W, $H)
    $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        $rect,
        [System.Drawing.Color]::FromArgb(22, 41, 74),
        [System.Drawing.Color]::FromArgb(7, 11, 20),
        90.0)
    $g.FillRectangle($bg, $rect)
    $bg.Dispose()

    $s = [float]($W / 400.0)
    $top = [float]($H * 0.05)

    # гирлянда: лампочки на трёх провисах
    $bulbCols = @(
        @(255, 77, 94), @(255, 213, 74), @(142, 242, 106), @(110, 231, 255),
        @(255, 122, 182), @(196, 181, 253), @(255, 169, 77)
    )
    $count = 15
    for ($i = 0; $i -lt $count; $i++) {
        $fx = ($i + 0.5) / $count
        $seg = $fx * 3.0
        $seg = $seg - [Math]::Floor($seg)
        $bx = [float]($W * $fx)
        $by = [float]($top + [Math]::Sin($seg * [Math]::PI) * 16.0 * $s)
        $col = $bulbCols[$i % $bulbCols.Count]

        $halo = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(55, $col[0], $col[1], $col[2]))
        $g.FillEllipse($halo, [float]($bx - 9 * $s), [float]($by - 9 * $s), [float](18 * $s), [float](18 * $s))
        $halo.Dispose()

        $solid = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, $col[0], $col[1], $col[2]))
        $g.FillEllipse($solid, [float]($bx - 3.6 * $s), [float]($by - 3.6 * $s), [float](7.2 * $s), [float](7.2 * $s))
        $solid.Dispose()
    }

    # змейка: изогнутая лента из кружков с радужным переливом
    $cy = [float]($H * 0.5)
    $segments = 46
    for ($i = 0; $i -lt $segments; $i++) {
        $t = $i / ($segments - 1.0)  # 0 — хвост, 1 — голова
        $fx = 0.16 + $t * 0.56
        $x = [float]($W * $fx)
        $y = [float]($cy + [Math]::Sin($t * 2.6 * [Math]::PI) * 0.052 * $H)
        $r = [float]($W * (0.012 + 0.015 * $t))
        $hue = (200 + $t * 170) % 360
        $col = Convert-HsvToRgb -H $hue -S 0.9 -V 0.98

        $halo = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(38, $col.R, $col.G, $col.B))
        $g.FillEllipse($halo, [float]($x - $r * 1.9), [float]($y - $r * 1.9), [float]($r * 3.8), [float]($r * 3.8))
        $halo.Dispose()

        $brush = New-Object System.Drawing.SolidBrush($col)
        $g.FillEllipse($brush, [float]($x - $r), [float]($y - $r), [float]($r * 2), [float]($r * 2))
        $brush.Dispose()
    }

    # голова и глаза
    $ht = 1.0
    $hx = [float]($W * (0.16 + $ht * 0.56))
    $hy = [float]($cy + [Math]::Sin($ht * 2.6 * [Math]::PI) * 0.052 * $H)
    $hr = [float]($W * 0.036)
    $headCol = Convert-HsvToRgb -H 20 -S 0.9 -V 1.0
    $headBrush = New-Object System.Drawing.SolidBrush($headCol)
    $g.FillEllipse($headBrush, [float]($hx - $hr), [float]($hy - $hr), [float]($hr * 2), [float]($hr * 2))
    $headBrush.Dispose()

    $eye = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
    $pupil = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 6, 19, 31))
    foreach ($side in @(-1, 1)) {
        $ex = [float]($hx + $hr * 0.25)
        $ey = [float]($hy + $side * $hr * 0.42)
        $er = [float]($hr * 0.3)
        $g.FillEllipse($eye, [float]($ex - $er), [float]($ey - $er), [float]($er * 2), [float]($er * 2))
        $g.FillEllipse($pupil, [float]($ex - $er * 0.45 + $er * 0.3), [float]($ey - $er * 0.45), [float]($er * 0.9), [float]($er * 0.9))
    }
    $eye.Dispose()
    $pupil.Dispose()

    $g.Dispose()
    $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()

    Write-Host ("ok: {0} ({1}x{2})" -f (Split-Path $Path -Leaf), $W, $H)
}

$sizes = @(
    @(1320, 2868),
    @(1290, 2796),
    @(1284, 2778),
    @(1206, 2622),
    @(1179, 2556),
    @(1170, 2532),
    @(1125, 2436),
    @(750, 1334)
)
foreach ($sz in $sizes) {
    $name = "splash-{0}x{1}.png" -f $sz[0], $sz[1]
    New-Splash -W $sz[0] -H $sz[1] -Path (Join-Path $iconDir $name)
}
