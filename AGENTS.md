# Regras do repositório

- Projeto pessoal. Sem marca de empresa e sem selo.
- Sem dependências de npm e sem passo de build de framework. JavaScript em módulos ES.
- Regra de treino nova ou mudada entra em `js/logic.js` com teste em `tests/logic.test.mjs`.
  Bug corrigido deixa um teste que falha sem o conserto.
- Depois de mudar qualquer arquivo do app: `node tools/build.mjs` e `node --test tests/*.test.mjs`.
  Não edite `sw.js` nem `CREDITS.md` à mão.
- Imagem nova só de fonte com licença livre, registrada em `CREDITS.md` pelo build.
- Mudança de formato dos dados sobe `schemaVersion` e trata o backup antigo em `validateBackup`.
- Servidor local só em 127.0.0.1, porta 8827.
- Commits no padrão Conventional Commits.
