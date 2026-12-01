# Handoff: onde o projeto parou (2026-12-01)

Para o agente que continua. Leia junto com `AGENTS.md`, `README.md` e `CHANGELOG.md`.

## Estado

- Versão 2.1.1. 65 testes passando (`node --test tests/*.test.mjs`), também em UTC, Tóquio, Los Angeles
  e Berlim (a lógica de saúde usa o dia local).
- Publicado em `https://kueno07.github.io/treino/` (repositório `Kueno07/treino`, conta pessoal).
  `tools\publicar-pages.ps1 -Conta Kueno07` reenvia: testes, commit, tag `v<versão>`, push e espera o Pages.
- Programa ABCD por grupo muscular, 4 dias por semana, cardápio por grupo, coach que sugere repetir,
  marca exercício parado e propõe deload.
- 2.1: dados do app Saúde por um atalho do iOS (`ATALHO-SAUDE.md`). O atalho copia JSON; o app cola.
  Esquema dos dados 2 (`health` na loja). `upgradeStore` sobe o esquema 1 sem perda.

## Falta conferir no iPhone (ninguém viu ainda)

- O atalho foi escrito sem um iPhone à mão. Conferir com o dono, na primeira vez que ele montar:
  - nomes das ações e dos tipos em pt-BR;
  - se "Encontrar Amostras de Saúde" tem "Agrupar por: Hora" para FC e Energia Ativa;
  - o texto que "Valor" devolve para Análise do Sono ("Núcleo", "REM", "Acordado", ou número).
    O app aceita texto e número (0 = na cama, 2 = acordado ficam fora), mas um nome novo de fase
    "acordado" precisa entrar em `SONO_FORA` em `js/logic.js`, com teste.
- O balão "Colar" do iPhone ao tocar em Colar dados do Saúde (`navigator.clipboard.readText`). Se falhar,
  o app abre uma caixa para colar à mão.

## Próximos passos possíveis (só com o ok dele)

- Atalho pronto para instalar: precisa de um Mac (`shortcuts sign`). Ele não tem Mac (2026-12-01), então
  monta o atalho à mão pelo roteiro, aberto no iPhone pelo GitHub. Não ofereça o caminho do Mac de novo.
- Automação diária do atalho (Atalhos → Automação → Hora do Dia). Ainda pede o toque em Colar no app,
  porque um app web não lê a área de transferência sem toque.
- Deixar o coach ajustar a carga pela prontidão. Na 2.1 ele só avisa, por decisão.

## Como ele trabalha

- Português do Brasil, direto. Ele não quer fazer nada à mão: o agente faz, e só pede o que a
  plataforma exige dele (login, toque no iPhone).
- Projeto pessoal: sem marca de empresa, sem selo de IA, sem regras do trabalho.
- Ele quer um coach, não uma ficha fixa: liberdade de ordem, com sugestões e alertas.
- Sobe a versão e escreve o CHANGELOG a cada entrega. Rode o build e os testes antes de publicar.
- O login do `gh` é aprovado pelo dono da conta. Nunca digite senha nem código por ele.
