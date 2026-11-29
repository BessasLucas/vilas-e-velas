param([string]$Raiz, [int]$Porta = 8123)
$tipos = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.svg' = 'image/svg+xml' }
$ouvinte = New-Object System.Net.HttpListener
$ouvinte.Prefixes.Add("http://localhost:$Porta/")
$ouvinte.Start()
Write-Host "Servindo $Raiz em http://localhost:$Porta/"
while ($ouvinte.IsListening) {
  $ctx = $ouvinte.GetContext()
  try {
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($rel -eq '') { $rel = 'index.html' }
    $caminho = [IO.Path]::GetFullPath((Join-Path $Raiz $rel))
    if ($caminho.StartsWith([IO.Path]::GetFullPath($Raiz)) -and (Test-Path $caminho -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($caminho)
      $ext = [IO.Path]::GetExtension($caminho).ToLower()
      if ($tipos.ContainsKey($ext)) { $ctx.Response.ContentType = $tipos[$ext] }
      $ctx.Response.Headers.Add('Cache-Control', 'no-store')
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $ctx.Response.StatusCode = 404
    }
  } catch {
    $ctx.Response.StatusCode = 500
  } finally {
    $ctx.Response.Close()
  }
}
