param([string]$OutputPath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot
$exe = if ($OutputPath) { $OutputPath } else { Join-Path $root 'BiliCat安装器.exe' }
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$work = Join-Path $PSScriptRoot (".bilicat-" + [guid]::NewGuid())
$ico = Join-Path $work 'cat.ico'
$stage = Join-Path $work 'runtime'
$zip = Join-Path $work 'runtime.zip'
$output = Join-Path $work 'installer.exe'
$oldTemp = $env:TEMP
$oldTmp = $env:TMP
$bitmap = [Drawing.Bitmap]::new(64,64)
$canvas = [Drawing.Graphics]::FromImage($bitmap)
$canvas.SmoothingMode = 'AntiAlias'
$pink = [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(247,87,144))
$stream = [IO.MemoryStream]::new()
try {
    [void][IO.Directory]::CreateDirectory($stage)
    Push-Location $root
    try {
        & node --input-type=module -e "import { stageRuntime } from './scripts/pack-release.mjs'; stageRuntime(process.argv[1])" $stage
        if ($LASTEXITCODE) { throw '运行文件收集失败' }
    } finally { Pop-Location }
    $archive = [IO.Compression.ZipFile]::Open($zip, 'Create', [Text.Encoding]::UTF8)
    try {
        foreach ($file in [IO.Directory]::EnumerateFiles($stage, '*', 'AllDirectories')) {
            $name = $file.Substring($stage.Length + 1).Replace('\','/')
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file, $name)
        }
    } finally { $archive.Dispose() }
    $canvas.FillPolygon($pink,[Drawing.Point[]]@('6,5','24,16','40,16','58,5','58,37','6,37'))
    $canvas.FillEllipse($pink,6,16,52,44)
    foreach ($x in 19,39) { $canvas.FillEllipse([Drawing.Brushes]::White,$x,30,6,10) }
    $pen = [Drawing.Pen]::new([Drawing.Color]::White,3)
    foreach ($x in 24,32) { $canvas.DrawArc($pen,$x,40,8,8,0,180) }
    $pen.Dispose()
    $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
    $writer = [IO.BinaryWriter]::new([IO.File]::Create($ico))
    try {
        $writer.Write([byte[]](0,0,1,0,1,0,64,64,0,0,1,0,32,0))
        $writer.Write([int]$stream.Length)
        $writer.Write([int]22)
        $writer.Write($stream.ToArray())
    } finally { $writer.Dispose() }
    $env:TEMP = $env:TMP = Split-Path $ico
    & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /optimize+ "/win32icon:$ico" "/out:$output" "/resource:$zip,BiliCat.runtime.zip" /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll "$PSScriptRoot\installer\BiliCatInstaller.cs"
    if ($LASTEXITCODE) { throw '安装器构建失败' }
    [IO.File]::Copy($output, $exe, $true)
    Get-Item $exe | Select-Object FullName, Length
} finally {
    $env:TEMP = $oldTemp
    $env:TMP = $oldTmp
    $canvas.Dispose()
    $bitmap.Dispose()
    $stream.Dispose()
    $pink.Dispose()
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
