param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()

function New-FactorValue {
  $bytes = New-Object byte[] 32
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($bytes); return [BitConverter]::ToString($bytes).Replace('-','').ToLowerInvariant() }
  finally { $rng.Dispose(); [Array]::Clear($bytes,0,$bytes.Length) }
}
function Add-MissingFactor([string]$contents,[string]$value) {
  if ($value -cnotmatch '\A[0-9a-fA-F]{64}\z') { throw 'Invalid key format' }
  if ($contents -match '(?im)^\s*(?:export\s+)?ADMIN_FACTOR_KEY\s*(?:=|:)') { throw 'Key already present' }
  return $contents.TrimEnd([char[]]"`r`n")+"`r`nADMIN_FACTOR_KEY="+$value+"`r`n"
}
function Clear-OwnClipboard {
  if (!$script:generated) { return }
  try { if ([Windows.Forms.Clipboard]::GetText() -ceq $script:generated) { [Windows.Forms.Clipboard]::Clear() } } catch {}
}
function Add-Label([string]$text,[int]$y,[int]$height) {
  $label=New-Object Windows.Forms.Label
  $label.Text=$text
  $label.SetBounds(22,$y,536,$height)
  $form.Controls.Add($label)
  return $label
}
function Add-Check([string]$text,[int]$y) {
  $box=New-Object Windows.Forms.CheckBox
  $box.Text=$text
  $box.SetBounds(22,$y,536,46)
  $form.Controls.Add($box)
  return $box
}
if ($SelfTest) {
  $key=New-FactorValue
  $fixture="JWT_SECRET=sample`nA=B"
  $result=Add-MissingFactor $fixture $key
  if (!$result.StartsWith($fixture) -or $result.Length -lt 64) {throw 'append failed'}
  foreach ($invalid in @($result, 'export ADMIN_FACTOR_KEY = existing','ADMIN_FACTOR_KEY=')) {
    $refused=$false
    try { $null=Add-MissingFactor $invalid $key } catch { $refused=$true }
    if (!$refused) { throw 'overwrite check failed' }
  }
  $refused=$false
  try { $null=Add-MissingFactor $fixture 'short' } catch { $refused=$true }
  if (!$refused) { throw 'format check failed' }
  Write-Output 'Helper checks passed'
  exit 0
}

$path=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../.env'))
$utf8=New-Object Text.UTF8Encoding($false,$true)
try {
  $original=[IO.File]::ReadAllBytes($path)
  $contents=$utf8.GetString($original)
  if ($env:ADMIN_FACTOR_KEY -or $contents -match '(?im)^\s*(?:export\s+)?ADMIN_FACTOR_KEY\s*(?:=|:)') {
    [void][Windows.Forms.MessageBox]::Show('Local ADMIN_FACTOR_KEY is already configured. Nothing was changed.','School Portal')
    exit 0
  }
  Push-Location (Split-Path -Parent $path)
  try {
    $query="const env=require('dotenv').parse(require('fs').readFileSync('.env'));const url=new URL(env.MONGODB_URI);if(!url.hostname||!env.MONGODB_DB_NAME||env.ADMIN_FACTOR_KEY)process.exit(1);console.log(JSON.stringify({host:url.hostname,db:env.MONGODB_DB_NAME}))"
    $identity=(& node -e $query 2>$null | ConvertFrom-Json)
    if ($LASTEXITCODE -ne 0 -or !$identity.host -or !$identity.db) {throw 'Database information unavailable'}
  } finally { Pop-Location }
} catch {
  [void][Windows.Forms.MessageBox]::Show('Could not verify local configuration. No changes were made.','School Portal')
  exit 1
}
$form=New-Object Windows.Forms.Form
$form.Text='School Portal | Authenticator setup'
$form.ClientSize=New-Object Drawing.Size(580,618)
$form.FormBorderStyle='FixedDialog'
$form.StartPosition='CenterScreen'
$form.MaximizeBox=$false
$form.Font=New-Object Drawing.Font('Segoe UI',10)
$form.AutoScaleMode='Dpi'
$heading=Add-Label 'Connect the same authenticator to Render' 16 34
$heading.Font=New-Object Drawing.Font('Segoe UI',15,[Drawing.FontStyle]::Bold)
$null=Add-Label "1. Compare Render Environment with this trusted backend.`nMONGODB_URI  (host only)    $($identity.host)`nMONGODB_DB_NAME              $($identity.db)" 62 78
$matched=Add-Check 'I verified the same database host, database name and school owner on both servers.' 142
$null=Add-Label '2. Check ADMIN_FACTOR_KEY on Render, including linked groups. Never change JWT_SECRET.' 194 44
$new=New-Object Windows.Forms.RadioButton
$new.Text='Missing on Render'
$new.SetBounds(22,240,230,32)
$form.Controls.Add($new)
$existing=New-Object Windows.Forms.RadioButton
$existing.Text='Already on Render'
$existing.SetBounds(274,240,250,32)
$form.Controls.Add($existing)
$copy=New-Object Windows.Forms.Button
$copy.Text='Generate and copy key'
$copy.SetBounds(22,285,225,40)
$copy.Enabled=$false
$form.Controls.Add($copy)
$inputBox=New-Object Windows.Forms.TextBox
$inputBox.UseSystemPasswordChar=$true
$inputBox.SetBounds(274,292,278,32)
$inputBox.Enabled=$false
$form.Controls.Add($inputBox)
$note=Add-Label 'Select the matching option above. Never paste the key into chat.' 340 84
$note.ForeColor=[Drawing.Color]::DarkSlateGray
$verified=Add-Check 'I verified ADMIN_FACTOR_KEY is saved on Render and the service is running. I have offline recovery codes.' 424
$save=New-Object Windows.Forms.Button
$save.Text='Save missing local key'
$save.SetBounds(22,485,245,44)
$save.Enabled=$false
$form.Controls.Add($save)
$close=New-Object Windows.Forms.Button
$close.Text='Close'
$close.SetBounds(416,485,136,44)
$form.Controls.Add($close)
$status=Add-Label 'Only the missing local ADMIN_FACTOR_KEY will be added.' 541 68
$script:generated=$null
$script:done=$false
$refresh={
  if($script:done){return}
  $copy.Enabled=$matched.Checked -and $new.Checked
  $inputBox.Enabled=$matched.Checked -and $existing.Checked
  $save.Enabled=$matched.Checked -and $verified.Checked -and (($existing.Checked -and $inputBox.Text.Trim() -cmatch '\A[0-9a-fA-F]{64}\z') -or ($new.Checked -and !!$script:generated))
}
$matched.Add_CheckedChanged($refresh)
$verified.Add_CheckedChanged($refresh)
$inputBox.Add_TextChanged($refresh)
$new.Add_CheckedChanged({
  $verified.Checked=$false
  if($new.Checked){$note.Text='Copy the new value. In Render add ADMIN_FACTOR_KEY, paste the value, select Save and deploy for the existing build, then wait for Live. Keep this window open.'}
  & $refresh
})
$existing.Add_CheckedChanged({
  $verified.Checked=$false
  if($existing.Checked){$note.Text='Paste the existing 64-character hexadecimal Render value in the hidden field above. Do not generate another key. Clear your clipboard afterwards.'}
  & $refresh
})
$copy.Add_Click({
  try {
    if(!$script:generated){$script:generated=New-FactorValue}
    $clip=New-Object Windows.Forms.DataObject
    $clip.SetText($script:generated)
    $clip.SetData('CanIncludeInClipboardHistory',[IO.MemoryStream]::new([byte[]](0,0,0,0)))
    $clip.SetData('CanUploadToCloudClipboard',[IO.MemoryStream]::new([byte[]](0,0,0,0)))
    [Windows.Forms.Clipboard]::SetDataObject($clip,$true,5,100)
    $copy.Text='Copy same key again'
    $status.Text='Copied. Paste only in Render. Closing clears this copy from the clipboard.'
    & $refresh
  } catch { $status.Text='Clipboard unavailable. Retry before saving.' }
})
$save.Add_Click({
  try {
    if(!$matched.Checked -or !$verified.Checked -or $script:done){return}
    $value=if($new.Checked){$script:generated}else{$inputBox.Text.Trim()}
    $null=Add-MissingFactor $contents $value
    $file=[IO.File]::Open($path,'Open','ReadWrite','None')
    try {
      $bytes=New-Object byte[] $file.Length
      if($file.Length -ne $original.Length -or $file.Read($bytes,0,$bytes.Length) -ne $bytes.Length -or $utf8.GetString($bytes) -cne $contents){throw 'Configuration changed'}
      $suffix=$utf8.GetBytes("`r`nADMIN_FACTOR_KEY="+$value+"`r`n")
      $file.Write($suffix,0,$suffix.Length)
      $file.Flush($true)
    } finally { $file.Dispose() }
    $script:done=$true
    $save.Enabled=$false
    $copy.Enabled=$false
    $inputBox.Clear()
    Clear-OwnClipboard
    $status.Text='Saved. Restart the local backend. Sign out on localhost and sign back in with a fresh authenticator code. Wait for the next code before signing in on mobile.'
    $status.ForeColor=[Drawing.Color]::DarkGreen
  } catch { $status.Text='Save stopped. Check the local file and restart this helper if needed. Do not create a second Render key.' }
})
$close.Add_Click({$form.Close()})
$form.Add_FormClosed({Clear-OwnClipboard})
$form.Add_Shown({$form.Activate()})
[void]$form.ShowDialog()
$form.Dispose()
