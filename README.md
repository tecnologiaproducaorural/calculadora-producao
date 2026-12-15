# Pesagem Produção

Aplicativo da **Produção Consultoria Rural** para o celular. Funciona sem internet.

**Endereço:** https://tecnologiaproducaorural.github.io/calculadora-producao/

O aplicativo é só de **pesagem** desde 15/12/2026 (antes se chamava Calculadora Produção e tinha também ágio, leilão e pasto):

- **Pesagem:** lote (a pasto) ou baia (confinamento), raça, brinco, anca, peso e observação; conta os animais e faz as médias por lote ou baia (e por raça, quando há mais de uma); com a arroba do dia (opcional, no alto), mostra o valor do gado. Ao finalizar, gera o PDF (mesmas contas da planilha de embarque). Aguenta 1.000 animais, com busca para corrigir qualquer peso. Raça com um toque nos botões.
- **Brinco e anca sem digitar:** o botão da câmera lê o brinco SISBOV (número completo de 15 dígitos, pelo código de barras ou pelo número impresso, conferido com o número de manejo) e o número marcado a fogo na anca. Lê várias vezes e só confirma quando as leituras batem; dá para corrigir antes de usar. Funciona sem internet depois de baixado uma vez. Bastão de brinco eletrônico ligado por Bluetooth como teclado: a leitura vai sozinha para o brinco e aparece o teclado do app para o peso.
- **Ganho de peso:** comparada com uma pesagem anterior (o app sugere a última da mesma fazenda), mostra o GMD do lote ou baia e de cada animal pelo brinco (ou pela anca), inclusive na hora de pesar, e vai no PDF.
- **Abate:** o resultado do frigorífico (peso de carcaça, valor da @ vendida, bonificação e descontos) dá o rendimento real e o valor da venda (venda + bonificação − descontos), e vai no PDF.
- **Envio:** cada pesagem finalizada vai sozinha para o Google Drive da Produção (sem internet, espera o sinal voltar). "Nova pesagem" deixa tudo em branco para a próxima; as finalizadas continuam salvas.

## Como instalar no celular
1. Abra o endereço acima no celular (Chrome no Android, Safari no iPhone).
2. Android: menu **⋮** → **Adicionar à tela inicial** (ou **Instalar app**). iPhone: **Compartilhar** → **Adicionar à Tela de Início**.
3. Pronto: o ícone da Produção fica na tela inicial. O aplicativo se atualiza sozinho quando é aberto com internet.

Os cálculos ficam no celular de quem usa. As pesagens finalizadas vão para o Google Drive da Produção. Nada é enviado para este repositório.

## Para quem for mexer
Leia o `CLAUDE.md`. Resumo: `npm install && npm test`, `node ferramentas/montar.js site`, `python3 testes/telas_test.py site testes/saida` e `python3 testes/leitor_test.py site testes/saida`. Todo commit na branch `main` é testado e publicado pelo GitHub Actions; se algo falhar, nada é publicado.
