param(
    [string]$Profile = "telegram-affiliate",
    [string]$Region = "ap-south-1",
    [string]$Stage = "prod",
    [string]$StackName = "frostgate-prod"
)

$ErrorActionPreference = "Stop"

$AccountId = (aws sts get-caller-identity --profile $Profile --region $Region --query "Account" --output text).Trim()
if (-not $AccountId) {
    throw "Failed to resolve AWS Account ID for profile '$Profile'."
}

$Bucket = "frostgate-deploy-$AccountId-$Region"
Write-Host "Deploying FrostGate backend to AWS Account $AccountId in $Region (bucket: $Bucket)..." -ForegroundColor Cyan

# Ensure deployment bucket exists (private, encrypted)
aws s3api head-bucket --bucket $Bucket --profile $Profile --region $Region 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Creating deployment S3 bucket $Bucket..."
    aws s3api create-bucket --bucket $Bucket --region $Region --profile $Profile --create-bucket-configuration LocationConstraint=$Region | Out-Null
    aws s3api put-public-access-block --bucket $Bucket --profile $Profile --region $Region --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true" | Out-Null
}

# Build Lambda bundle
Push-Location (Join-Path $PSScriptRoot "..\backend")
npm run build
if ($LASTEXITCODE -ne 0) { throw "Lambda build failed." }

$ZipPath = Join-Path $PSScriptRoot "..\backend\dist\frostgate-lambda.zip"
if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
Compress-Archive -Path ".\dist\lambda\*" -DestinationPath $ZipPath -Force
$Timestamp = Get-Date -Format "yyyyMMddHHmmss"
$S3Key = "lambda/frostgate-$Timestamp.zip"
Write-Host "Uploading Lambda zip to s3://$Bucket/$S3Key..."
aws s3 cp $ZipPath "s3://$Bucket/$S3Key" --profile $Profile --region $Region | Out-Null
Pop-Location

# Resolve GitHub token strictly in-memory for NoEcho parameter (never written to disk/repo)
$GhToken = ""
if (Get-Command gh -ErrorAction SilentlyContinue) {
    $GhToken = (gh auth token 2>$null | Out-String).Trim()
}

$WebhookSecret = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ })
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
        LambdaCodeBucket=$Bucket `
        LambdaCodeKey=$S3Key `
        GithubToken=$GhToken `
        GithubWebhookSecret=$WebhookSecret

if ($LASTEXITCODE -ne 0) { throw "CloudFormation deployment failed." }

Write-Host "=== STACK OUTPUTS ===" -ForegroundColor Green
aws cloudformation describe-stacks `
    --profile $Profile `
    --region $Region `
    --stack-name $StackName `
    --query "Stacks[0].Outputs[].{Key:OutputKey,Value:OutputValue}" `
    --output table
