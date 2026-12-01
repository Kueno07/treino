# Handoff: onde o projeto parou (2026-12-01)

Para o agente que continua no PC pessoal. Leia junto com `AGENTS.md`, `README.md` e `CHANGELOG.md`.

## Estado

- Versão 2.0.1. 51 testes passando (`node --test tests/*.test.mjs`).
- Programa ABCD por grupo muscular, 4 dias por semana: A peito e tríceps, B pernas (quadríceps),
  C costas e bíceps, D ombro, glúteo e posterior. Cada grupo tem um cardápio ("faz 3 de 5"). Ele
  escolhe a ordem e os exercícios. O app age como coach: sugere repetir, marca exercício parado
  e propõe troca e deload.
- Até agora o app rodava como artefato no claude.ai (`tools/build-artifact.mjs`). O backup lá salva
  o arquivo `.json` pela permissão de downloads do Claude.
- O git começa do zero aqui. O repositório e o commit ainda não existem.

## Próximo passo 1: publicar

`powershell -ExecutionPolicy Bypass -File tools\publicar-pages.ps1 -Conta <login> -Simular`, depois
sem `-Simular`. O script cria o repositório público `treino`, faz commit e tag, envia, liga o
GitHub Pages e espera `https://<login>.github.io/treino/` responder. Ele recusa conta da NETZSCH.
O login do `gh` é aprovado pelo dono da conta. Nunca digite senha nem código por ele.

Depois de publicar: o histórico está no iPhone, dentro do artefato. Peça a ele dois toques:
artefato → Ajustes → Salvar arquivo de backup; app novo → Ajustes → Importar backup.

## Próximo passo 2: versão 2.1, cruzar saúde (só com o ok dele)

Pedido dele: "algo que sabe minhas respostas e analise tudo. Tenho o app da balança e o do Apple
Watch. Dá para cruzar?"

- Um app web não lê o HealthKit. O caminho proposto é este: a balança e o Watch gravam no app
  Saúde; um atalho do iOS (Atalhos) exporta peso, % de gordura, FC de repouso, FC e calorias dos
  treinos num JSON; o app importa esse arquivo.
- Cruzamentos: peso do corpo contra carga e volume por grupo, FC média por sessão, dias de rendimento
  baixo contra sono e FC de repouso, e tendência semanal.
- Ainda falta decidir o formato do JSON do atalho e se o atalho roda sozinho (automação diária) ou
  por toque. O arquivo do atalho precisa ser gerado e entregue a ele pronto para instalar.
- Muda o formato dos dados: suba `schemaVersion` e trate o backup antigo em `validateBackup`.

## Como ele trabalha

- Português do Brasil, direto. Ele não quer fazer nada à mão: o agente faz, e só pede o que a
  plataforma exige dele (login, toque no iPhone).
- Projeto pessoal: sem marca de empresa, sem selo de IA, sem regras do trabalho.
- Ele quer um coach, não uma ficha fixa: liberdade de ordem, com sugestões e alertas.
- Sobe a versão e escreve o CHANGELOG a cada entrega. Rode o build e os testes antes de publicar.
