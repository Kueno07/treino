# Modo treino

App de treino ABCD por grupo muscular para iPhone. Roda no Safari, instala na tela de início e
funciona sem sinal. Não tem login nem servidor: os dados ficam no aparelho (localStorage) e saem por backup JSON.

## O que faz

- Quatro dias em rodízio, 4x por semana: A peito e tríceps, B pernas (quadríceps), C costas e bíceps,
  D ombro, glúteo e posterior.
- Cada dia tem grupos, e cada grupo tem um cardápio. Grupo grande: 5 opções, faz 3. Grupo pequeno:
  4 opções, faz 2. Aquecimento, abdômen e cardio: faz 1.
- Ele escolhe o que fazer e em que ordem. O coach marca a sugestão de cada grupo: repete o que foi feito
  no último treino da mesma letra e só sugere trocar um exercício com carga parado em 4 treinos seguidos.
- Fase 1 (semanas 1 a 4): 2 séries, RIR 3, 10 min de cardio. Fase 2 (semana 5 em diante, com 12 treinos
  feitos): 3 séries, RIR 2, 15 a 20 min de cardio. Composto 10 a 12 reps e 90 s; isolado 12 a 15 e 60 s.
- Cada exercício tem foto de início e fim, posição, passos, erros comuns, respiração e músculo.
- Registro de carga, reps e RIR por série. Mostra "da última vez" e sugere a carga de hoje por
  progressão dupla: bateu o topo da faixa com folga, sobe 2 a 5%; ficou abaixo do piso, reduz. Se o
  degrau do aparelho passar de 10% da carga, pede 2 reps acima do topo antes de subir.
- Aquecimento a 50% no primeiro composto de cada grupo.
- Deload a cada 6 a 8 semanas ou depois de 2 treinos seguidos da mesma letra sem progresso.
- Descanso com contagem, som e tela piscando. Tela acesa durante o treino.
- Saúde (2.1): um atalho do iOS copia peso, gordura, FC de repouso, sono, FC e calorias do app Saúde
  (balança e Apple Watch) e o app cola. O coach avisa quando o sono foi curto ou a FC de repouso subiu,
  cada treino ganha FC média e kcal, e Histórico → Corpo cruza peso, volume por grupo e sono por semana.
  Como montar o atalho: [ATALHO-SAUDE.md](ATALHO-SAUDE.md).
- Histórico com gráfico por exercício. Exportar e importar backup em JSON. Treino em andamento da
  versão 1 é salvo como concluído na primeira abertura da 2.0.

## Usar no iPhone

1. Abra o link do GitHub Pages no Safari.
2. Compartilhar → Adicionar à Tela de Início.
3. Abra pelo ícone uma vez com sinal. Depois disso funciona offline.
4. No Apple Watch, abra "Treino de força tradicional" no app Treino para contar calorias e batimentos.

O iPhone não vibra a partir de um app web. O aviso de fim do descanso é som e tela piscando.

## Publicar (no PC pessoal)

Automático, com git e gh logados na conta pessoal: `powershell -ExecutionPolicy Bypass -File tools\publicar-pages.ps1 -Conta <login>`. Cria o repositório, envia, liga o Pages e espera o link responder. `-Simular` só mostra os passos. Recusa conta da NETZSCH.

Na mão:

1. No github.com, com a conta pessoal, crie o repositório `treino` (público, sem README).
2. Descompacte `treino-2.0.1.zip` e abra o PowerShell dentro da pasta `treino`:

   ```powershell
   git init -b main
   ```

   ```powershell
   git add -A
   ```

   ```powershell
   git commit -m "feat: app Modo treino 2.0.1"
   ```

   ```powershell
   git tag v2.0.1
   ```

   ```powershell
   git remote add origin https://github.com/<sua-conta>/treino.git
   ```

   ```powershell
   git push -u origin main --tags
   ```

3. No GitHub: Settings → Pages → Source "Deploy from a branch", branch `main`, pasta `/ (root)`, Save.
4. Em 1 a 2 minutos o link `https://<sua-conta>.github.io/treino/` abre. Abra no Safari do iPhone.
5. Traga o histórico: no artefato, Ajustes → Salvar arquivo de backup. No app novo, Ajustes →
   Importar backup e escolha o arquivo.

Sem git no PC: na página do repositório vazio, "uploading an existing file", arraste o conteúdo da
pasta `treino` (não a pasta) e confirme. Depois siga do passo 3.

## Mudou algo? Rode o build

```powershell
node tools/build.mjs
```

```powershell
node --test tests/*.test.mjs
```

O build gera `sw.js` (lista de arquivos e versão por hash) e `CREDITS.md`. Sem ele o iPhone continua
com a versão antiga no cache. A troca de versão só acontece quando não há treino em andamento.

Para ver no computador:

```powershell
python -m http.server 8827 --bind 127.0.0.1
```

## Versão web (Artifact do Claude)

```powershell
node tools/build-artifact.mjs
```

Gera `dist-artifact/index.html` e copia `img/` para lá. Essa versão abre no claude.ai com login, não
funciona offline e salva o backup em arquivo com a confirmação do Claude. Os dados ficam no navegador onde ela abre:
não passam para a versão do GitHub Pages sem o backup.

## Ficha em PDF

```powershell
node tools/ficha.mjs
```

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --headless --no-pdf-header-footer --print-to-pdf="$PWD\dist-ficha\modo-treino-ficha.pdf" "$PWD\dist-ficha\ficha.html"
```

A ficha sai de `js/program.js`, então muda junto com o app.

## Decisão

| Ponto | Escolha |
|---|---|
| Referências | Hevy e Strong (apps de registro de treino). Hevy foi descartado: registra bem, mas não traz o programa, a fase, o deload nem a sugestão de carga deste plano sem montar tudo à mão. |
| Escolhido | PWA sem dependências, sem build de framework, em GitHub Pages. |
| Escala | 1 pessoa, 1 aparelho. Quebra com 2 aparelhos (sem sincronização) e se o Safari apagar os dados (por isso o backup e o `storage.persist()`). Outro mantenedor lê em uma tarde: 3 arquivos de JS. |
| Identidade | Nenhuma. Sem login. |
| Dados | localStorage `treino.v1` no aparelho, backup JSON com versão de esquema (2 desde a 2.1; o 1 sobe sem perda). |
| Operação | Arquivos estáticos. Atualiza ao abrir com sinal. |
| Integração | App Saúde por um atalho do iOS que copia texto; o app cola. Um app web não lê o HealthKit direto. |
| Saída | Exportar JSON e apagar o repositório. |

## Arquivos

- `js/program.js`: fases, exercícios, dias, grupos e cardápios. Para trocar um exercício, mude aqui.
- `js/logic.js`: regras puras (fase, rodízio, prescrição, sugestão do coach, carga, aquecimento, deload, backup, migração). Testadas.
- `js/app.js`: telas e fluxo.
- `tests/logic.test.mjs`: testes das regras.
- `TESTES.md`: personas e casos para conferir na mão.
- `CREDITS.md`: origem e licença de cada imagem.
