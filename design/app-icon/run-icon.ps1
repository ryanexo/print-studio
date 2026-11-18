param([string]$Path = 'C:\Users\leven\addons\dev\project\ryan-printer\design\app-icon\app-icon-run.jsx')
$ErrorActionPreference = 'Stop'

try {
    $app = [Runtime.InteropServices.Marshal]::GetActiveObject('Illustrator.Application')
} catch {
    Write-Output 'NO-RUNNING-INSTANCE'
    exit 1
}
Write-Output ("ATTACHED: " + $app.Name + " v" + $app.Version)

try {
    $res = $app.DoJavaScriptFile($path)
    Write-Output "RESULT: $res"
} catch {
    Write-Output "ERR: $($_.Exception.Message)"
    if ($_.Exception.InnerException) {
        Write-Output "INNER: $($_.Exception.InnerException.Message)"
    }
}
