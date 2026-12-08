param([string]$DshRoot='D:\DeepSeekHarness',[string]$Profile='desktop')
$ErrorActionPreference='Stop'
$cli=Join-Path $DshRoot 'resources\runtime\cli\bin\dsh.cmd'
$name='dsh-purge-1.1.71.tgz'
$package=Join-Path $PSScriptRoot $name
$manifest=Join-Path $PSScriptRoot 'release-manifest.json'
if (!(Test-Path -LiteralPath $cli) -or !(Test-Path -LiteralPath $package) -or !(Test-Path -LiteralPath $manifest)) {
  throw 'DSH CLI, TGZ, or release manifest missing.'
}
$digest=(Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash.ToLowerInvariant()
$release=Get-Content -LiteralPath $manifest -Raw | ConvertFrom-Json
if ($digest -ne $release.files.$name.sha256) { throw 'Package SHA-256 mismatch.' }
$root=if($env:DSH_HOME){$env:DSH_HOME}else{Join-Path $env:USERPROFILE '.dsh'}
$stage=Join-Path $root ('dsh-purge\install-' + $digest.Substring(0,12))
New-Item -ItemType Directory -Path $stage -Force | Out-Null
$staged=Join-Path $stage $name
Copy-Item -LiteralPath $package -Destination $staged -Force
& $cli plugin --profile $Profile add $staged --offline --ignore-scripts --config.auto-install-peers=false
if ($LASTEXITCODE -ne 0) { throw 'DSH plugin install failed.' }
$packageJson=Join-Path $root ('profiles\' + $Profile + '\node_modules\dsh-purge\package.json')
if ((Get-Content -LiteralPath $packageJson -Raw | ConvertFrom-Json).version -ne '1.1.71') { throw 'Installed version mismatch.' }
Write-Output 'DSH Purge (audited offline edition) installed. Restart DeepSeek Harness when current tasks are idle.'
