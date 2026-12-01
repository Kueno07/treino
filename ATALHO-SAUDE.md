# Atalho "Treino: Saúde"

Leva peso, gordura, FC de repouso, sono, FC e calorias do app Saúde para o Modo treino. A balança e o
Apple Watch gravam no Saúde, o atalho copia os últimos 30 dias como texto, e o app lê esse texto.
Nada passa por servidor: o texto vai do Atalhos para a área de transferência e dali para o app.

## Uso (depois de montado)

1. Rode o atalho **Treino: Saúde** (ícone na Tela de Início ou widget). Leva alguns segundos.
2. Abra o Modo treino e toque em **Colar dados do Saúde** (tela inicial ou Ajustes). Toque em **Colar**
   no balão do iPhone.

Antes de treinar, para o coach ver o sono da noite e a FC de repouso de hoje.

## Por que montar à mão

Desde o iOS 15 o iPhone só instala arquivo de atalho assinado, e a assinatura só sai de um Mac
(`shortcuts sign`). Sem Mac, o atalho é montado uma vez no app Atalhos, com os passos abaixo.
Os nomes das ações podem variar um pouco conforme a versão do iOS. Entre parênteses, o nome em inglês.

**Abra este roteiro no iPhone:** https://github.com/Kueno07/treino/blob/main/ATALHO-SAUDE.md
Cada bloco de texto tem um botão de copiar no canto. Copie e cole no Atalhos em vez de digitar.
Se digitar, tudo bem: o app aceita as aspas curvas que o iPhone coloca.

## Montar

Abra **Atalhos** → **+** → nomeie **Treino: Saúde**.

### Bloco 1: peso

1. **Encontrar Amostras de Saúde** (Find Health Samples)
   - Tipo: **Peso**
   - Filtro: **Data de Início** · **está nos últimos** · **30 dias**
   - Ordenar por: **Data de Início**, mais antiga primeiro. Sem limite.
2. **Repetir com Cada Item** (Repeat with Each) com as amostras.
3. Dentro do Repetir, **Texto** (Text). Cole isto:

   ```
   {"ini":"","fim":"","v":""}
   ```

   Ficam três pares de aspas vazios. Toque entre cada par e insira a variável **Item de Repetição**,
   escolhendo a propriedade: no 1º **Data de Início**, no 2º **Data de Término**, no 3º **Valor**.
   O resultado fica assim: `{"ini":"`Data de Início`","fim":"`Data de Término`","v":"`Valor`"}`.
   Nas duas datas, toque de novo na variável → **Formato de Data: ISO 8601** → ligue
   **Incluir Hora ISO 8601**.
4. Depois do **Fim da Repetição**: **Combinar Texto** (Combine Text) · **Resultados da Repetição** ·
   com **Personalizado** `,` (só a vírgula).
5. **Definir Variável** (Set Variable) · nome `peso` · valor **Texto Combinado**.

### Blocos 2 a 6: copie o bloco 1

Selecione as ações do bloco 1 → **Duplicar**. Em cada cópia troque só o **Tipo** e o nome da variável:

| Bloco | Tipo no Saúde | Agrupar por | Variável |
|---|---|---|---|
| 2 | Gordura Corporal (Body Fat Percentage) | não | `gordura` |
| 3 | Frequência Cardíaca em Repouso (Resting Heart Rate) | não | `fcRepouso` |
| 4 | Análise do Sono (Sleep Analysis) | não | `sono` |
| 5 | Frequência Cardíaca (Heart Rate) | **Hora** | `fc` |
| 6 | Energia Ativa (Active Energy) | **Hora** | `energia` |

Nos blocos 5 e 6, em **Encontrar Amostras de Saúde**, escolha **Agrupar por: Hora**. Sem isso o Watch
manda milhares de leituras e o atalho fica lento. Se a sua versão não tiver "Agrupar por", deixe sem
agrupar e troque 30 por **14 dias** nesses dois blocos.

### Final

7. **Texto**. Cole isto:

   ```
   {"saude":1,"peso":[],"gordura":[],"fcRepouso":[],"sono":[],"fc":[],"energia":[]}
   ```

   Toque entre cada par de colchetes vazio `[]` e insira a variável de mesmo nome: entre os colchetes
   de `"peso"` a variável **peso**, entre os de `"gordura"` a **gordura**, e assim por diante. Os
   colchetes ficam.
8. **Copiar para Área de Transferência** (Copy to Clipboard).
9. **Mostrar Notificação** (Show Notification): `Saúde copiado. Abra o Treino e toque em Colar dados do Saúde.`

Rode uma vez. O iPhone pede permissão para o Atalhos ler cada tipo do Saúde: toque em **Permitir**.

Opcional: **Compartilhar** → **Adicionar à Tela de Início**, para rodar com um toque.

## O que o app faz com isso

- Peso, gordura e FC de repouso: média por dia. Importar de novo substitui os mesmos dias e mantém os antigos.
- Sono: minutos dormidos por noite, na data em que acordou. Fases "Acordado" e "Na cama" ficam fora;
  trechos do Watch e do iPhone que se sobrepõem contam uma vez. A primeira noite dos 30 dias sai,
  porque pode estar cortada.
- FC e energia: casadas com o horário de cada treino salvo no app (início ao fim). Com amostras por
  hora, a hora conta pela parte que cai dentro do treino, então é uma aproximação. As amostras não
  ficam guardadas; ficam só a FC média e as kcal de cada treino.
- Prontidão na tela inicial: dormiu menos de 6 h, ou FC de repouso 5 bpm ou mais acima da média dos
  14 dias anteriores (com pelo menos 5 dias medidos), o coach avisa para manter a carga. Ele só avisa:
  a carga sugerida não muda.
- Histórico → Corpo: peso com média de 7 dias, resumo por semana (volume por grupo, volume por kg de
  corpo, peso, gordura, FC de repouso, sono, FC e kcal dos treinos) e sono nos treinos com e sem progresso.

## Formato

```json
{"saude":1,
 "peso":[{"ini":"2026-12-01T07:12:00-03:00","fim":"2026-12-01T07:12:00-03:00","v":"82,4"}],
 "sono":[{"ini":"2026-11-30T23:40:00-03:00","fim":"2026-12-01T02:10:00-03:00","v":"Núcleo"}],
 "fc":[{"ini":"2026-12-01T19:00:00-03:00","fim":"2026-12-01T20:00:00-03:00","v":"118"}]}
```

`fim` é opcional. `v` aceita número ou texto com vírgula e unidade ("82,4 kg", "21,3%", "0,213").
Data só com o dia (sem hora) vale meia-noite do iPhone. O teste "atalho: texto como o roteiro monta"
em `tests/logic.test.mjs` usa este formato.
