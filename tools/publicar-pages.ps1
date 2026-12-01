# Publica o Modo treino no GitHub Pages da conta logada no gh. Roda no PC pessoal, dentro da pasta treino.
#   powershell -ExecutionPolicy Bypass -File tools\publicar-pages.ps1 -Conta <login>   (publica)
#   powershell -ExecutionPolicy Bypass -File tools\publicar-pages.ps1 -Simular   (so mostra o que faria)
# Pode rodar de novo: se o repositorio ja existe, so envia o que mudou.
param([string]$Repo = 'treino', [string]$Conta = '', [switch]$Simular)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

function Probe([scriptblock]$c) { $ErrorActionPreference = 'Continue'; $global:LASTEXITCODE = 0; & $c 2>$null | Out-Null; return ($LASTEXITCODE -eq 0) }
function Step($msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Run([scriptblock]$cmd) {
  $show = $ExecutionContext.InvokeCommand.ExpandString($cmd.ToString().Trim())
  if ($Simular) { Write-Host "    [simulacao] $show"; return }
  $global:LASTEXITCODE = 0
  & $cmd
  if ($LASTEXITCODE -ne 0) { throw "falhou: $show" }
}

Step 'Conferindo ferramentas'
foreach ($t in 'git', 'gh') {
  if (-not (Get-Command $t -ErrorAction SilentlyContinue)) { throw "$t nao instalado. Instale com: winget install --id $(if ($t -eq 'git') {'Git.Git'} else {'GitHub.cli'}) -e" }
}
if (-not (Test-Path 'index.html') -or -not (Test-Path 'sw.js')) { throw 'Rode dentro da pasta treino (precisa de index.html e sw.js).' }
if (-not (Probe { gh auth status })) { throw 'gh sem login. Rode: gh auth login --web  (a senha e o codigo ficam com o dono da conta)' }
$owner = (gh api user --jq .login).Trim()
if ($owner -match 'netzsch') { throw "gh logado em $owner (conta do trabalho). Este app e pessoal: rode no PC pessoal." }
if ($Conta -and $owner -ne $Conta) { throw "gh logado em $owner, mas -Conta pede $Conta. Troque com: gh auth switch" }
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
Write-Host "    conta: $owner   repositorio: $Repo   versao: $version"

if (Get-Command node -ErrorAction SilentlyContinue) {
  Step 'Testes'
  Run { node --test tests/*.test.mjs }
}

Step 'Git local'
if (-not (Test-Path '.git')) { Run { git init -b main } }
if (-not (git config user.name)) { Run { git config user.name "$owner" } }
if (-not (git config user.email)) { Run { git config user.email "$owner@users.noreply.github.com" } }
Run { git add -A }
if ($Simular -or (git status --porcelain)) { Run { git commit -m "feat: Modo treino $version" } }
if ($Simular -or -not (git tag -l "v$version")) { Run { git tag v$version } }

Step 'Repositorio no GitHub'
if (-not (Probe { gh repo view "$owner/$Repo" })) {
  Run { gh repo create $Repo --public --source . --remote origin --description "Modo treino: app de treino ABCD" }
} elseif (-not (Probe { git remote get-url origin })) {
  Run { git remote add origin https://github.com/$owner/$Repo.git }
}
Run { git push -u origin main --tags }

Step 'GitHub Pages'
if (-not (Probe { gh api "repos/$owner/$Repo/pages" })) { Run { gh api -X POST repos/$owner/$Repo/pages -f "source[branch]=main" -f "source[path]=/" } }
$url = "https://$owner.github.io/$Repo/"
if ($Simular) { Write-Host "    [simulacao] esperaria $url responder"; Step "Fim da simulacao. Endereco: $url"; exit 0 }

Step "Esperando $url (ate 5 min)"
$ok = $false
for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
  Start-Sleep 10
  try { $r = Invoke-WebRequest "$url`sw.js" -UseBasicParsing -TimeoutSec 15; $ok = $r.StatusCode -eq 200 -and $r.Content -match 'Modo|CACHE|cache' } catch { }
}
if (-not $ok) { throw "O Pages ainda nao respondeu. Veja https://github.com/$owner/$Repo/actions e rode de novo." }
Step "Publicado: $url"




