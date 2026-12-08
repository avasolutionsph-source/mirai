# MIRAI go-live: points the license service at miraipos.net, stores the NextPay and Resend keys,
# and deploys the license service to the AVA Supabase project.
# Run it yourself (the keys never leave this computer except to Supabase):
#     powershell -ExecutionPolicy Bypass -File .\go-live.ps1
$ErrorActionPreference = 'Stop'
$ref = 'wclxeglgxblfxfykhzrg'
Set-Location $PSScriptRoot

function Ask([string]$label, [switch]$Secret) {
    if ($Secret) {
        $s = Read-Host -Prompt $label -AsSecureString
        return [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)).Trim()
    }
    return (Read-Host -Prompt $label).Trim()
}

Write-Host "`n== MIRAI go-live ==" -ForegroundColor Red
Write-Host "Press Enter on a question to keep what is already saved.`n"

$npId = Ask 'NextPay client ID (pk_live_...)'
$npSecret = ''
$npAcct = ''
if ($npId) {
    if ($npId -notmatch '^pk_(live|test)_') { throw 'The NextPay client ID must start with pk_live_ (or pk_test_ for testing).' }
    $npSecret = Ask 'NextPay client secret' -Secret
    $npAcct = Ask 'NextPay account ID (where the P499 goes)'
    if (-not $npSecret -or -not $npAcct) { throw 'Client secret and account ID are both needed.' }
}
$resend = Ask 'Resend API key (re_...) - Enter to skip for now' -Secret

$secretArgs = @(
    'MIRAI_SITE_URL=https://miraipos.net/',
    'MIRAI_APP_URL=https://miraipos.net/app/',
    'MIRAI_ALLOWED_ORIGINS=https://miraipos.net,https://www.miraipos.net',
    'MIRAI_SUPPORT_EMAIL=support@miraipos.net'
)
if ($npId) { $secretArgs += "NEXTPAY_CLIENT_ID=$npId", "NEXTPAY_CLIENT_SECRET=$npSecret", "NEXTPAY_ACCOUNT_ID=$npAcct" }
if ($resend) { $secretArgs += "RESEND_API_KEY=$resend", 'MIRAI_EMAIL_FROM=MIRAI <license@miraipos.net>' }

Write-Host "`n[1/2] Saving settings to Supabase..." -ForegroundColor Yellow
npx supabase secrets set --project-ref $ref --yes @secretArgs
if ($LASTEXITCODE -ne 0) { throw 'Saving the settings failed (see above).' }

Write-Host "`n[2/2] Deploying the license service..." -ForegroundColor Yellow
npx supabase functions deploy mirai-license --project-ref $ref --no-verify-jwt --yes
if ($LASTEXITCODE -ne 0) { throw 'Deploy failed (see above).' }

Write-Host "`nChecking it is alive..." -ForegroundColor Yellow
$r = Invoke-RestMethod -Method Post -Uri "https://$ref.supabase.co/functions/v1/mirai-license?action=price" -ContentType 'application/json' -Body '{}'
Write-Host ("License service is LIVE. Price: P{0}" -f ($r.amountCentavos / 100)) -ForegroundColor Green
Write-Host "`nDone. Tell Claude 'tapos' so it can check NextPay and run a test purchase.`n"
