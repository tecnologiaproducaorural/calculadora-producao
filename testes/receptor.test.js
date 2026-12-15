/* Testa o receptor do Google (ferramentas/receptor-pesagens.gs) com um Drive e uma planilha de mentira.
   Rodar: node testes/receptor.test.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

let seq = 0;
const todosArquivos = {};
function iter(lista) { let i = 0; return { hasNext: () => i < lista.length, next: () => lista[i++] }; }
function novoArquivo(nome, dono, conteudo) {
  const f = { id: 'f' + (++seq), nome, dono, conteudo, lixeira: false,
    getId() { return this.id; }, getUrl() { return 'https://drive/' + this.id; },
    setTrashed(v) { this.lixeira = v; }, moveTo(p) { this.dono.arquivos = this.dono.arquivos.filter((x) => x !== this); this.dono = p; p.arquivos.push(this); } };
  todosArquivos[f.id] = f; dono.arquivos.push(f); return f;
}
function novaPasta(nome) {
  return { nome, pastas: [], arquivos: [],
    getFoldersByName(n) { return iter(this.pastas.filter((p) => p.nome === n)); },
    createFolder(n) { const p = novaPasta(n); this.pastas.push(p); return p; },
    getFilesByName(n) { return iter(this.arquivos.filter((a) => a.nome === n && !a.lixeira)); },
    createFile(blob) { return novoArquivo(blob.nome, this, blob.bytes); } };
}
const raiz = novaPasta('Meu Drive');
const planilhas = {};
function novaAba(nome) {
  const aba = { nome, linhas: [], congeladas: 0,
    setName(n) { this.nome = n; }, appendRow(l) { this.linhas.push(l.slice()); }, setFrozenRows(n) { this.congeladas = n; },
    getLastRow() { return this.linhas.length; },
    deleteRows(ini, qtd) { this.linhas.splice(ini - 1, qtd); },
    getRange(r, c, nr, nc) {
      const a = this;
      return {
        setFontWeight() { return this; },
        getValues() { const out = []; for (let i = 0; i < nr; i++) { const l = a.linhas[r - 1 + i] || []; out.push(l.slice(c - 1, c - 1 + nc)); } return out; },
        setValues(v) { for (let i = 0; i < nr; i++) { const l = a.linhas[r - 1 + i] || (a.linhas[r - 1 + i] = []); for (let j = 0; j < nc; j++) l[c - 1 + j] = v[i][j]; } }
      };
    } };
  return aba;
}
const G = {
  DriveApp: { getRootFolder: () => raiz, getFileById: (id) => todosArquivos[id] },
  Utilities: { newBlob: (bytes, mime, nome) => ({ bytes, mime, nome }), base64Decode: (s) => Buffer.from(s, 'base64') },
  SpreadsheetApp: {
    create(nome) { const arq = novoArquivo(nome, raiz, null); const ss = { abas: [novaAba('Página1')], getId: () => arq.id,
      getSheets() { return this.abas; }, getSheetByName(n) { return this.abas.find((a) => a.nome === n) || null; },
      insertSheet(n) { const a = novaAba(n); this.abas.push(a); return a; } }; planilhas[arq.id] = ss; return ss; },
    open(arq) { return planilhas[arq.getId()]; }
  },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ texto: s, setMimeType() { return this; } }) }
};
const ctx = vm.createContext(Object.assign({}, G));
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'ferramentas', 'receptor-pesagens.gs'), 'utf8'), ctx);
const post = (d) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(d) } }).texto);

let n = 0;
function ok(cond, nome) { n++; assert.ok(cond, nome); }
const pdf = Buffer.from('%PDF-1.3 teste').toString('base64');
const base = { chave: 'producao-pesagem-2026', id: 'pz1', versao: '1.0.0-x', nome: 'Pesagem_Embarque_Palmeiras_09-12-2026.pdf', pdf,
  fazenda: 'Palmeiras Agropastoril', data: '09/12/2026', tecnico: 'Rogers', destino: 'Frigorífico', balanca: 'B1', rend: 50,
  horaIni: '07:10', horaFim: '08:00', separar: 'Lote',
  resumo: { cab: 5, kgTot: 3154, mediaKg: 630.8, mediaArr: 21.03, arroba: 320, valorTot: 33642.67, lotes: 'Lote 1: 3 cab.', racas: 'Nelore: 3 cab. | Sem raça: 2 cab.' },
  animais: [450, 800, 710, 543, 651].map((p, i) => ({ n: i + 1, lote: i < 3 ? '1' : '2', raca: i < 3 ? 'Nelore' : '', brinco: '', peso: p, obs: '' })) };
const COLS_P = ctx.COLS_PESAGENS, COLS_A = ctx.COLS_ANIMAIS;

// 1. primeira pesagem
let r = post(base);
ok(r.ok && /^https:\/\/drive\//.test(r.link), 'responde ok com o link do PDF');
const pasta = raiz.pastas.find((p) => p.nome === 'Aplicativo - Pesagens');
ok(pasta, 'cria a pasta Aplicativo - Pesagens');
const faz = pasta.pastas.find((p) => p.nome === 'Palmeiras Agropastoril');
ok(faz && faz.arquivos.filter((a) => !a.lixeira).length === 1, 'cria a pasta da fazenda com o PDF');
ok(faz.arquivos[0].conteudo.toString().startsWith('%PDF'), 'PDF chega inteiro');
const arqPl = pasta.arquivos.find((a) => a.nome === 'Registro de pesagens');
ok(arqPl, 'planilha dentro da pasta');
const ss = planilhas[arqPl.id];
const abaP = ss.getSheetByName('Pesagens'), abaA = ss.getSheetByName('Animais');
ok(abaP && abaA, 'abas Pesagens e Animais');
ok(abaP.linhas.length === 2 && abaP.linhas[1][2] === 'Palmeiras Agropastoril' && abaP.linhas[1][8] === 5 && abaP.linhas[1][16] === r.link, 'linha da pesagem com fazenda, cabeças e link');
ok(abaA.linhas.length === 6 && abaA.linhas[2][6] === 800 && abaA.linhas[2][7] === 26.67, 'uma linha por animal, com peso em @');
ok(abaP.linhas[0].join('|') === COLS_P.join('|') && abaP.linhas[1].length === COLS_P.length, 'títulos e colunas da aba Pesagens');
ok(abaP.linhas[1][COLS_P.indexOf('Separado por')] === 'Lote' && abaP.linhas[1][COLS_P.indexOf('Raças')] === 'Nelore: 3 cab. | Sem raça: 2 cab.', 'separado por lote e resumo das raças');
ok(abaA.linhas[0][COLS_A.indexOf('Lote / baia')] === 'Lote / baia' && abaA.linhas[1][COLS_A.indexOf('Raça')] === 'Nelore' && abaA.linhas[5][COLS_A.indexOf('Raça')] === '', 'raça de cada animal');
ok(COLS_A[COLS_A.length - 1] === 'Anca' && abaA.linhas[1].length === COLS_A.length && abaA.linhas[1][COLS_A.indexOf('Anca')] === '', 'coluna Anca no fim da aba Animais (vazia sem anca)');

// 2. a mesma pesagem de novo (corrigida, 4 animais): troca o PDF e as linhas
r = post(Object.assign({}, base, { resumo: Object.assign({}, base.resumo, { cab: 4 }), animais: base.animais.slice(0, 4) }));
ok(r.ok, 'reenvio ok');
ok(faz.arquivos.filter((a) => !a.lixeira).length === 1 && faz.arquivos.filter((a) => a.lixeira).length === 1, 'PDF antigo vai para a lixeira');
ok(abaP.linhas.length === 2 && abaP.linhas[1][8] === 4, 'linha da pesagem atualizada, sem duplicar');
ok(abaA.linhas.length === 5, 'animais trocados, sem duplicar');

// 3. outra pesagem, e depois a primeira de novo (linhas no meio da planilha)
post(Object.assign({}, base, { id: 'pz2', nome: 'Outra.pdf', fazenda: 'Fazenda B', animais: base.animais.slice(0, 2) }));
post(Object.assign({}, base, { id: 'pz1', animais: base.animais.slice(0, 3) }));
ok(abaP.linhas.length === 3, 'duas pesagens na planilha');
ok(abaA.linhas.length === 6 && abaA.linhas.filter((l) => l[0] === 'pz1').length === 3 && abaA.linhas.filter((l) => l[0] === 'pz2').length === 2, 'animais certos de cada pesagem');
ok(pasta.pastas.length === 2, 'uma pasta por fazenda');

// 4. chave errada, dados faltando e texto que viraria fórmula
ok(post(Object.assign({}, base, { chave: 'x' })).erro === 'chave errada', 'recusa chave errada');
ok(post(Object.assign({}, base, { pdf: '' })).erro === 'faltam dados', 'recusa envio sem PDF');
post(Object.assign({}, base, { id: 'pz3', nome: 'F.pdf', fazenda: '=HYPERLINK("x")', tecnico: '+55' }));
const l3 = abaP.linhas.find((l) => l[17] === 'pz3');
ok(l3[2] === '\'=HYPERLINK("x")' && l3[3] === "'+55", 'texto com = ou + entra como texto, não como fórmula');
ok(pasta.pastas.some((p) => p.nome === '=HYPERLINK( x )'), 'nome de pasta sem caracteres proibidos');

// 5. confinamento (por baia) e aplicativo antigo (sem raça nem separação)
post(Object.assign({}, base, { id: 'pz4', nome: 'Conf.pdf', separar: 'Baia', resumo: Object.assign({}, base.resumo, { lotes: 'Baia 7: 5 cab.' }) }));
const l4 = abaP.linhas.find((l) => l[COLS_P.indexOf('Código da pesagem')] === 'pz4');
ok(l4[COLS_P.indexOf('Separado por')] === 'Baia' && l4[COLS_P.indexOf('Lotes / baias')] === 'Baia 7: 5 cab.', 'confinamento: separado por baia');
const velho = JSON.parse(JSON.stringify(base)); delete velho.separar; delete velho.resumo.racas; velho.animais.forEach((a) => delete a.raca);
post(Object.assign(velho, { id: 'pz5', nome: 'Velho.pdf' }));
const l5 = abaP.linhas.find((l) => l[COLS_P.indexOf('Código da pesagem')] === 'pz5');
ok(l5[COLS_P.indexOf('Separado por')] === 'Lote' && l5[COLS_P.indexOf('Raças')] === '' && abaA.linhas.filter((l) => l[0] === 'pz5').every((l) => l[COLS_A.indexOf('Raça')] === ''),
  'aplicativo antigo continua funcionando (por lote, sem raça)');

// 5b. resultado do abate lançado depois: a mesma linha da pesagem ganha as colunas do abate
post(Object.assign({}, base, { id: 'pz4', nome: 'Conf.pdf', separar: 'Baia',
  abate: { cab: 5, carcacaKg: 1703.2, rendimento: 54, arroba: 320, bonificacao: 500, descontos: 1234.56, valorTotal: 35599.52 } }));
const l4b = abaP.linhas.filter((l) => l[COLS_P.indexOf('Código da pesagem')] === 'pz4');
ok(l4b.length === 1 && l4b[0][COLS_P.indexOf('Rendimento de carcaça (%)')] === 54 && l4b[0][COLS_P.indexOf('Valor do abate (R$)')] === 35599.52 &&
  l4b[0][COLS_P.indexOf('Bonificação (R$)')] === 500 && l4b[0][COLS_P.indexOf('Cabeças abatidas')] === 5, 'abate na mesma linha da pesagem, sem duplicar');
ok(l4b[0][COLS_P.indexOf('Descontos do abate (R$)')] === 1234.56 && COLS_P[COLS_P.length - 1] === 'Descontos do abate (R$)',
  'descontos do abate numa coluna nova, no fim (nada muda de lugar nas planilhas antigas)');
ok(l5[COLS_P.indexOf('Peso de carcaça (kg)')] === '' && l5.length === COLS_P.length, 'pesagem sem abate: colunas do abate vazias');

// 5c. anca (número marcado a fogo) e SISBOV completo no brinco: cada um na sua coluna
post(Object.assign({}, base, { id: 'pz7', nome: 'Anca.pdf', animais: [{ n: 1, lote: '1', raca: 'Nelore', brinco: '076000012345678', anca: '345', peso: 410, obs: '' }] }));
const a7 = abaA.linhas.find((l) => l[0] === 'pz7');
ok(a7[COLS_A.indexOf('Brinco / ID')] === "'076000012345678" && a7[COLS_A.indexOf('Anca')] === '345',
  'brinco SISBOV e anca, cada um na sua coluna; o SISBOV vai como texto (sem perder o zero do 076 nem virar 7,6E+13)');

// 6. planilha criada pela versão antiga do receptor: os títulos são completados, os dados ficam como estão
const antigosP = COLS_P.slice(0, 19).map((c) => (c === 'Lotes / baias' ? 'Lotes' : c)), antigosA = COLS_A.slice(0, 9).map((c) => (c === 'Lote / baia' ? 'Lote' : c));
abaP.linhas[0] = antigosP.slice(); abaA.linhas[0] = antigosA.slice();
const nP = abaP.linhas.length, nA = abaA.linhas.length;
post(Object.assign({}, base, { id: 'pz6', nome: 'Novo.pdf', animais: base.animais.slice(0, 1) }));
ok(abaP.linhas[0].join('|') === COLS_P.join('|') && abaA.linhas[0].join('|') === COLS_A.join('|'), 'planilha antiga: títulos novos no lugar');
ok(abaP.linhas.length === nP + 1 && abaA.linhas.length === nA + 1 && abaP.linhas[1][2] === 'Palmeiras Agropastoril', 'planilha antiga: dados antigos intactos, linha nova no fim');

ok(JSON.parse(ctx.doGet().texto).ok, 'endereço responde quando aberto no navegador');

console.log('OK: ' + n + ' testes do receptor passaram');
