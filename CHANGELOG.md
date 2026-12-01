# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Versões em semver.

## [2.1.1] - 2026-12-01

### Corrigido
- Texto do atalho com aspas curvas (“ ”) era recusado. O iPhone troca as aspas ao digitar no Atalhos
  (Pontuação Inteligente); agora o app aceita.

### Mudado
- Roteiro do atalho com modelos para copiar e colar no iPhone, com espaço vazio onde entra cada variável.

## [2.1.0] - 2026-12-01

Cruza a balança e o Apple Watch pelo app Saúde.

### Adicionado
- Atalho do iOS "Treino: Saúde" (roteiro em `ATALHO-SAUDE.md`): copia 30 dias de peso, gordura, FC de
  repouso, sono, FC e energia ativa. No app: Colar dados do Saúde (tela inicial e Ajustes) ou Importar
  arquivo do Saúde.
- Prontidão na tela inicial: sono abaixo de 6 h ou FC de repouso 5 bpm acima da média de 14 dias pede
  para manter a carga da última vez. Só avisa; a sugestão de carga não muda.
- FC média e kcal de cada treino, casadas pelo horário da sessão, no histórico.
- Histórico → Corpo: peso com média de 7 dias, resumo por semana (volume por grupo, volume por kg de
  corpo, peso, gordura, FC de repouso, sono, FC e kcal) e sono nos treinos com e sem progresso.

### Mudado
- Esquema dos dados 1 → 2: a loja ganhou `health`. Backup da 2.0 (esquema 1) continua importando.

### Corrigido
- Loja de outro esquema era apagada em silêncio na abertura. Agora o esquema 1 sobe sem perda, e uma
  loja desconhecida é guardada à parte (`treino.v1.guardado`) antes de o app começar do zero.

## [2.0.1] - 2026-12-01

### Corrigido
- Backup no artefato: o botão "Salvar arquivo de backup" volta a gravar o .json, com a confirmação do Claude. Sem a permissão, fica só "Copiar backup".
- Comando dos testes: `node --test tests/` não abre mais a pasta no Node 22 em diante e falhava antes de
  rodar qualquer teste, inclusive dentro do `publicar-pages.ps1`. Agora é `node --test tests/*.test.mjs`.

## [2.0.0] - 2026-12-01

Programa novo: ABCD por grupo muscular, com escolha livre.

### Mudado
- De A/B corpo inteiro para quatro dias por grupo: A peito e tríceps, B pernas (quadríceps), C costas e
  bíceps, D ombro, glúteo e posterior. 4 treinos por semana nas duas fases.
- Sem sequência fixa: a tela do dia mostra os grupos e ele toca no exercício que quiser fazer agora.
- Ombro saiu do dia de peito e foi para o D.
- Fase 2 pede 12 treinos feitos.
- A ficha em PDF mostra uma página por dia com o cardápio de cada grupo.

### Adicionado
- Cardápio por grupo: 5 opções e faz 3 nos grupos grandes, 4 e faz 2 nos pequenos.
- Sugestão do coach por grupo: repete o último treino da mesma letra e sugere trocar o exercício parado
  em 4 treinos seguidos.
- Escolha do dia na tela inicial, com o rodízio como padrão.
- Migração: treino em andamento da 1.x vira concluído; sem séries, é descartado.

### Removido
- Alternativa fixa por exercício e o bi-set do treino B. Máquina ocupada: escolha outra opção do cardápio.

## [1.2.0] - 2026-11-26

Revisão do programa pelo personal.

### Corrigido
- Carga subia um degrau inteiro do aparelho mesmo quando ele passava de 10% da carga (5 kg em 20 kg = 25%).
  Agora pede 2 reps acima do topo da faixa antes de subir.

### Mudado
- Aquecimento a 50% em todos os principais: o stiff do treino B ficava sem.
- Deload por travamento conta 2 sessões seguidas do mesmo treino (A com A, B com B), e não mais um A e um B.
- Fase 2 começa na semana 5 só com 8 treinos feitos.

### Adicionado
- Panturrilha no leg press no treino A (alternativa: panturrilha em pé), 2 × 12–15.
- Ficha em PDF gerada do programa: `node tools/ficha.mjs` e impressão pelo Edge.

## [1.1.0] - 2026-11-26

### Adicionado
- Versão web numa página só (`node tools/build-artifact.mjs` gera `dist-artifact/`), publicada como
  Artifact do Claude. Não funciona offline.
- Backup por copiar e colar o texto, além do arquivo.

### Mudado
- Confirmações e digitação de valores abrem um diálogo na tela no lugar das caixas do navegador.

## [1.0.0] - 2026-11-26

### Adicionado
- Treinos A e B alternados, fase 1 (semanas 1 a 4) e fase 2 (semana 5 em diante).
- Alternativa fixa por exercício, com fotos do free-exercise-db e instruções.
- Registro de carga, reps e RIR por série, com "da última vez".
- Sugestão de carga por progressão dupla e aquecimento a 50%.
- Deload a cada 6 a 8 semanas ou depois de 2 sessões sem progresso.
- Descanso com som e tela piscando, tela acesa durante o treino.
- Histórico com gráfico por exercício, backup JSON.
- Funciona offline. A troca de versão espera o treino acabar.

## Voltar uma versão

```powershell
git revert <commit>
```

```powershell
node tools/build.mjs
```

Faça o push. O iPhone pega a versão anterior na próxima vez que abrir com sinal, porque o build gera
um hash novo.
