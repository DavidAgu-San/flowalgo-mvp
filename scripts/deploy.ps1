# Windows version of scripts/deploy.sh. Builds and deploys all of FlowAlgo:
# Lambda code, AWS infrastructure, then the website.
# Needs: Node 22+, Terraform 1.6+, and the AWS CLI signed in (`aws sts get-caller-identity` works).
# Usage (from the repo root):  .\scripts\deploy.ps1    (extra args go to `terraform apply`)
$ErrorActionPreference = 'Stop'
$Root = Resolve-Path (Join-Path $PSScriptRoot '..')

function Run([string]$Dir, [string]$Exe, [string[]]$ArgList) {
  Push-Location $Dir
  try {
    & $Exe @ArgList
    if ($LASTEXITCODE -ne 0) { throw "$Exe $($ArgList -join ' ') failed (exit $LASTEXITCODE)" }
  } finally { Pop-Location }
}

Write-Host '==> 1/4 Building the Lambda functions'
Run "$Root\backend" npm @('install', '--no-audit', '--no-fund')
Run "$Root\backend" npm @('run', 'build')

Write-Host '==> 2/4 Creating or updating AWS resources with Terraform'
Run "$Root\infra" terraform @('init', '-input=false')
Run "$Root\infra" terraform (@('apply') + $args)

function Get-TfOutput([string]$Name) { (terraform "-chdir=$Root\infra" output -raw $Name) }
$SiteBucket = Get-TfOutput 'site_bucket'
$DistributionId = Get-TfOutput 'cloudfront_distribution_id'
$SiteUrl = Get-TfOutput 'site_url'
$SecretName = Get-TfOutput 'anthropic_secret_name'

Write-Host '==> 3/4 Building the website'
Run $Root npm @('install', '--no-audit', '--no-fund')
Run $Root npm @('run', 'build')

Write-Host '==> 4/4 Uploading the website to S3'
# Hashed build files never change, so browsers may cache them for a year.
Run $Root aws @('s3', 'sync', "$Root\out\_next", "s3://$SiteBucket/_next", '--delete',
  '--cache-control', 'public, max-age=31536000, immutable')
# Everything else (HTML etc.) is checked for updates on every visit.
Run $Root aws @('s3', 'sync', "$Root\out", "s3://$SiteBucket", '--delete', '--exclude', '_next/*',
  '--cache-control', 'public, max-age=0, must-revalidate')
Run $Root aws @('cloudfront', 'create-invalidation', '--distribution-id', $DistributionId, '--paths', '/*', '--output', 'text')

aws secretsmanager get-secret-value --secret-id $SecretName *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Host ''
  Write-Host "!! The Anthropic API key isn't set yet. Flowcharts will fail until you run:"
  Write-Host "   aws secretsmanager put-secret-value --secret-id $SecretName --secret-string 'sk-ant-...'"
}

Write-Host ''
Write-Host "Done: $SiteUrl"
Write-Host '(A brand-new CloudFront distribution can take a few minutes to start serving.)'
