Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$iconDir = Join-Path $root 'icons'
New-Item -ItemType Directory -Force -Path $iconDir | Out-Null

function New-SnakeIcon {
    param([int]$Size, [string]$Path)

    $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

    # фон: тёмно-синий градиент
    $rect = New-Object System.Drawing.Rectangle(0, 0, $Size, $Size)
    $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        $rect,
        [System.Drawing.Color]::FromArgb(24, 44, 76),
        [System.Drawing.Color]::FromArgb(7, 11, 20),
        90.0)
    $g.FillRectangle($bg, $rect)

    # тело змейки: точки от хвоста к голове
    $pts = @(
        @{ x = 0.20; y = 0.76; r = 0.050 },
        @{ x = 0.32; y = 0.78; r = 0.056 },
        @{ x = 0.44; y = 0.74; r = 0.062 },
        @{ x = 0.52; y = 0.63; r = 0.068 },
        @{ x = 0.53; y = 0.50; r = 0.074 },
        @{ x = 0.60; y = 0.39; r = 0.080 },
        @{ x = 0.72; y = 0.36; r = 0.092 }
    )

    $tail = [System.Drawing.Color]::FromArgb(255, 63, 143, 74)
    $head = [System.Drawing.Color]::FromArgb(255, 168, 255, 143)

    for ($i = 0; $i -lt $pts.Count; $i++) {
        $p = $pts[$i]
        $t = $i / ($pts.Count - 1)
        $col = [System.Drawing.Color]::FromArgb(
            255,
            [int]($tail.R + ($head.R - $tail.R) * $t),
            [int]($tail.G + ($head.G - $tail.G) * $t),
            [int]($tail.B + ($head.B - $tail.B) * $t))
        $brush = New-Object System.Drawing.SolidBrush($col)

        $cx = [float]($p.x * $Size)
        $cy = [float]($p.y * $Size)
        $rr = [float]($p.r * $Size)
        $g.FillEllipse($brush, [float]($cx - $rr), [float]($cy - $rr), [float]($rr * 2), [float]($rr * 2))
        $brush.Dispose()
    }

    # глаза головы
    $hp = $pts[$pts.Count - 1]
    $hx = [float]($hp.x * $Size)
    $hy = [float]($hp.y * $Size)
    $eyeR = [float](0.017 * $Size)
    $eye = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 4, 18, 10))
    foreach ($s in @(-1, 1)) {
        $ex = [float]($hx + $s * 0.030 * $Size)
        $ey = [float]($hy - 0.022 * $Size)
        $g.FillEllipse($eye, [float]($ex - $eyeR), [float]($ey - $eyeR), [float]($eyeR * 2), [float]($eyeR * 2))
    }
    $eye.Dispose()

    # яблоко
    $ax = [float](0.745 * $Size)
    $ay = [float](0.715 * $Size)
    $ar = [float](0.088 * $Size)
    $apple = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 77, 94))
    $g.FillEllipse($apple, [float]($ax - $ar), [float]($ay - $ar), [float]($ar * 2), [float]($ar * 2))
    $apple.Dispose()

    # листик
    $leaf = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 74, 222, 128))
    $g.FillEllipse($leaf, [float]($ax - 0.012 * $Size), [float]($ay - $ar - 0.055 * $Size), [float](0.062 * $Size), [float](0.030 * $Size))
    $leaf.Dispose()

    # блик на яблоке
    $shine = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(150, 255, 255, 255))
    $g.FillEllipse($shine, [float]($ax - 0.045 * $Size), [float]($ay - 0.045 * $Size), [float](0.038 * $Size), [float](0.030 * $Size))
    $shine.Dispose()

    $g.Dispose()
    $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()

    Write-Host ("ok: {0} ({1}x{1})" -f (Split-Path $Path -Leaf), $Size)
}

New-SnakeIcon -Size 180 -Path (Join-Path $iconDir 'icon-180.png')
New-SnakeIcon -Size 192 -Path (Join-Path $iconDir 'icon-192.png')
New-SnakeIcon -Size 512 -Path (Join-Path $iconDir 'icon-512.png')
