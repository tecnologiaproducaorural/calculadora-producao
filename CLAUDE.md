# Pesagem Produção (antes Calculadora Produção): regras para mexer neste repositório

Aplicativo da Produção Consultoria Rural (PWA: instala na tela inicial do celular e funciona sem internet),
publicado pelo GitHub Pages em https://tecnologiaproducaorural.github.io/calculadora-producao/ .
Quem usa: técnicos e clientes da Produção, no celular, muitas vezes no curral e sem internet.

**Desde 15/12/2026 o app é só de pesagem** (pedido do Gustavo: "Quero deixar o aplicativo só para pesagem"). Ágio,
Leilão e Pasto saíram da tela: o código das telas está no histórico do repositório (commit 02b7e67, versão 1.0.0) e as
contas deles continuam em `contas.js`, testadas, sem tela. Os dados deles nos celulares ficam guardados (não apagar).
Só voltam se a Produção pedir; as regras deles estão no fim deste arquivo.
Nome (15/12/2026): "Pesagem Produção" no ícone, no título e no PDF; "Pesagem de Gado" no alto da tela. O endereço, o
repositório (`calculadora-producao`), o cache do `sw.js`, as chaves dos dados (`calcProducao.*`) e o receptor do Drive
continuam com o nome antigo de propósito: trocar quebraria os apps instalados, os dados salvos ou o envio.

## Como publicar
- Todo commit na branch `main` roda `.github/workflows/publicar.yml`: instala as bibliotecas (versões fixas no
  `package.json`), roda os testes das contas, monta o site (`ferramentas/montar.js`) e publica.
  Se um teste ou a montagem falhar, **nada é publicado** e a versão anterior continua no ar.
- A versão sai sozinha (`version` do package.json + commit, ex.: `1.0.0-a1b2c3d`) e aparece no rodapé do app.
  Os celulares se atualizam na próxima vez que abrirem o app com internet. Mudança grande: subir `version`.
- Às vezes o último passo (deploy-pages) falha do lado do GitHub com "No artifacts named github-pages were found",
  mesmo com os testes e a montagem certos (commits ef607bb, e5746d6, 9c77b5b e 0ffd5d3). Nada muda no ar. Basta rodar
  de novo ("Re-run jobs", logado no GitHub) ou mandar outro commit. Para o `publicar.yml` tentar de novo sozinho (passo
  do deploy-pages com `continue-on-error`, espera de 30 s e um segundo deploy-pages se o primeiro falhar), alguém logado
  no GitHub precisa editar o workflow: a integração usada pelo Claude não pode mexer em `.github/workflows` (dá 403).
  Para conferir: o rodapé do app (ou `app.js`, `VERSAO`) mostra o commit.
- Mudança que tira ou junta muita coisa: mandar tudo num ramo, conferir e juntar na `main` de uma vez (pull request com
  squash), para o app no ar nunca ficar com metade dos arquivos.

## Antes de mandar qualquer mudança
1. `npm install && npm test` (contas e receptor do Drive)
2. `node ferramentas/montar.js site` (monta e confere referências, ícones, sintaxe e marcadores)
3. `python3 testes/telas_test.py site testes/saida` (telas, PDF, dados salvos, sem internet e atualização; precisa
   de Playwright e Chrome). Olhar as imagens em `testes/saida` e o PDF gerado.
4. `python3 testes/leitor_test.py site testes/saida` (leitor do brinco e da anca: câmera de mentira com um brinco SISBOV,
   foto da anca, bastão, sem internet e PDF; precisa de ffmpeg). As imagens são geradas na hora por
   `testes/imagens_leitor.py`: nunca usar foto de cliente nos testes.
Se algo falhar, corrigir antes de publicar. Conta nova: teste novo em `testes/contas.test.js`, com o valor calculado à mão.

## Estrutura
- `index.html`: a tela e os estilos. `app.js`: base (dados salvos, arroba do dia, instalação, atualização, avisos).
- `pesagem.js`: a pesagem (única tela; `ABAS = ['pesagem']` em `app.js`: quem tinha outra aba salva abre na pesagem).
  `pdf.js`: PDF da pesagem (jsPDF, feito no celular).
- `contas.js`: todas as contas, sem tela (testadas em `testes/contas.test.js`). `sw.js`: sem internet + atualização.
- `leitor.js`: ler o número sem digitar (câmera no Brinco / ID e na Anca; bastão de brinco eletrônico). A parte sem tela
  (imagem, código de barras, votação, bastão) é testada em `testes/leitor.test.js`; a tela, em `testes/leitor_test.py`.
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
  gerados por `ferramentas/icones.py`; fontes (Inter, Space Grotesk), biblioteca do PDF e o leitor (Tesseract.js 7.0.0,
  tesseract.js-core 7.0.0 e o modelo `eng` 4.0.0_best_int de @tesseract.js-data/eng 1.0.0, publicado como
  `ocr/eng.traineddata.bin` para nenhum servidor abrir o .gz no caminho) vêm do npm na montagem.
- O leitor vai para `ocr/` no site (uns 7 MB; o celular baixa só um dos dois núcleos, com ou sem SIMD: cerca de 5 MB pela
  internet). O `montar.js` confere o SHA-256 de cada arquivo do npm (`ferramentas/leitor-sha256.json`): versão nova do
  Tesseract = trocar as versões no package.json E os SHA-256 desse arquivo, testar e só então publicar. `ocr/` fica FORA da lista do `sw.js`: o `leitor.js`
  baixa uma vez (4 s depois de abrir o app, com internet, se o celular não estiver em economia de dados), confere o SHA-256
  e guarda no cache `pesagem-leitor-<chave>` (a chave muda só quando os arquivos mudam). Esse cache não começa com
  `calc-producao-`, então o `sw.js` não o apaga a cada versão; o `leitor.js` apaga os `pesagem-leitor-` antigos.
  O Tesseract roda num worker montado no celular (núcleo + worker + modelo, sem rede) e com o console mudo (ele escreve
  avisos como erro).

## Regras de negócio (não mudar sem a Produção pedir)
- Arroba (@) = 15 kg de carcaça. @ por cabeça = kg vivo × rendimento ÷ 15. Reposição usa 50% (peso ÷ 30).
- Campo do alto: a arroba do dia (R$/@ do boi gordo), opcional; com ela, a pesagem calcula o valor do gado
  (`App.arroba()`). De R$ 1.000 para cima não é arroba (`Contas.unidadeBase` diz 'cab'): o app avisa e não calcula o
  valor (até 14/12/2026 era o "valor do animal" do Leilão).
- Ganho de peso (`Contas.ganhoPeso`, `#d-pz-gmd`): compara com uma pesagem do histórico (`p.comparar` = id ou
  'nenhuma'; sem escolha, a última da mesma fazenda com data anterior, comparando o nome sem acento e sem maiúscula).
  GMD = (peso agora − peso antes) ÷ dias entre as datas: pela média do total e de cada lote/baia e, animal por animal,
  pelo brinco (repetido numa das duas fica de fora). Ao pesar, mostra o ganho do animal (`Contas.ganhoAnimal`). Ao
  finalizar, a comparação sugerida fica gravada; o PDF leva o quadro "GANHO DE PESO DESDE ...". O envio ao Drive não muda.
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
  (kg ou @, reconhecido pelo valor com `Contas.unidadeCarcaca`), valor da venda, bonificação em R$ (total do lote),
  descontos em R$ (total do lote: o que o frigorífico desconta no romaneio, como Funrural e taxas; `p.abate.desc`, pedido do
  Gustavo em 15/12/2026; com sinal de menos conta igual) e cabeças abatidas (vazio = as pesadas). Rendimento = carcaça ÷
  peso vivo pesado na fazenda (média × abatidas, quando são menos). Valor total = venda + bonificação − descontos (por
  cabeça e por kg vivo também já sem os descontos).
  Valor da venda (Gustavo, 15/12/2026: "uma nota estava dando diferente alguns centavos"): como está na nota, por @, por
  kg de carcaça (o valor unitário, com quantas casas a nota tiver) ou o total da nota (`p.abate.valorUn`: 'arr' | 'kg' |
  'total'; o valor fica em `p.abate.arroba`, nome mantido para não perder dados; sem valorUn = por @). Reconhecido pelo
  valor (`Contas.unidadeValorAbate`: abaixo de R$ 100 kg, até R$ 999 @, de R$ 1.000 para cima total), ou tocado à mão
  (`valorUnManual`). Venda = @ × valor, kg de carcaça × valor ou o próprio total; a @ e o kg de carcaça saem calculados
  ("Valor da @ (calculado)" no PDF). O envio ao Drive manda a @ com 2 casas (coluna "Arroba vendida"). Bonificação negativa, de antes do campo de descontos,
  continua valendo. "Atualizar PDF e enviar" refaz o PDF (quadro "RESULTADO DO ABATE") e reenvia a mesma pesagem ao
  Drive, sem mexer na hora de fim; fechar sem enviar deixa o aviso "falta atualizar o PDF".
  No Drive, a aba Pesagens ganhou a coluna "Descontos do abate (R$)" no fim; o "Valor do abate (R$)" já vem sem os
  descontos. A coluna só é preenchida depois que o Gustavo publicar o receptor novo no Apps Script (Implantar >
  Gerenciar implantações > editar > Nova versão); até lá o receptor antigo ignora os descontos, sem quebrar nada.
- Anca (pedido do Gustavo, 15/12/2026: "a da anca é uma e SISBOV outra"): campo à parte do Brinco / ID em cada animal
  (`animal.anca`, `rascunho.anca`; pesagens antigas ficam com a anca vazia). Aparece na lista, na busca, na correção do
  animal, no aviso de repetido ("a anca X já foi pesada"), no PDF (coluna Anca só quando alguma foi preenchida) e no envio
  (coluna "Anca" no fim da aba Animais do Drive: precisa publicar o receptor novo no Apps Script). Ganho de peso animal
  por animal: pelo brinco; sem o mesmo brinco nas duas pesagens, pela anca (repetida numa delas fica de fora).
  No Drive, brinco ou anca só com algarismos que comece com 0 ou tenha 12 ou mais dígitos vai como texto (`comoTexto_`):
  sem isso o Planilhas tira o zero do 076 e mostra o SISBOV como 7,6E+13.
- Leitura pela câmera (`leitor.js`, pedido do Gustavo, 15/12/2026). Botão de câmera dentro do Brinco / ID e da Anca.
  - Brinco: o Gustavo escolheu guardar o SISBOV completo (15 dígitos), não o manejo. Número SISBOV (IN MAPA 51/2018):
    076 + 12 dígitos; numeração antiga da base (BND): 105 + UF (código IBGE) + ... + dígito verificador. Manejo = 10º ao
    15º dígito (076) ou 9º ao 14º (105). O brinco SISBOV é amarelo, com código de barras 2 de 5 entrelaçado (ou QR, que o
    app não lê), o número e o manejo em preto. O app lê as barras e o texto (cada linha achada na imagem, desentortada,
    lida pelo Tesseract só com algarismos) e confere o número com o manejo (o algarismo grande). Confirma com: barras 2
    vezes, barras + texto iguais, texto que bate com o manejo 2 vezes ou o mesmo texto 3 vezes; antes disso mostra
    "Conferindo". Viu barras ou uma linha comprida mas não o número inteiro: pede para chegar perto (nunca põe só o
    manejo). Brinco comum (sem SISBOV): o número grande, confirmado com 3 leituras iguais.
    Número que não começa com 076 nem 105 (brinco de amostra impresso, outro padrão): a linha comprida (12 a 16
    algarismos) vale como número do brinco; confere quando contém o número grande (amostra 123456789012049 com o grande
    901204) e a tela avisa "Não começa com 076 nem 105: confira". Pedido do Gustavo em 15/12/2026, testando amostras
    no papel: antes só valia 076/105 e não lia nada. Cada linha é lida em cinza (Otsu); se sair fraca, de novo só com os
    pedaços da própria linha (`mascaraLinha`): brinco cinza na folha branca confundia o Otsu e o número grande saía em
    branco. Barras grossas do código de barras lado a lado não viram linha de texto (mediana largura ÷ altura < 0,3).
  - Anca (marca a fogo): o tom da marca é comparado com a vizinhança (luz desigual e pelo não atrapalham); duas linhas de
    três algarismos viram um número de seis (o manejo SISBOV marcado três a três); número com o algarismo do ano embaixo:
    fica o grande. Confirma com 3 leituras iguais, algarismo por algarismo pela maioria. A marca a fogo erra mais
    (cicatriz, pelo crescido): o técnico confere sempre.
  - O número lido aparece num campo que dá para corrigir; corrigido à mão, a leitura não troca mais. "Usar" põe no campo
    (`App.Pesagem.usarNumero`), salva no rascunho, avisa se já foi pesado e volta o cursor ao peso. Sem câmera (ou
    bloqueada), "Tirar foto". O botão voltar do Android fecha a câmera (history.pushState).
  - Nos testes com imagens de mentira: SISBOV completo certo em 35 de 40 fotos de um quadro só (manejo quase sempre);
    anca, 28 de 40. Com várias leituras seguidas e a conferência pelo manejo, a câmera confirma o certo. Fotos reais do
    curral ainda não foram testadas: pedir ao Gustavo exemplos de brinco e anca que falharem.
- Bastão de brinco eletrônico ligado como teclado (Bluetooth HID, ex.: Allflex AWR250 no perfil HID): a leitura chega como
  teclas muito rápidas (média de até 45 ms por tecla, 6 ou mais) e Enter (ou Tab; sem nada, vale depois de 150 ms de
  pausa com 8 ou mais). O app tira o que foi digitado no campo onde estava o cursor (normalmente o peso), põe o número no
  Brinco / ID e mostra o teclado do app para o peso (`#pz-teclado`; com ele aberto o peso fica com inputmode="none"):
  com o bastão ligado o iPhone esconde o teclado dele. Gente digitando é bem mais lenta e não é afetada. No SISBOV
  eletrônico, o número do chip é o próprio número SISBOV (076 + 12).
- "Nova pesagem" deixa tudo em branco para a próxima (fazenda, técnico, balança, destino, lote, raça; data de hoje,
  rendimento 50%, separada por lote) e abre os dados da pesagem. A finalizada continua salva, como está, em "Pesagens
  finalizadas" (pedido do Gustavo, 09/12/2026). Sem finalizar, pede um segundo toque antes de apagar a atual.
- Pesagem grande (até 1.000 animais): a lista mostra os últimos 30, com busca (nº, brinco, raça, lote ou observação) e
  "Mostrar todos". Histórico: no máximo 60 pesagens e 1,5 milhão de caracteres; para abrir espaço sai a mais antiga
  JÁ ENVIADA. Pesagem não enviada nunca sai sozinha do histórico.
- Só a logo da Produção, nunca logo de cliente. Cores: verde #5A7224, verde claro #83B929, fundo #F6F3EC, laranja #C9731C.

## Cuidados
- O repositório é PÚBLICO: nunca colocar dados de clientes, pesagens, planilhas, senhas ou chaves.
- Os dados de quem usa ficam no celular (localStorage), nas chaves `calcProducao.v1` (campos e escolhas),
  `calcProducao.pesagem.v1` (pesagem atual), `calcProducao.historico.v1` (pesagens finalizadas),
  `calcProducao.envios.v1` (fila de envio ao Drive) e `calcProducao.leilao.v1` (lotes arrematados do leilão, que
  saiu da tela em 15/12/2026: fica guardada, sem apagar). Fora do localStorage: o cache `pesagem-leitor-<chave>` (arquivos
  do leitor) e os caches `calc-producao-<versão>` do `sw.js`.
  Não renomear; se mudar o formato, migrar os dados antigos (ninguém pode perder pesagem).
- Textos da tela em português simples, para quem não é da área de tecnologia. Tela de celular enxuta e objetiva: nada
  de texto de ajuda longo nem conta repetida à vista. Explicações vão em "Como o app faz as contas".

## Telas que saíram em 15/12/2026 (Ágio, Leilão e Pasto): regras guardadas, caso voltem
Tudo abaixo descreve a versão 1.0.0 (commit 02b7e67). As contas seguem em `contas.js` e nos testes das contas.
- Ágio = preço por @ ÷ arroba do dia − 1 (positivo: acima da arroba do dia; negativo: deságio).
- Unidade automática (campos com `data-auto`: referências do Leilão; `Contas.unidadeProvavel`):
  abaixo de R$ 100 = por kg, de R$ 100 a R$ 999 = por @, de R$ 1.000 para cima = por cabeça. Enquanto digita, só sobe
  (kg → @ → cabeça); ao sair do campo (focusout), acerta de vez. Valor novo (o campo estava vazio ou foi trocado inteiro):
  a primeira tecla já escolhe, para cima ou para baixo ("14" vira por kg na hora). Tocar na unidade vale como escolha
  (`est.unManual`) até apagar o campo. O lance do leilão não é automático (parcela e @ têm valores parecidos).
- Faixas de peso (`Contas.FAIXAS`, só no Leilão): bezerro até 270 kg, garrote 270 a 330, boi acima de 330; bezerra até 240,
  novilha 240 a 330, vaca acima de 330 (@ = kg ÷ 30). Base: categorias da Scot Consultoria (bezerro de desmama 6 a 6,5 @ e de
  ano 8 @; garrote 10 @; boi magro 12,5 @; bezerra 6 e 7 @; novilha 9 @; vaca magra 11 @). O aviso só aparece com 1 @ de folga
  e sugere a categoria do mesmo sexo, com botão para trocar. Touro e matriz não têm faixa.
- Tela de Ágio (Geraldo e Gustavo, 09/12/2026; uma aba só no lugar de Compra e Venda, porque a conta é a mesma): só o
  preço do kg vivo (`ag-kg`) e a arroba do dia (no alto); o app faz o resto: valor da @ = preço do kg × 30 (sempre 50%:
  é a base de Scot, Cepea e leilões; com outro rendimento o ágio deixa de bater com as referências) e ágio = valor da @
  ÷ arroba do dia − 1 (R$ 14,00 × 30 = R$ 420,00; ÷ R$ 320,00 = 1,3125 = 31,25%; `Contas.agioPreco` com rendimento 50).
  "Compartilhar" manda o ágio, a conta, o semáforo e o valor por cabeça. `Contas.compra`, `venda` e `projecao` continuam
  em contas.js (testadas), sem tela. Ao abrir, o app apaga do `calcProducao.v1` os campos das telas que saíram (prefixos
  `c-`, `v-`, `p-`, quadros `d-c-`/`d-v-` e as condições do leilão).
- Semáforo do ágio (`Contas.semaforoAgio`, Gustavo, 09/12/2026): pela referência do mercado (`ag-ref`), nunca por faixas
  fixas. O ágio anda com o ciclo (o do bezerro de desmama chegou a 46,1% em SP em out/2026, na Scot); uma tabela fixa
  (ex.: bezerro verde abaixo de 28%, vermelho acima de 35%) deixaria quase toda compra de 2026 no vermelho. Com "Você
  está" (`ag-papel`): comprando, até a referência verde, até `BANDA_AGIO` (5) pontos acima amarelo, mais que isso
  vermelho; vendendo, ao contrário. pontos = ágio − referência, em 2 casas. A referência também vira preço: arroba ×
  (1 + ref) por @ e isso ÷ 30 por kg. Categoria (`ag-cat`: bezerro, garrote, boi magro, bezerra, novilha, vaca magra):
  cada uma guarda a sua referência em `est.agioRefs` (dentro do `calcProducao.v1`); a primeira escolha fica com a que já
  estava digitada. O botão ± troca o sinal (deságio): o teclado de números do iPhone não tem o menos, e `lerNumero`
  aceita o hífen e o sinal −. Peso médio (`ag-peso`, opcional): valor por cabeça = peso × preço do kg; ágio por cabeça =
  (valor da @ − arroba do dia) × peso ÷ 30.
- Melhorias do Gustavo, 14/12/2026 (pedido: "vamos fazer todas essas"):
  - Preço no Ágio por kg vivo, por @ ou por cabeça (`ag-kgUn`, unidade automática como nas referências do Leilão;
    `Contas.precoReposicao`): por @, kg = @ ÷ 30; por cabeça, kg = valor ÷ peso médio (sem o peso, pede o peso). O campo
    continua `ag-kg` (dados salvos de antes valem).
  - Data da referência: `est.agioRefsData` guarda, por categoria ('_' = sem categoria), quando a referência foi digitada
    (ao digitar e no ±; trocar de categoria não muda). Com mais de 30 dias (`REF_DIAS`), aviso em laranja para conferir.
    Referências de antes desta versão contam a partir do primeiro dia em que o app abriu com ela.
  - Relação de troca (`Contas.relacaoTroca`, com o peso médio): valor por cabeça ÷ arroba do dia = @ de boi gordo por
    cabeça (tabelas da Scot); um boi gordo de 20 @ (`BOI_TROCA`, como no Cepea/Farmnews) compra 20 ÷ isso.
  - "Até a venda" (só comprando; `#d-ag-venda`): tempo (meses), peso na venda (@ ou kg vivo, `ag-vpesoUn`: abaixo de 60
    é @, `Contas.unidadePeso`), custo por cabeça por mês, arroba na venda (vazio = a do dia) e rendimento na venda (vazio
    = 52%, `Contas.REND_VENDA`). Diluição do ágio (`Contas.diluicaoAgio`): ágio por cabeça ÷ arroba da venda = @ a mais;
    em kg vivo com o rendimento; por dia no tempo (R$ 1.050 ÷ R$ 350 = 3 @ = 86,5 kg = 237 g/dia em 12 meses). NÃO
    dividir pelo preço do kg pago (já tem o ágio): é a conta errada de um app que circulou (dava 175 g/dia). Quanto posso
    pagar: `Contas.compra` com `proj` (a projeção antiga, testada): venda − custo × meses = máximo por cabeça (lucro zero);
    ÷ peso médio = por kg; também lucro, @ produzidas, custo da @ produzida e GMD.
  - Aba Pasto (`pasto.js`): lotação (`Contas.lotacao`, UA = 450 kg; UA/ha; com a lotação desejada, quantas cabeças cabem
    e a área que o lote pede) e suplementação (`Contas.suplementacao`: consumo em % do peso vivo ou g por cabeça por dia,
    kg por dia e no período, 30 dias se em branco, sacos e custo). Cabeças e peso podem vir da pesagem aberta.
  - Valores padrão para a Produção confirmar: rendimento na venda 52%, boi de 20 @ na relação de troca, UA de 450 kg,
    aviso da referência com 30 dias.
- Leilão (`Contas.leilao`), sempre de quem compra. O quadro de condições saiu (pedido do Gustavo, 09/12/2026: quem vai
  comprar já sabe a condição): lance por cabeça, por kg (× peso) ou por @ (× arrobas, @ = peso ÷ 30) é à vista; por
  parcela, o app pergunta quantas são (`l-parcelas`, fica salvo) e o valor por cabeça = parcela × nº de parcelas, sem
  juros. Sem comissão. Referência por categoria (bezerro, bezerra, garrote, novilha, boi, vaca, touro, matriz), em R$
  por @, cabeça ou kg. Categoria sem referência é comparada com a arroba do dia (ou com o valor do animal). Limite =
  lance que empata com a referência. `Contas.leilao` ainda aceita comissão, juros e venda (testadas), mas a tela não
  usa. Listas guardadas antes (de venda ou com comissão) continuam como foram guardadas, até "Novo leilão".
