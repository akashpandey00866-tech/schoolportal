$body = @{
    identifier = 'akashpandey00866@gmail.com'
    password = 'password123'
} | ConvertTo-Json

Invoke-RestMethod -Uri 'http://localhost:5000/api/auth/login' -Method Post -ContentType 'application/json' -Body $body