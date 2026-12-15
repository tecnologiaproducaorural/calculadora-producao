#!/usr/bin/env node
/* Monta o site publicado a partir do repositório e confere tudo. Para com erro (e nada é publicado) se algo faltar.
   Uso: node ferramentas/montar.js [pasta_de_saida]   (padrão: site)
   Passos:
   1. copia os arquivos do aplicativo;
   2. copia as bibliotecas do PDF e as fontes de node_modules (versões fixas no package.json) e as licenças;
      2b. copia o leitor do brinco e da anca (Tesseract) para ocr/, conferindo o SHA-256 de cada arquivo;
   3. decodifica a logo (img/logo-producao.png.b64) e gera os ícones (ferramentas/icones.py);
   4. troca __VERSAO__ e __COMPILADO__ (app.js), __LEITOR_ARQUIVOS__ (leitor.js) e __VERSAO__ e __ARQUIVOS__ (sw.js);
   5. confere: referências do index.html, ícones do manifesto, sintaxe dos .js, marcadores trocados. */
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');

const RAIZ = path.resolve(__dirname, '..');
const SAIDA = path.resolve(process.argv[2] || path.join(RAIZ, 'site'));
const pkg = JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8'));
const erros = [];
const erro = (m) => erros.push(m);

function garantirPasta(f) { fs.mkdirSync(path.dirname(f), { recursive: true }); }
function copiar(de, para) { const d = path.join(SAIDA, para); garantirPasta(d); fs.copyFileSync(de, d); }
function listar(pasta) {
  const out = [];
  (function andar(p) {
    for (const n of fs.readdirSync(p, { withFileTypes: true })) {
      const c = path.join(p, n.name);
      if (n.isDirectory()) andar(c); else out.push(path.relative(SAIDA, c).split(path.sep).join('/'));
    }
  })(pasta);
  return out.sort();
}
function tamanhoPng(arq) {
  const b = fs.readFileSync(arq);
  if (b.length < 24 || b.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null;
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

if (SAIDA === RAIZ) { console.error('ERRO: a pasta de saída não pode ser a raiz do repositório.'); process.exit(1); }
fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(SAIDA, { recursive: true });

// 1. aplicativo: todos os .html, .js e .webmanifest da raiz
const APP = fs.readdirSync(RAIZ).filter((f) => /\.(html|js|webmanifest)$/.test(f)).sort();
for (const f of ['index.html', 'app.js', 'contas.js', 'manifest.webmanifest', 'sw.js']) if (APP.indexOf(f) < 0) erro('falta o arquivo ' + f);
for (const f of APP) copiar(path.join(RAIZ, f), f);

// 2. bibliotecas e fontes (de node_modules, na versão exata do package.json)
const NM = path.join(RAIZ, 'node_modules');
for (const [nome, versao] of Object.entries(pkg.dependencies || {})) {
  const pj = path.join(NM, nome, 'package.json');
  if (!fs.existsSync(pj)) { erro(nome + ' não instalado (rode npm install)'); continue; }
  const v = JSON.parse(fs.readFileSync(pj, 'utf8')).version;
  if (v !== versao) erro(nome + ' instalado na versão ' + v + ', mas o package.json pede ' + versao);
}
const EXTERNOS = {
  'lib/jspdf.umd.min.js': 'jspdf/dist/jspdf.umd.min.js',
  'lib/jspdf.plugin.autotable.min.js': 'jspdf-autotable/dist/jspdf.plugin.autotable.min.js',
  'lib/LICENCA-jspdf.txt': 'jspdf/LICENSE',
  'lib/LICENCA-jspdf-autotable.txt': 'jspdf-autotable/LICENSE.txt',
  'fonts/inter-latin-400-normal.woff2': '@fontsource/inter/files/inter-latin-400-normal.woff2',
  'fonts/inter-latin-600-normal.woff2': '@fontsource/inter/files/inter-latin-600-normal.woff2',
  'fonts/inter-latin-700-normal.woff2': '@fontsource/inter/files/inter-latin-700-normal.woff2',
  'fonts/space-grotesk-latin-700-normal.woff2': '@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff2',
  'fonts/LICENCA-inter.txt': '@fontsource/inter/LICENSE',
  'fonts/LICENCA-space-grotesk.txt': '@fontsource/space-grotesk/LICENSE'
};
for (const [para, de] of Object.entries(EXTERNOS)) {
  const origem = path.join(NM, de);
  if (!fs.existsSync(origem)) { erro('não achei ' + de); continue; }
  copiar(origem, para);
  if (para.endsWith('.js')) { // tira a linha do mapa de código (arquivo .map não é publicado)
    const d = path.join(SAIDA, para);
    fs.writeFileSync(d, fs.readFileSync(d, 'utf8').replace(/\n?\/\/# sourceMappingURL=\S+\s*$/, '\n'));
  }
}

// 2b. leitor do brinco e da anca (Tesseract, leitor.js). Fica em ocr/ e NÃO entra na lista do sw.js: são uns 7 MB, que o
//     leitor.js baixa uma vez e guarda num cache próprio (não é apagado a cada versão do app). Cada arquivo do npm é conferido
//     pelo SHA-256: se vier outro (versão nova, pacote mexido), a montagem para e nada é publicado.
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const SHA_LEITOR = JSON.parse(fs.readFileSync(path.join(__dirname, 'leitor-sha256.json'), 'utf8'));
// nome publicado em ocr/ → arquivo no node_modules (o SHA-256 esperado de cada um fica em ferramentas/leitor-sha256.json)
const LEITOR = {
  'tesseract.min.js': 'tesseract.js/dist/tesseract.min.js',
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  // .bin, e não .gz: servidor que manda .gz com Content-Encoding faria o navegador abrir o arquivo e o SHA-256 não bateria
  'eng.traineddata.bin': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'
};
const ocr = { versao: (pkg.dependencies || {})['tesseract.js'] || '', arquivos: {} };
for (const [nome, de] of Object.entries(LEITOR)) {
  const esperado = SHA_LEITOR[de];
  const origem = path.join(NM, de);
  if (!fs.existsSync(origem)) { erro('não achei ' + de + ' (leitor do brinco)'); continue; }
  let b = fs.readFileSync(origem);
  if (sha256(b) !== esperado) { erro(de + ': arquivo diferente do conferido (SHA-256). Versão nova? Conferir e trocar o SHA-256 em ferramentas/leitor-sha256.json'); continue; }
  if (nome.endsWith('.js')) b = Buffer.from(b.toString('utf8').replace(/\n?\/\/# sourceMappingURL=\S+\s*$/, '\n'));
  const d = path.join(SAIDA, 'ocr', nome); garantirPasta(d); fs.writeFileSync(d, b);
  ocr.arquivos[nome] = { sha256: sha256(b), bytes: b.length };
}
ocr.chave = sha256(Object.keys(ocr.arquivos).sort().map((k) => k + ':' + ocr.arquivos[k].sha256).join('|')).slice(0, 12);
for (const [para, de] of Object.entries({ 'ocr/LICENCA-tesseract.js.txt': 'tesseract.js/LICENSE.md', 'ocr/LICENCA-tesseract.js-core.txt': 'tesseract.js-core/LICENSE',
  'ocr/LICENCA-tesseract.min.js.txt': 'tesseract.js/dist/tesseract.min.js.LICENSE.txt', 'ocr/LICENCA-worker.min.js.txt': 'tesseract.js/dist/worker.min.js.LICENSE.txt' })) {
  if (fs.existsSync(path.join(NM, de))) copiar(path.join(NM, de), para); else erro('não achei ' + de);
}
fs.writeFileSync(path.join(SAIDA, 'ocr', 'LICENCA-eng.traineddata.txt'), 'eng.traineddata.bin (o eng.traineddata.gz do modelo 4.0.0_best_int) vem do pacote @tesseract.js-data/eng ' +
  ((pkg.dependencies || {})['@tesseract.js-data/eng'] || '') + ' (licença MIT), com os dados do projeto tessdata (Apache-2.0): https://github.com/naptha/tessdata\n');

// 3. logo e ícones
const logoB64 = path.join(RAIZ, 'img', 'logo-producao.png.b64');
if (!fs.existsSync(logoB64)) erro('falta img/logo-producao.png.b64');
else {
  const d = path.join(SAIDA, 'img', 'logo-producao.png'); garantirPasta(d);
  fs.writeFileSync(d, Buffer.from(fs.readFileSync(logoB64, 'utf8').replace(/\s+/g, ''), 'base64'));
  if (!tamanhoPng(d)) erro('a logo decodificada não é um PNG válido');
}
try {
  cp.execFileSync(process.env.PYTHON || 'python3', [path.join(RAIZ, 'ferramentas', 'icones.py'), path.join(SAIDA, 'img')], { stdio: 'inherit' });
} catch (e) { erro('não deu para gerar os ícones (precisa de Python com Pillow): ' + e.message); }

// 4. versão e lista de arquivos para funcionar sem internet
const sha = (process.env.GITHUB_SHA || '').slice(0, 7) || 'local';
const versao = pkg.version + '-' + sha;
const compilado = new Date().toISOString();
fs.writeFileSync(path.join(SAIDA, '.nojekyll'), '');
function trocar(arq, trocas) {
  const f = path.join(SAIDA, arq);
  if (!fs.existsSync(f)) return;
  let t = fs.readFileSync(f, 'utf8');
  for (const [de, para] of trocas) {
    if (t.indexOf(de) < 0) erro(arq + ': não achei o marcador ' + de);
    t = t.split(de).join(para);
  }
  fs.writeFileSync(f, t);
}
trocar('app.js', [['__VERSAO__', versao], ['__COMPILADO__', compilado]]);
trocar('leitor.js', [['__LEITOR_ARQUIVOS__', JSON.stringify(ocr)]]);
// o leitor (ocr/) fica fora: é baixado e guardado à parte pelo leitor.js
const arquivos = listar(SAIDA).filter((f) => f !== 'sw.js' && f !== '.nojekyll' && !/LICENCA/.test(f) && !f.startsWith('ocr/')).map((f) => './' + f);
trocar('sw.js', [['__VERSAO__', versao], ['__ARQUIVOS__', JSON.stringify(arquivos, null, 1)]]);

// 5. conferências
for (const f of listar(SAIDA)) {
  if (!/\.(js|html|webmanifest)$/.test(f)) continue;
  const t = fs.readFileSync(path.join(SAIDA, f), 'utf8');
  if (!f.startsWith('lib/') && !f.startsWith('ocr/') && /__(VERSAO|COMPILADO|ARQUIVOS|LEITOR_ARQUIVOS)__/.test(t)) erro(f + ': ficou marcador sem trocar');
}
const html = fs.readFileSync(path.join(SAIDA, 'index.html'), 'utf8');
const refs = new Set();
html.replace(/(?:src|href)="([^"]+)"/g, (_, u) => { if (!/^(https?:|data:|#|mailto:)/.test(u)) refs.add(u.split('?')[0]); });
const css = /url\(([^)]+)\)/g; let m;
while ((m = css.exec(html))) { const u = m[1].replace(/['"]/g, ''); if (!/^(data:|https?:)/.test(u)) refs.add(u); }
for (const u of refs) if (!fs.existsSync(path.join(SAIDA, u))) erro('index.html aponta para ' + u + ', que não existe');
for (const u of ['lib/jspdf.umd.min.js', 'lib/jspdf.plugin.autotable.min.js', 'img/logo-producao.png']) {
  if (!fs.existsSync(path.join(SAIDA, u))) erro('o PDF precisa de ' + u + ', que não existe');
}
let manifesto = null;
try { manifesto = JSON.parse(fs.readFileSync(path.join(SAIDA, 'manifest.webmanifest'), 'utf8')); } catch (e) { erro('manifest.webmanifest inválido: ' + e.message); }
if (manifesto) {
  for (const ic of manifesto.icons || []) {
    const f = path.join(SAIDA, ic.src), t = fs.existsSync(f) ? tamanhoPng(f) : null;
    if (!t) { erro('ícone do manifesto não existe ou não é PNG: ' + ic.src); continue; }
    if (ic.sizes !== t[0] + 'x' + t[1]) erro('ícone ' + ic.src + ' tem ' + t.join('x') + ', mas o manifesto diz ' + ic.sizes);
  }
}
const at = path.join(SAIDA, 'img', 'apple-touch-icon.png');
if (!fs.existsSync(at) || String(tamanhoPng(at)) !== '180,180') erro('apple-touch-icon.png precisa ter 180x180');
if (Object.keys(ocr.arquivos).length !== Object.keys(LEITOR).length) erro('o leitor do brinco ficou incompleto em ocr/');
if (/'__LEITOR_ARQUIVOS__'/.test(fs.readFileSync(path.join(SAIDA, 'leitor.js'), 'utf8'))) erro('leitor.js ficou sem a lista dos arquivos do leitor');
for (const f of APP.filter((x) => x.endsWith('.js')).concat(['lib/jspdf.umd.min.js', 'lib/jspdf.plugin.autotable.min.js'],
  Object.keys(ocr.arquivos).filter((x) => x.endsWith('.js')).map((x) => 'ocr/' + x))) {
  try { cp.execFileSync(process.execPath, ['--check', path.join(SAIDA, f)], { stdio: 'pipe' }); }
  catch (e) { erro('erro de sintaxe em ' + f + ': ' + String(e.stderr || e.message).split('\n').slice(0, 4).join(' ')); }
}

if (erros.length) {
  console.error('\nMONTAGEM PAROU. Nada deve ser publicado:\n  - ' + erros.join('\n  - '));
  process.exit(1);
}
const total = listar(SAIDA).reduce((s, f) => s + fs.statSync(path.join(SAIDA, f)).size, 0);
const kbOcr = Math.round(Object.values(ocr.arquivos).reduce((s, a) => s + a.bytes, 0) / 1024);
console.log('OK: site montado em ' + SAIDA + ' · versão ' + versao + ' · ' + arquivos.length + ' arquivos guardados para usar sem internet · ' + Math.round(total / 1024) + ' KB' +
  ' (leitor do brinco em ocr/: ' + kbOcr + ' KB, baixado à parte)');
