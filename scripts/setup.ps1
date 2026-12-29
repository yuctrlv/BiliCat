param(
    [string]$AppDir,
    [switch]$Locate,
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$clientName = '哔哩哔哩.exe'

function Find-BiliClient {
    $running = Get-Process -Name '哔哩哔哩' -ErrorAction SilentlyContinue |
        Where-Object { $_.Path } | Select-Object -ExpandProperty Path -Unique
    foreach ($exe in $running) {
        Split-Path -Parent $exe
    }

    $keys = @(
        'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\bilibili'
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\bilibili'
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\bilibili'
    )
    foreach ($record in Get-ItemProperty -LiteralPath $keys -ErrorAction SilentlyContinue) {
        if ($record.InstallLocation) { $record.InstallLocation.Trim('"') }
        if ($record.UninstallString -match '^\s*"?([^"]+?\.exe)"?(?:\s|$)') {
            Split-Path -Parent $Matches[1]
        }
    }

    Join-Path $env:LOCALAPPDATA 'bilibili'
    Join-Path $env:ProgramFiles 'bilibili'
    'D:\bilibili'
    'C:\bilibili'
}

try {
    if (!$Locate) {
        if ($Uninstall) { Write-Host 'BiliCat（哔哩猫）卸载向导 · 还原原版，保留所有个人配置' }
        else { Write-Host 'BiliCat（哔哩猫）安装向导' }
    }
    if ($AppDir) {
        $item = Get-Item -LiteralPath $AppDir
        if ($item.PSIsContainer) {
            $AppDir = $item.FullName
        } elseif ($item.Name -eq $clientName) {
            $AppDir = $item.DirectoryName
        } else {
            throw '请拖入哔哩哔哩安装目录或哔哩哔哩.exe。'
        }
    } else {
        $AppDir = Find-BiliClient | Where-Object {
            (Test-Path -LiteralPath (Join-Path $_ $clientName) -PathType Leaf) -and
            (Test-Path -LiteralPath (Join-Path $_ 'resources\app.asar') -PathType Leaf)
        } | Select-Object -First 1
    }
    if ($Locate) {
        if ($AppDir) { Write-Output $AppDir }
        exit 0
    }
    if (!$AppDir) { throw '未找到客户端，请将哔哩哔哩安装目录拖到 setup.cmd 上。' }
    $client = Join-Path $AppDir $clientName
    if (!(Test-Path -LiteralPath $client -PathType Leaf) -or
        !(Test-Path -LiteralPath (Join-Path $AppDir 'resources\app.asar') -PathType Leaf)) {
        throw "未找到完整的哔哩哔哩客户端，请检查目录 $AppDir"
    }

    $running = @(Get-Process -Name '哔哩哔哩' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $client })
    if ($running.Count) {
        $answer = Read-Host '哔哩哔哩正在运行。请先保存工作，按回车自动结束并继续，输入 N 取消 [Y/n]'
        if ($answer -notin @('', 'y', 'yes')) { Write-Host '已取消'; exit 0 }
        foreach ($process in $running) {
            if (!$process.HasExited) { Stop-Process -InputObject $process -Force }
        }
        foreach ($process in $running) {
            if (!$process.WaitForExit(8000)) { throw '客户端仍在运行，请稍后重试。' }
        }
    }

    $arguments = @((Join-Path $PSScriptRoot 'install.js'), '--app', $AppDir)
    if ($Uninstall) { $arguments += '--uninstall' }
    try {
        $env:ELECTRON_RUN_AS_NODE = '1'
        $env:ELECTRON_NO_ASAR = '1'
        & $client @arguments | Out-Host
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    } finally {
        Remove-Item Env:ELECTRON_RUN_AS_NODE, Env:ELECTRON_NO_ASAR -ErrorAction SilentlyContinue
    }
    if ((Read-Host '现在启动哔哩哔哩吗？按回车启动，输入 N 跳过 [Y/n]') -in @('', 'y', 'yes')) {
        Start-Process -FilePath $client -WorkingDirectory $AppDir
    }
    exit 0
} catch {
    [Console]::Error.WriteLine("操作失败：" + $_.Exception.Message)
    exit 1
}
