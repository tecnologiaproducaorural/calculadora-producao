# Calculadora Produção

Aplicativo da **Produção Consultoria Rural** para o celular. Funciona sem internet.

**Endereço:** https://tecnologiaproducaorural.github.io/calculadora-producao/

- **Ágio:** basta o preço (por kg vivo, por @ ou por cabeça; o app reconhece pelo valor) e a arroba do dia: o app mostra o valor da @ (kg × 30) e o ágio. Com o ágio de referência do mercado (salvo para cada categoria: bezerro, garrote, boi magro, bezerra, novilha, vaca magra), o semáforo mostra, comprando ou vendendo, se está bom (verde), até 5 pontos pior (amarelo) ou caro/barato demais (vermelho), e a referência em R$ por @ e por kg. Cada referência guarda o dia em que foi digitada e avisa depois de 30 dias. Com o peso médio (opcional), mostra o valor e o ágio por cabeça e a relação de troca (@ de boi gordo por cabeça; quantas cabeças um boi de 20 @ compra). Comprando, o quadro **Até a venda** mostra a diluição do ágio (quantas @ e quantos gramas por dia a mais pagam o ágio) e quanto dá para pagar com o tempo, o peso na venda e o custo por mês.
- **Leilão:** referência do dia por categoria (bezerro, bezerra, garrote, novilha, boi, vaca, touro, matriz), com a faixa de peso de cada uma e aviso quando o peso não bate. Conforme o leiloeiro canta o lance, mostra se compensa ou passou da referência: por cabeça, kg ou @ é à vista; por parcela, o app pergunta quantas são (valor por cabeça = parcela × nº de parcelas). Mostra o limite antes do lance e a lista de lotes arrematados, com total e PDF.
- **Pesagem:** lote (a pasto) ou baia (confinamento), raça, brinco, peso e observação; conta os animais e faz as médias por lote ou baia (e por raça no PDF, quando há mais de uma); valor com a arroba do dia; ao finalizar, gera o PDF (mesmas contas da planilha de embarque). Aguenta 1.000 animais, com busca para corrigir qualquer peso. Raça com um toque nos botões. Cada pesagem finalizada vai sozinha para o Google Drive da Produção (sem internet, espera o sinal voltar). Depois do abate, o resultado do frigorífico (peso de carcaça, valor da @ vendida e bonificação) dá o rendimento real e o valor da venda, e vai no PDF. "Nova pesagem" deixa tudo em branco para a próxima; as finalizadas continuam salvas. **Ganho de peso:** comparada com uma pesagem anterior (o app sugere a última da mesma fazenda), mostra o GMD do lote ou baia e de cada animal pelo brinco, inclusive na hora de pesar, e vai no PDF.
- **Pasto:** lotação (UA de 450 kg por hectare; quantas cabeças cabem na lotação desejada) e suplementação (consumo em % do peso vivo ou gramas por cabeça, kg por dia e no período, sacos e custo).

## Como instalar no celular
1. Abra o endereço acima no celular (Chrome no Android, Safari no iPhone).
2. Android: menu **⋮** → **Adicionar à tela inicial** (ou **Instalar app**). iPhone: **Compartilhar** → **Adicionar à Tela de Início**.
3. Pronto: o ícone da Produção fica na tela inicial. O aplicativo se atualiza sozinho quando é aberto com internet.

Os cálculos ficam no celular de quem usa. As pesagens finalizadas vão para o Google Drive da Produção. Nada é enviado para este repositório.

## Para quem for mexer
Leia o `CLAUDE.md`. Resumo: `npm install && npm test`, `node ferramentas/montar.js site` e `python3 testes/telas_test.py site testes/saida`. Todo commit na branch `main` é testado e publicado pelo GitHub Actions; se algo falhar, nada é publicado.
