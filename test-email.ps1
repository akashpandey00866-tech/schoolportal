$body = @{ email = 'akashpandey00866@gmail.com' } | ConvertTo-Json
$response = Invoke-RestMethod -Uri 'http://localhost:5000/api/auth/forgot-password/send-otp' -Method Post -ContentType 'application/json' -Body $body
$response | ConvertTo-Json -Depth 5