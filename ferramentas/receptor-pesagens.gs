/**
 * Receptor de pesagens da Calculadora Produção (Produção Consultoria Rural).
 *
 * Cada pesagem finalizada no aplicativo chega aqui e fica guardada no Google Drive desta conta:
 *   - pasta "Aplicativo - Pesagens" > uma pasta por fazenda > PDF da pesagem;
 *   - planilha "Registro de pesagens" (dentro de "Aplicativo - Pesagens"):
 *       aba "Pesagens": uma linha por pesagem, com o link do PDF (e o resultado do abate, quando lançado);
 *       aba "Animais": uma linha por animal pesado (com lote ou baia e raça).
 * Se a mesma pesagem chegar de novo (finalizada outra vez ou com o abate lançado), o PDF e as linhas dela são trocados.
 * Colunas novas entram sempre no fim; numa planilha antiga, o cabeçalho é completado sozinho no próximo envio.
 *
 * Como publicar (uma vez, na conta Google da Produção):
 *   script.google.com > Novo projeto > colar este código > Salvar >
 *   Implantar > Nova implantação > tipo "App da Web" > Executar como: Eu > Quem pode acessar: Qualquer pessoa >
 *   Implantar > autorizar > copiar o "URL do app da Web" (termina em /exec) e colocar em config.js do aplicativo.
 * Quem usa o aplicativo só consegue ENVIAR pesagens; ver as pesagens só quem tem acesso a esta pasta no Drive.
 */
var PASTA = 'Aplicativo - Pesagens';
var PLANILHA = 'Registro de pesagens';
var CHAVE = 'producao-pesagem-2026'; // a mesma do aplicativo (config.js). Não é senha: só evita envios por engano.

var COLS_PESAGENS = ['Recebida em', 'Data da pesagem', 'Fazenda', 'Técnico', 'Destino', 'Balança', 'Hora início', 'Hora fim',
  'Cabeças', 'Peso total (kg)', 'Média (kg)', 'Média (@)', 'Rendimento (%)', 'Arroba (R$/@)', 'Valor total (R$)', 'Lotes / baias',
  'PDF', 'Código da pesagem', 'Versão do app', 'Separado por', 'Raças',
  'Cabeças abatidas', 'Peso de carcaça (kg)', 'Rendimento de carcaça (%)', 'Arroba vendida (R$/@)', 'Bonificação (R$)', 'Valor do abate (R$)',
  'Descontos do abate (R$)']; // colunas novas sempre no fim (15/12/2026: descontos; o valor do abate já vem com eles tirados)
var COLS_ANIMAIS = ['Código da pesagem', 'Data da pesagem', 'Fazenda', 'Nº', 'Lote / baia', 'Brinco / ID', 'Peso (kg)', 'Peso (@)', 'Observação',
  'Raça', 'Anca']; // colunas novas sempre no fim (15/12/2026: anca, o número marcado a fogo, campo à parte do brinco)

function doGet() {
  return json_({ ok: true, servico: 'Receptor de pesagens da Calculadora Produção' });
}

function doPost(e) {
  var trava = LockService.getScriptLock();
  try {
    trava.waitLock(30000);
    var d = JSON.parse(e.postData.contents);
    if (d.chave !== CHAVE) return json_({ ok: false, erro: 'chave errada' });
    if (!d.id || !d.pdf || !d.nome) return json_({ ok: false, erro: 'faltam dados' });
    var raiz = pasta_(DriveApp.getRootFolder(), PASTA);
    var dirFazenda = pasta_(raiz, nomeLimpo_(d.fazenda) || 'Sem fazenda');
    var nome = nomeLimpo_(d.nome) || (d.id + '.pdf');
    var antigos = dirFazenda.getFilesByName(nome);
    while (antigos.hasNext()) antigos.next().setTrashed(true);
    var arq = dirFazenda.createFile(Utilities.newBlob(Utilities.base64Decode(d.pdf), 'application/pdf', nome));
    var ss = planilha_(raiz);
    registrarPesagem_(ss, d, arq.getUrl());
    registrarAnimais_(ss, d);
    return json_({ ok: true, link: arq.getUrl() });
  } catch (err) {
    return json_({ ok: false, erro: String((err && err.message) || err).slice(0, 200) });
  } finally {
    try { trava.releaseLock(); } catch (e2) { /* nada */ }
  }
}

function pasta_(mae, nome) {
  var it = mae.getFoldersByName(nome);
  return it.hasNext() ? it.next() : mae.createFolder(nome);
}

function planilha_(raiz) {
  var it = raiz.getFilesByName(PLANILHA);
  if (it.hasNext()) {
    var existente = SpreadsheetApp.open(it.next());
    cabecalho_(existente.getSheetByName('Pesagens'), COLS_PESAGENS);
    cabecalho_(existente.getSheetByName('Animais'), COLS_ANIMAIS);
    return existente;
  }
  var ss = SpreadsheetApp.create(PLANILHA);
  DriveApp.getFileById(ss.getId()).moveTo(raiz);
  var a = ss.getSheets()[0];
  a.setName('Pesagens');
  a.appendRow(COLS_PESAGENS);
  a.setFrozenRows(1);
  a.getRange(1, 1, 1, COLS_PESAGENS.length).setFontWeight('bold');
  var b = ss.insertSheet('Animais');
  b.appendRow(COLS_ANIMAIS);
  b.setFrozenRows(1);
  b.getRange(1, 1, 1, COLS_ANIMAIS.length).setFontWeight('bold');
  return ss;
}

/* Planilha criada por uma versão antiga: completa (ou corrige) a linha de títulos. */
function cabecalho_(aba, cols) {
  if (!aba) return;
  var faixa = aba.getRange(1, 1, 1, cols.length), atual = faixa.getValues()[0] || [];
  for (var i = 0; i < cols.length; i++) {
    if (String(atual[i] == null ? '' : atual[i]) !== cols[i]) { faixa.setValues([cols]); faixa.setFontWeight('bold'); return; }
  }
}

function registrarPesagem_(ss, d, link) {
  var aba = ss.getSheetByName('Pesagens');
  var r = d.resumo || {}, ab = d.abate || {};
  var linha = [new Date(), d.data, d.fazenda, d.tecnico, d.destino, d.balanca, d.horaIni, d.horaFim,
    r.cab, r.kgTot, r.mediaKg, r.mediaArr, d.rend, r.arroba, r.valorTot, r.lotes, link, d.id, d.versao,
    d.separar || 'Lote', r.racas,
    ab.cab, ab.carcacaKg, ab.rendimento, ab.arroba, ab.bonificacao, ab.valorTotal, ab.descontos].map(seguro_);
  var col = COLS_PESAGENS.indexOf('Código da pesagem') + 1;
  var n = aba.getLastRow();
  if (n > 1) {
    var ids = aba.getRange(2, col, n - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === String(d.id)) { aba.getRange(i + 2, 1, 1, linha.length).setValues([linha]); return; }
    }
  }
  aba.appendRow(linha);
}

function registrarAnimais_(ss, d) {
  var aba = ss.getSheetByName('Animais');
  var n = aba.getLastRow();
  if (n > 1) { // tira as linhas antigas desta pesagem, em blocos, de baixo para cima
    var ids = aba.getRange(2, 1, n - 1, 1).getValues();
    var i = ids.length - 1;
    while (i >= 0) {
      if (String(ids[i][0]) === String(d.id)) {
        var fim = i;
        while (i - 1 >= 0 && String(ids[i - 1][0]) === String(d.id)) i--;
        aba.deleteRows(i + 2, fim - i + 1);
      }
      i--;
    }
  }
  var rend = Number(d.rend);
  var linhas = (d.animais || []).map(function (a) {
    var arr = rend > 0 && rend < 100 ? Math.round(a.peso * rend / 100 / 15 * 100) / 100 : '';
    return [d.id, d.data, d.fazenda, a.n, a.lote, comoTexto_(a.brinco), a.peso, arr, a.obs, a.raca, comoTexto_(a.anca || '')].map(seguro_);
  });
  if (linhas.length) aba.getRange(aba.getLastRow() + 1, 1, linhas.length, COLS_ANIMAIS.length).setValues(linhas);
}

/* Texto que começa com = + - @ viraria fórmula na planilha: entra como texto. */
// Número de brinco que a planilha estragaria: o SISBOV começa com 076 (o zero sumiria) e tem 15 dígitos (viraria 7,6E+13).
// Com o apóstrofo na frente, o Google Planilhas guarda como texto, com todos os dígitos.
function comoTexto_(v) {
  var s = v === null || v === undefined ? '' : String(v);
  return /^\d+$/.test(s) && (s.charAt(0) === '0' || s.length >= 12) ? "'" + s : s;
}

function seguro_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v;
}

function nomeLimpo_(s) {
  return String(s || '').replace(/[\\\/:*?"<>|#%\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
