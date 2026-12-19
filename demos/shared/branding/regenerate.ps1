param([string]$ResourceCompiler = "rc.exe", [string]$Preview)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName PresentationCore, WindowsBase
$web = "$PSScriptRoot/../../rust/web"
$originals = "$PSScriptRoot/../../../assets/branding"
$source = Get-Content -Raw -LiteralPath "$originals/degu-transparente.svg"
$ink = "#211c19"
$tile = '<rect width="256" height="256" rx="44"'
$favicon = $source.Replace("$tile mask=", "$tile fill=`"$ink`"/>$([Environment]::NewLine)  $tile mask=")
if ($favicon -eq $source) { throw "Expected a masked tile in degu-transparente.svg" }
[IO.File]::WriteAllText("$web/degu-favicon.svg", $favicon.TrimEnd() + "`n")
Copy-Item -LiteralPath "$originals/degu.svg" -Destination "$web/degu-white.svg"

# Rasterize the source mask over the same dark tile used in the SVG export.
[xml]$art = $source
$sandBrush = [Windows.Media.SolidColorBrush]::new([Windows.Media.ColorConverter]::ConvertFromString($art.svg.fill))
$darkBrush = [Windows.Media.SolidColorBrush]::new([Windows.Media.ColorConverter]::ConvertFromString($ink))
$edge = [double]$art.svg.rect.width
$radius = [double]$art.svg.rect.rx
$roundTile = [Windows.Media.RectangleGeometry]::new([Windows.Rect]::new(0, 0, $edge, $edge), $radius, $radius)
$face = $art.svg.mask.g
$transform = [regex]::Match($face.transform, '^translate\(([-.\d]+) ([-.\d]+)\)$')
if (!$transform.Success) { throw "Expected a translated silhouette in the favicon source" }
$visual = [Windows.Media.DrawingVisual]::new()
$drawing = $visual.RenderOpen()
$drawing.DrawGeometry($sandBrush, $null, $roundTile)
$drawing.PushClip($roundTile)
$drawing.PushTransform([Windows.Media.TranslateTransform]::new(
    [double]$transform.Groups[1].Value, [double]$transform.Groups[2].Value))
foreach ($shape in $face.ChildNodes) {
    $brush = if ($shape.GetAttribute("fill") -eq "black") { $darkBrush } else { $sandBrush }
    if ($shape.LocalName -eq "circle") {
        $center = [Windows.Point]::new([double]$shape.cx, [double]$shape.cy)
        $drawing.DrawEllipse($brush, $null, $center, [double]$shape.r, [double]$shape.r)
    } else {
        $geometry = [Windows.Media.Geometry]::Parse("F1 " + $shape.d)
        if ($shape.HasAttribute("transform")) {
            $rotation = [regex]::Match($shape.transform, '^rotate\(([-.\d]+) ([-.\d]+) ([-.\d]+)\)$')
            if (!$rotation.Success) { throw "Expected a rotation in the favicon source" }
            $geometry = $geometry.Clone()
            $geometry.Transform = [Windows.Media.RotateTransform]::new(
                [double]$rotation.Groups[1].Value, [double]$rotation.Groups[2].Value, [double]$rotation.Groups[3].Value)
        }
        $drawing.DrawGeometry($brush, $null, $geometry)
    }
}
$drawing.Pop()
$drawing.Pop()
$drawing.Close()

$png = @{}
foreach ($size in 16, 24, 32, 48, 64, 128, 256, 512) {
    $dpi = 96 * $size / $edge
    $bitmap = [Windows.Media.Imaging.RenderTargetBitmap]::new(
        $size, $size, $dpi, $dpi, [Windows.Media.PixelFormats]::Pbgra32)
    $bitmap.Render($visual)
    $encoder = [Windows.Media.Imaging.PngBitmapEncoder]::new()
    $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
    $stream = [IO.MemoryStream]::new()
    $encoder.Save($stream)
    $png[$size] = $stream.ToArray()
    $stream.Dispose()

    if ($size -eq 48) {
        $straight = [Windows.Media.Imaging.FormatConvertedBitmap]::new(
            $bitmap, [Windows.Media.PixelFormats]::Bgra32, $null, 0)
        $rgba = [byte[]]::new($size * $size * 4)
        $straight.CopyPixels($rgba, $size * 4, 0)
        for ($offset = 0; $offset -lt $rgba.Length; $offset += 4) {
            $blue = $rgba[$offset]
            $rgba[$offset] = $rgba[$offset + 2]
            $rgba[$offset + 2] = $blue
        }
        [IO.File]::WriteAllBytes("$PSScriptRoot/degu.rgba", $rgba)
    }
}

# ICO directory entries point to PNG images. A dimension of 0 encodes 256 px.
$sizes = 16, 24, 32, 48, 64, 128, 256
$ico = [IO.BinaryWriter]::new([IO.File]::Create("$web/degu.ico"))
try {
    $ico.Write([uint16]0)
    $ico.Write([uint16]1)
    $ico.Write([uint16]$sizes.Length)
    $offset = 6 + 16 * $sizes.Length
    foreach ($size in $sizes) {
        $ico.Write([byte]($size % 256))
        $ico.Write([byte]($size % 256))
        $ico.Write([uint16]0)
        $ico.Write([uint16]1)
        $ico.Write([uint16]32)
        $ico.Write([uint32]$png[$size].Length)
        $ico.Write([uint32]$offset)
        $offset += $png[$size].Length
    }
    foreach ($size in $sizes) { $ico.Write([byte[]]$png[$size]) }
} finally {
    $ico.Dispose()
}

# ICNS uses big-endian lengths and PNG payloads.
$types = [ordered]@{ ic07 = 128; ic08 = 256; ic09 = 512 }
$length = 8
foreach ($size in $types.Values) { $length += 8 + $png[$size].Length }
$icns = [IO.BinaryWriter]::new([IO.File]::Create("$PSScriptRoot/degu.icns"))
try {
    $icns.Write([Text.Encoding]::ASCII.GetBytes("icns"))
    $icns.Write([byte[]][BitConverter]::GetBytes([Net.IPAddress]::HostToNetworkOrder([int]$length)))
    foreach ($type in $types.Keys) {
        $bytes = $png[$types[$type]]
        $icns.Write([Text.Encoding]::ASCII.GetBytes($type))
        $icns.Write([byte[]][BitConverter]::GetBytes([Net.IPAddress]::HostToNetworkOrder([int](8 + $bytes.Length))))
        $icns.Write([byte[]]$bytes)
    }
} finally {
    $icns.Dispose()
}

if ($Preview) { [IO.File]::WriteAllBytes($Preview, $png[256]) }
Push-Location $PSScriptRoot
try {
    & $ResourceCompiler /nologo /fo degu.res degu.rc
    if ($LASTEXITCODE -ne 0) { throw "Resource compiler exited with $LASTEXITCODE" }
} finally {
    Pop-Location
}
