$ErrorActionPreference='Stop'
$version='1.0.4370.26'
$sha256='1C0DACAC84B70109B3FD42F90C53A0BA942ABC3A87590D7A4E0CCD86E4A06CF4'
$root=Split-Path -Parent $PSScriptRoot
$work=Join-Path $root '.work'
$sdk=Join-Path $work ('webview2-'+$version)
$zip=Join-Path $work ('webview2-'+$version+'.zip')
$out=Join-Path $root 'lib\win-login'
$csc=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
New-Item -ItemType Directory -Path $work,$out -Force | Out-Null
if(!(Test-Path -LiteralPath $zip)){
  $package="microsoft.web.webview2.$version.nupkg"
  Invoke-WebRequest -Uri "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/$package" -OutFile $zip
}
if((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $sha256){throw 'WebView2 SDK hash mismatch.'}
Expand-Archive -LiteralPath $zip -DestinationPath $sdk -Force
foreach($name in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'){
  Copy-Item -LiteralPath (Join-Path $sdk "lib\net462\$name") -Destination $out -Force
}
Copy-Item -LiteralPath (Join-Path $sdk 'runtimes\win-x64\native\WebView2Loader.dll') -Destination $out -Force
Copy-Item -LiteralPath (Join-Path $sdk 'LICENSE.txt') -Destination (Join-Path $out 'WebView2-LICENSE.txt') -Force
$notice=Join-Path $sdk 'ThirdPartyNotices.txt'
if(Test-Path -LiteralPath $notice){
  Copy-Item -LiteralPath $notice -Destination (Join-Path $out 'WebView2-ThirdPartyNotices.txt') -Force
}
$core=Join-Path $out 'Microsoft.Web.WebView2.Core.dll'
$forms=Join-Path $out 'Microsoft.Web.WebView2.WinForms.dll'
$exe=Join-Path $out 'LanzouLogin.exe'
& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/out:$exe" "/reference:$core" "/reference:$forms" /reference:System.Drawing.dll /reference:System.Windows.Forms.dll (Join-Path $root 'native\LanzouLogin.cs')
if($LASTEXITCODE -ne 0){throw 'Lanzou login helper compilation failed.'}
Get-ChildItem -LiteralPath $out -File | ForEach-Object{
  $digest=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  Write-Output ($digest+'  '+$_.Name)
}
