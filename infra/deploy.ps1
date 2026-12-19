param(
    [string]$Profile = $(if ($env:AWS_PROFILE) { $env:AWS_PROFILE } else { "default" }),
    [string]$Region = "ap-south-1",
    [string]$Stage = "prod",
    [string]$StackName = "frostgate-prod",
    [string]$AllowedGithubRepo = "Lost-Alien/frostgate-holiday-shop",
    [string]$GithubToken = $(if ($env:FROSTGATE_GITHUB_TOKEN) { $env:FROSTGATE_GITHUB_TOKEN } else { "" }),
    [string]$WebhookSecret = $(if ($env:FROSTGATE_WEBHOOK_SECRET) { $env:FROSTGATE_WEBHOOK_SECRET } else { "" })
)

$ErrorActionPreference = "Stop"

$AccountId = (aws sts get-caller-identity --profile $Profile --region $Region --query "Account" --output text).Trim()
if (-not $AccountId) {
    throw "Failed to resolve AWS Account ID for profile '$Profile'."
}

$Bucket = "frostgate-deploy-$AccountId-$Region"
Write-Host "Deploying FrostGate backend to AWS Account $AccountId in $Region (bucket: $Bucket)..." -ForegroundColor Cyan

# Ensure deployment bucket exists (private, encrypted)
$prevEap = $ErrorActionPreference
$ErrorActionPreference = "Continue"
aws s3api head-bucket --bucket $Bucket --profile $Profile --region $Region *>$null
$bucketExists = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = $prevEap
if (-not $bucketExists) {
    Write-Host "Creating deployment S3 bucket $Bucket..."
    aws s3api create-bucket --bucket $Bucket --region $Region --profile $Profile --create-bucket-configuration LocationConstraint=$Region | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Failed to create S3 bucket $Bucket." }
    aws s3api put-public-access-block --bucket $Bucket --profile $Profile --region $Region --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true" | Out-Null
}

# Build Lambda bundle
Push-Location (Join-Path $PSScriptRoot "..\backend")
npm run build
if ($LASTEXITCODE -ne 0) { throw "Lambda build failed." }

$ZipPath = Join-Path $PSScriptRoot "..\backend\dist\frostgate-lambda.zip"
if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
# Use Python zipfile so nested paths always use POSIX forward slashes for Linux AWS Lambda
python -c "import os, zipfile; root = os.path.abspath('dist/lambda'); zf = zipfile.ZipFile('dist/frostgate-lambda.zip', 'w', zipfile.ZIP_DEFLATED); [zf.write(os.path.join(dp, f), os.path.relpath(os.path.join(dp, f), root).replace(os.sep, '/')) for dp, _, fs in os.walk(root) for f in fs]; zf.close(); print('Zip entries:', zipfile.ZipFile('dist/frostgate-lambda.zip').namelist())"
if ($LASTEXITCODE -ne 0) { throw "Lambda zip packaging failed." }
$Timestamp = Get-Date -Format "yyyyMMddHHmmss"
$S3Key = "lambda/frostgate-$Timestamp.zip"
Write-Host "Uploading Lambda zip to s3://$Bucket/$S3Key..."
aws s3 cp $ZipPath "s3://$Bucket/$S3Key" --profile $Profile --region $Region | Out-Null
Pop-Location

# Never harvest broad local `gh auth token` credentials into a public Lambda.
# Pass an explicit Fine-Grained PAT scoped only to $AllowedGithubRepo via -GithubToken or $env:FROSTGATE_GITHUB_TOKEN.
if (-not $GithubToken) {
    Write-Host "No -GithubToken provided: Lambda will read public PRs unauthenticated and disable comment posting." -ForegroundColor Yellow
}

if (-not $WebhookSecret) {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $existingSecret = (aws lambda get-function-configuration --function-name "frostgate-api-$Stage" --profile $Profile --region $Region --query "Environment.Variables.GITHUB_WEBHOOK_SECRET" --output text 2>$null | Out-String).Trim()
    $ErrorActionPreference = $prevEap
    if ($LASTEXITCODE -eq 0 -and $existingSecret -and $existingSecret -ne "None") {
        $WebhookSecret = $existingSecret
        Write-Host "Reusing existing GITHUB_WEBHOOK_SECRET from Lambda configuration." -ForegroundColor DarkGray
    } else {
        $WebhookSecret = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ })
        Write-Host "Generated a new 32-char GITHUB_WEBHOOK_SECRET in memory (not printed or written to disk)." -ForegroundColor DarkGray
    }
}
$TemplatePath = Join-Path $PSScriptRoot "template.yaml"

Write-Host "Deploying CloudFormation stack $StackName..." -ForegroundColor Cyan
aws cloudformation deploy `
    --profile $Profile `
    --region $Region `
    --stack-name $StackName `
    --template-file $TemplatePath `
    --capabilities CAPABILITY_NAMED_IAM `
    --no-fail-on-empty-changeset `
    --parameter-overrides `
        StageName=$Stage `
        AllowedGithubRepo=$AllowedGithubRepo `
        LambdaCodeBucket=$Bucket `
        LambdaCodeKey=$S3Key `
        GithubToken=$GithubToken `
        GithubWebhookSecret=$WebhookSecret

if ($LASTEXITCODE -ne 0) { throw "CloudFormation deployment failed." }

Write-Host "=== STACK OUTPUTS ===" -ForegroundColor Green
aws cloudformation describe-stacks `
    --profile $Profile `
    --region $Region `
    --stack-name $StackName `
    --query "Stacks[0].Outputs[].{Key:OutputKey,Value:OutputValue}" `
    --output table
