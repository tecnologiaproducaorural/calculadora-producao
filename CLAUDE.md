# Calculadora Produção: regras para mexer neste repositório

Aplicativo da Produção Consultoria Rural (PWA: instala na tela inicial do celular e funciona sem internet),
publicado pelo GitHub Pages em https://tecnologiaproducaorural.github.io/calculadora-producao/ .
Quem usa: técnicos e clientes da Produção, no celular, muitas vezes no curral e sem internet.

## Como publicar
- Todo commit na branch `main` roda `.github/workflows/publicar.yml`: instala as bibliotecas (versões fixas no
  `package.json`), roda os testes das contas, monta o site (`ferramentas/montar.js`) e publica.
  Se um teste ou a montagem falhar, **nada é publicado** e a versão anterior continua no ar.
- A versão sai sozinha (`version` do package.json + commit, ex.: `1.0.0-a1b2c3d`) e aparece no rodapé do app.
  Os celulares se atualizam na próxima vez que abrirem o app com internet. Mudança grande: subir `version`.

## Antes de mandar qualquer mudança
1. `npm install && npm test` (contas e receptor do Drive)
2. `node ferramentas/montar.js site` (monta e confere referências, ícones, sintaxe e marcadores)
3. `python3 testes/telas_test.py site testes/saida` (telas, PDF, dados salvos, sem internet e atualização; precisa
   de Playwright e Chrome). Olhar as imagens em `testes/saida` e o PDF gerado.
Se algo falhar, corrigir antes de publicar. Conta nova: teste novo em `testes/contas.test.js`, com o valor calculado à mão.

## Estrutura
- `index.html`: telas e estilos. `app.js`: base (dados salvos, abas, arroba do dia, instalação, atualização, avisos).
- `calc.js`: telas de compra e venda. `leilao.js`: leilão. `pesagem.js`: pesagem. `pdf.js`: PDFs da pesagem e do
  leilão (jsPDF, feitos no celular). Ordem das abas: Compra, Venda, Leilão, Pesagem (`ABAS` em `app.js`).
- `contas.js`: todas as contas, sem tela (testadas em `testes/contas.test.js`). `sw.js`: sem internet + atualização.
- `envio.js` + `config.js`: cada pesagem finalizada vai sozinha para o Google Drive da Produção (fila no celular quando
  está sem internet). O receptor é `ferramentas/receptor-pesagens.gs`, publicado como App da Web (Apps Script) na conta
  Google da Produção: pasta "Aplicativo - Pesagens" > pasta da fazenda > PDF, e planilha "Registro de pesagens"
  (abas Pesagens e Animais). O endereço do receptor fica em `config.js` (`envioUrl`); vazio = envio desligado.
  O receptor é testado com um Drive de mentira em `testes/receptor.test.js`. Mudou o receptor? O Gustavo precisa
  colar o código novo no Apps Script e fazer "Implantar > Gerenciar implantações > editar > Nova versão".
  Colunas novas da planilha entram sempre no fim; numa planilha antiga, os títulos são completados sozinhos
  (`cabecalho_`). Receptor antigo ignora campos novos do app (raça, separado por): nada quebra até a nova versão.
  Pesagem não enviada aparece num aviso no alto da tela, com o botão "Enviar agora". O app tenta de novo ao abrir, ao
  voltar a internet e a cada 5 minutos com ele aberto. Cada pedido de envio tem um número de versão (`v`), para uma
  resposta atrasada da versão velha não marcar como enviada uma pesagem finalizada de novo.
- Binários não ficam no repositório: a logo da Produção está em `img/logo-producao.png.b64` (base64); os ícones são
  gerados por `ferramentas/icones.py`; fontes (Inter, Space Grotesk) e biblioteca do PDF vêm do npm na montagem.

## Regras de negócio (não mudar sem a Produção pedir)
- Arroba (@) = 15 kg de carcaça. @ por cabeça = kg vivo × rendimento ÷ 15. Reposição usa 50% (peso ÷ 30).
- Ágio = preço por @ ÷ arroba do dia − 1. Compra acima da arroba do dia = perdendo; venda acima = ganhando.
- Campo do alto: a arroba do dia (R$/@ do boi gordo) ou, de R$ 1.000 para cima, o valor do animal (R$ por cabeça;
  `Contas.unidadeBase`). Com o valor do animal, a Compra e a Venda comparam por cabeça com ele (`e.ref` em contas.js); a
  pesagem só calcula valor com a arroba (`App.arroba()`). As referências por categoria (campos `lr-*`) ficam só no Leilão:
  na Compra e na Venda não fazia sentido digitar todas (pedido do Gustavo, 08/12/2026).
- Unidade automática (campos com `data-auto`: preço da Compra e da Venda e referências do Leilão; `Contas.unidadeProvavel`):
  abaixo de R$ 100 = por kg, de R$ 100 a R$ 999 = por @, de R$ 1.000 para cima = por cabeça. Enquanto digita, só sobe
  (kg → @ → cabeça); ao sair do campo (focusout), acerta de vez. Valor novo (o campo estava vazio ou foi trocado inteiro):
  a primeira tecla já escolhe, para cima ou para baixo ("14" vira por kg na hora). Tocar na unidade vale como escolha
  (`est.unManual`) até apagar o campo. O lance do leilão não é automático (parcela e @ têm valores parecidos).
- Faixas de peso (`Contas.FAIXAS`, só no Leilão): bezerro até 270 kg, garrote 270 a 330, boi acima de 330; bezerra até 240,
  novilha 240 a 330, vaca acima de 330 (@ = kg ÷ 30). Base: categorias da Scot Consultoria (bezerro de desmama 6 a 6,5 @ e de
  ano 8 @; garrote 10 @; boi magro 12,5 @; bezerra 6 e 7 @; novilha 9 @; vaca magra 11 @). O aviso só aparece com 1 @ de folga
  e sugere a categoria do mesmo sexo, com botão para trocar. Touro e matriz não têm faixa.
- A projeção da compra ("Vale a pena engordar?") e o lucro da venda ("Quanto custou esse gado?") ficam em quadros
  fechados embaixo do resultado, fora do meio da conta (pedido do Gustavo, 08/12/2026).
- Ágio pelo kg vivo (Geraldo e Gustavo, 09/12/2026): na Compra e na Venda, à vista ficam só o preço do kg vivo (`c-kg`,
  `v-kg`) e a arroba do dia (no alto); o app faz o resto: @ = preço do kg × 30 (sempre 50%, como na reposição) e ágio =
  @ ÷ arroba do dia (1,3125 = 31,25%). Os campos de antes (cabeças, rendimento, peso, preço por @/cabeça/kg, frete, prazo)
  ficam no quadro fechado "Por cabeça e no lote" (`d-c-calc`, `d-v-calc`); lá, o preço por kg sem o peso também dá o ágio
  (`Contas.agioPreco`), com o rendimento do quadro. "Compartilhar" manda o ágio e, com o quadro aberto, a conta dele.
- Prazo: valor × 1 / (1 + juros ao mês) ^ (dias ÷ 30), para comparar com a arroba à vista.
- Projeção da compra e lucro da venda: ver comentários em `contas.js`. Preço máximo/mínimo = o que zera o lucro.
- Pesagem: mesmas contas da planilha "Pesagem_Embarque" (aba Resumo): @ = kg × rendimento ÷ 15; valor = @ × arroba.
  O PDF termina com uma linha só, "Pesado e revisado por <técnico>." (nome preenchido nos dados da pesagem). Sem linhas
  de assinatura e sem assinatura do motorista (pedido do Gustavo, 08/12/2026).
- Pesagem a pasto separa por lote; no confinamento, por baia (`pz.separar`: 'lote' ou 'baia', escolhido nos dados da
  pesagem; `Contas.nomeGrupo` dá os textos). É o mesmo campo (`animal.lote`): só mudam os nomes na tela, no PDF ("POR
  BAIA") e no envio. Raça (`animal.raca`): texto livre com sugestões, continua preenchida como o lote; "nelore" e
  "Nelore" contam juntas (`Contas.chaveRaca`). O PDF mostra a coluna Raça só quando alguma foi escrita, e a tabela
  "POR RAÇA" quando há mais de uma (pedido do Gustavo, 08/12/2026). Pesagens antigas abrem por lote e sem raça.
- Botões de raça (`#pz-botoes-raca`): Nelore, Angus, Cruzado e as já usadas na pesagem (ordem fixa, até 8). Um toque troca
  a raça do próximo animal; o `mousedown` com preventDefault mantém o cursor (e o teclado) no peso. Pedido do Gustavo,
  09/12/2026, depois de pesar 300 cabeças de cruzado e angus digitando a raça. O resumo da tela também mostra "Por raça".
- Resultado do abate (`Contas.resultadoAbate`, pedido do Gustavo, 09/12/2026): lançado na pesagem finalizada, em "Pesagens
  finalizadas" > "Lançar resultado do abate". Campos (ficam em `p.abate`, como digitados): peso de carcaça TOTAL do lote
  (kg ou @, reconhecido pelo valor com `Contas.unidadeCarcaca`), valor da @ vendida, bonificação em R$ (total do lote) e
  cabeças abatidas (vazio = as pesadas). Rendimento = carcaça ÷ peso vivo pesado na fazenda (média × abatidas, quando são
  menos). Valor = @ de carcaça × valor da @ + bonificação. "Atualizar PDF e enviar" refaz o PDF (quadro "RESULTADO DO
  ABATE") e reenvia a mesma pesagem ao Drive, sem mexer na hora de fim; fechar sem enviar deixa o aviso "falta atualizar o PDF".
- Pesagem grande (até 1.000 animais): a lista mostra os últimos 30, com busca (nº, brinco, raça, lote ou observação) e
  "Mostrar todos". Histórico: no máximo 60 pesagens e 1,5 milhão de caracteres; para abrir espaço sai a mais antiga
  JÁ ENVIADA. Pesagem não enviada nunca sai sozinha do histórico.
- Leilão (`Contas.leilao`): o lance (por cabeça, parcela, kg ou @) vira valor por cabeça. Parcelado com juros: média
  de 1 / (1 + juros) ^ (dia da parcela ÷ 30). A comissão é sobre o valor do lance: soma no custo de quem compra e sai
  do líquido de quem vende. Referência por categoria (bezerro, bezerra, garrote, novilha, boi, vaca, touro, matriz),
  em R$ por @, cabeça ou kg. Categoria sem referência é comparada com a arroba do dia. Limite = lance que empata com
  a referência (compra: ref ÷ (fator + comissão); venda: ref ÷ (fator − comissão)). Rendimento padrão do leilão: 50%.
- Só a logo da Produção, nunca logo de cliente. Cores: verde #5A7224, verde claro #83B929, fundo #F6F3EC, laranja #C9731C.

## Cuidados
- O repositório é PÚBLICO: nunca colocar dados de clientes, pesagens, planilhas, senhas ou chaves.
- Os dados de quem usa ficam no celular (localStorage), nas chaves `calcProducao.v1` (campos e escolhas),
  `calcProducao.pesagem.v1` (pesagem atual), `calcProducao.historico.v1` (pesagens finalizadas),
  `calcProducao.envios.v1` (fila de envio ao Drive) e `calcProducao.leilao.v1` (lotes arrematados ou vendidos).
  Não renomear; se mudar o formato, migrar os dados antigos (ninguém pode perder pesagem).
- Textos da tela em português simples, para quem não é da área de tecnologia. Tela de celular enxuta e objetiva: nada
  de texto de ajuda longo nem conta repetida à vista. Explicações vão em "Como a calculadora faz as contas".
