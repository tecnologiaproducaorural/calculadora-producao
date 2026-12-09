# Calculadora Produção

Aplicativo da **Produção Consultoria Rural** para o celular. Funciona sem internet.

**Endereço:** https://tecnologiaproducaorural.github.io/calculadora-producao/

- **Compra:** basta o preço do kg vivo e a arroba do dia: o app mostra a @ (kg × 30) e o ágio. No quadro opcional "Por cabeça e no lote": compara o preço pedido (por cabeça, por @ ou por kg) com a arroba do dia ou com o valor do animal, por cabeça e no lote, com frete, comissão e prazo. "Vale a pena engordar?": projeção do lucro e preço máximo para empatar.
- **Venda:** o mesmo ágio pelo kg vivo da Compra. No quadro opcional, compara a oferta com a arroba do dia ou com o valor do animal, calcula o líquido (descontos, comissão, frete, prazo) e o lucro da venda, com o preço mínimo para não ter prejuízo.
- **Leilão:** referência do dia por categoria (bezerro, bezerra, garrote, novilha, boi, vaca, touro, matriz), com a faixa de peso de cada uma e aviso quando o peso não bate. Conforme o leiloeiro canta o lance (por cabeça, parcela, kg ou @), mostra se compensa ou passou da referência, com comissão e parcelas. Mostra o limite antes do lance e a lista de lotes arrematados, com total e PDF.
- **Pesagem:** lote (a pasto) ou baia (confinamento), raça, brinco, peso e observação; conta os animais e faz as médias por lote ou baia (e por raça no PDF, quando há mais de uma); valor com a arroba do dia; ao finalizar, gera o PDF (mesmas contas da planilha de embarque). Aguenta 1.000 animais, com busca para corrigir qualquer peso. Raça com um toque nos botões. Cada pesagem finalizada vai sozinha para o Google Drive da Produção (sem internet, espera o sinal voltar). Depois do abate, o resultado do frigorífico (peso de carcaça, valor da @ vendida e bonificação) dá o rendimento real e o valor da venda, e vai no PDF.

## Como instalar no celular
1. Abra o endereço acima no celular (Chrome no Android, Safari no iPhone).
2. Android: menu **⋮** → **Adicionar à tela inicial** (ou **Instalar app**). iPhone: **Compartilhar** → **Adicionar à Tela de Início**.
3. Pronto: o ícone da Produção fica na tela inicial. O aplicativo se atualiza sozinho quando é aberto com internet.

Os cálculos ficam no celular de quem usa. As pesagens finalizadas vão para o Google Drive da Produção. Nada é enviado para este repositório.

## Para quem for mexer
Leia o `CLAUDE.md`. Resumo: `npm install && npm test`, `node ferramentas/montar.js site` e `python3 testes/telas_test.py site testes/saida`. Todo commit na branch `main` é testado e publicado pelo GitHub Actions; se algo falhar, nada é publicado.
