param(
    [string]$Profile = $(if ($env:AWS_PROFILE) { $env:AWS_PROFILE } else { "default" }),
    [string]$Region = "ap-south-1",
    [string]$Stage = "prod",
    [string]$StackName = "frostgate-web-prod"
)

$ErrorActionPreference = "Stop"

$TemplatePath = Join-Path $PSScriptRoot "frontend-template.yaml"
Write-Host "Deploying AWS Amplify Hosting stack $StackName..." -ForegroundColor Cyan
aws cloudformation deploy `
    --profile $Profile `
    --region $Region `
    --stack-name $StackName `
    --template-file $TemplatePath `
    --no-fail-on-empty-changeset `
    --parameter-overrides StageName=$Stage

if ($LASTEXITCODE -ne 0) { throw "Frontend Amplify CloudFormation deployment failed." }

$AppId = (aws cloudformation describe-stacks --profile $Profile --region $Region --stack-name $StackName --query "Stacks[0].Outputs[?OutputKey=='AmplifyAppId'].OutputValue" --output text).Trim()
$FrontendUrl = (aws cloudformation describe-stacks --profile $Profile --region $Region --stack-name $StackName --query "Stacks[0].Outputs[?OutputKey=='FrontendUrl'].OutputValue" --output text).Trim()

$OutDir = Join-Path $PSScriptRoot "..\web\out"
if (-not (Test-Path $OutDir)) {
    throw "web/out not found. Run npm run build in web/ first."
}

$ZipPath = Join-Path $PSScriptRoot "..\web\frostgate-web.zip"
if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
Write-Host "Packaging web/out with POSIX paths into $ZipPath..." -ForegroundColor Cyan
python -c "import os, zipfile, sys; root = os.path.abspath(sys.argv[1]); dst = os.path.abspath(sys.argv[2]); zf = zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED); [zf.write(os.path.join(dp, f), os.path.relpath(os.path.join(dp, f), root).replace(os.sep, '/')) for dp, _, fs in os.walk(root) for f in fs]; zf.close(); print('Files packaged:', len(zipfile.ZipFile(dst).namelist()))" $OutDir $ZipPath
if ($LASTEXITCODE -ne 0) { throw "Frontend zip packaging failed." }

Write-Host "Creating Amplify manual deployment for app $AppId / branch $Stage..." -ForegroundColor Cyan
$deployJson = aws amplify create-deployment --profile $Profile --region $Region --app-id $AppId --branch-name $Stage | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw "amplify create-deployment failed." }

$jobId = $deployJson.jobId
$uploadUrl = $deployJson.zipUploadUrl
Write-Host "Uploading zip to Amplify pre-signed URL (job $jobId)..." -ForegroundColor Cyan
curl.exe -sSf -X PUT -T $ZipPath -H "Content-Type: application/zip" $uploadUrl
if ($LASTEXITCODE -ne 0) { throw "Amplify zip upload failed." }

Write-Host "Starting Amplify deployment job $jobId..." -ForegroundColor Cyan
aws amplify start-deployment --profile $Profile --region $Region --app-id $AppId --branch-name $Stage --job-id $jobId | Out-Null
if ($LASTEXITCODE -ne 0) { throw "amplify start-deployment failed." }

for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 3
    $status = (aws amplify get-job --profile $Profile --region $Region --app-id $AppId --branch-name $Stage --job-id $jobId --query "job.summary.status" --output text).Trim()
    Write-Host "  Amplify job $jobId status: $status"
    if ($status -eq "SUCCEED") { break }
    if ($status -eq "FAILED" -or $status -eq "CANCELLED") { throw "Amplify deployment $status." }
}

if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }

Write-Host "=== FRONTEND LIVE ===" -ForegroundColor Green
Write-Host "URL: $FrontendUrl"
Write-Host "AppId: $AppId"
