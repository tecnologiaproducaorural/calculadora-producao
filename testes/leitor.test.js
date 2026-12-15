/* Testes do leitor do brinco e da anca (parte sem tela). Rodar: node testes/leitor.test.js */
'use strict';
const assert = require('assert');
const L = require('../leitor.js');

let n = 0, falhas = 0;
function igual(atual, esperado, nome) {
  n++;
  try { assert.deepStrictEqual(atual, esperado); } catch (e) { falhas++; console.error('FALHOU', nome, '-> deu', JSON.stringify(atual), 'esperado', JSON.stringify(esperado)); }
}

// ---------- número SISBOV (IN MAPA 51/2018) ----------
igual([L.sisbovValido('076123456789012'), L.sisbovValido('105511234567891'), L.sisbovValido('105991234567891'), L.sisbovValido('07612345678901'), L.sisbovValido('176123456789012')],
  [true, true, false, false, false], '15 dígitos: 076 + 12, ou 105 + UF válida (51 = MT); 99 não é UF; 14 dígitos não vale');
igual([L.manejoSisbov('076123456789012'), L.manejoSisbov('105511234567891')], ['789012', '456789'],
  'manejo: do 10º ao 15º dígito (076) ou do 9º ao 14º (105, o último é o dígito verificador)');
igual([L.sisbovEm('0076123456789012'), L.sisbovEm('76123456789012'), L.sisbovEm('xx105511234567891yy')], ['076123456789012', null, '105511234567891'],
  'acha o SISBOV no meio de outros dígitos (o código de barras pode ter um zero na frente)');
igual([L.normalizarCodigo(' 982 000123456789\r'), L.normalizarCodigo('A2 '), L.normalizarCodigo('076 1234 5678 9012')], ['982000123456789', 'A2', '076123456789012'],
  'código do bastão ou da câmera: sem espaços entre os algarismos e sem os das pontas');

// ---------- código de barras 2 de 5 entrelaçado ----------
const PAD = { 0: 'nnwwn', 1: 'wnnnw', 2: 'nwnnw', 3: 'wwnnn', 4: 'nnwnw', 5: 'wnwnn', 6: 'nwwnn', 7: 'nnnww', 8: 'wnnwn', 9: 'nwnwn' };
function sequencia(dig) {
  let s = 'nnnn';
  for (let i = 0; i < dig.length; i += 2) for (let k = 0; k < 5; k++) s += PAD[dig[i]][k] + PAD[dig[i + 1]][k];
  return s + 'wnn';
}
function perfil(dig, estreita, larga) {
  const p = []; for (let i = 0; i < 30; i++) p.push(225);
  sequencia(dig).split('').forEach((c, i) => { for (let k = 0; k < (c === 'w' ? larga : estreita); k++) p.push(i % 2 === 0 ? 25 : 225); });
  for (let i = 0; i < 30; i++) p.push(225);
  return Float32Array.from(p);
}
const runs = L.faixas(perfil('0076123456789012', 3, 8));
igual(L.decodificarFaixas(runs), ['0076123456789012'], 'lê as barras (16 dígitos: zero + SISBOV)');
igual(L.decodificarFaixas(L.faixas(perfil('0076123456789012', 3, 8).reverse()).reverse()), ['0076123456789012'], 'brinco de ponta-cabeça: lido de trás para frente');
igual(L.decodificarFaixas(L.faixas(perfil('0076123456789012', 3, 4))), [], 'barras largas quase iguais às estreitas: não arrisca');
// barras finas com largura quebrada (como sai da câmera): o par 89 no fim começa como o fim do código e não pode cortar a leitura
function perfilSuave(dig, e, razao) {
  const p = new Float32Array(800).fill(210), barras = []; // pelo (78) dos dois lados, brinco amarelo (210) de 70 a 730
  let x = 110;
  sequencia(dig).split('').forEach((c, i) => { const w = (c === 'w' ? razao : 1) * e; if (i % 2 === 0) barras.push([x, x + w]); x += w; });
  for (let i = 0; i < 800; i++) {
    if (i < 70 || i >= 730) p[i] = 78;
    let cob = 0; for (const [a, b] of barras) cob += Math.max(0, Math.min(i + 1, b) - Math.max(i, a));
    if (cob > 0) p[i] = p[i] * (1 - cob) + 17 * cob;
  }
  return p;
}
igual([2.48, 2, 3].map((e) => L.decodificarFaixas(L.faixas(perfilSuave('0076000123456789', e, 3)))[0]), ['0076000123456789', '0076000123456789', '0076000123456789'],
  'barras de 2 a 3 pontos, largas 3 vezes as estreitas: lê o número inteiro');
// imagem com barras levemente inclinadas
function imagemBarras(dig, w, h, ang) {
  const g = new Uint8Array(w * h).fill(225), seq = sequencia(dig), t = Math.tan(ang);
  let x = 40; const xs = [];
  seq.split('').forEach((c, i) => { const larg = c === 'w' ? 7 : 3; if (i % 2 === 0) xs.push([x, x + larg]); x += larg; });
  for (let y = 0; y < h; y++) for (const [a, b] of xs) for (let xx = a; xx < b; xx++) {
    const xr = Math.round(xx + (y - h / 2) * -t); if (xr >= 0 && xr < w && y > h * 0.25 && y < h * 0.75) g[y * w + xr] = 25;
  }
  return { g, w, h };
}
const lb = L.lerBarras(imagemBarras('0105511234567891', 520, 120, 0), 0);
igual([lb.length > 0, L.sisbovEm(lb[0] && lb[0].digitos)], [true, '105511234567891'], 'acha o código de barras numa imagem');

// ---------- linhas de texto ----------
// imagem de mentira: barras finas e compridas (código), uma linha de 15 "algarismos" pequenos e uma de 6 grandes
function retangulo(b, w, x0, y0, x1, y1) { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) b[y * w + x] = 1; }
const W = 400, H = 300, bin = new Uint8Array(W * H);
for (let i = 0; i < 30; i++) retangulo(bin, W, 40 + i * 10, 20, 43 + (i % 3), 90);
for (let i = 0; i < 15; i++) retangulo(bin, W, 30 + i * 22, 110, 44 + i * 22, 132);
for (let i = 0; i < 6; i++) retangulo(bin, W, 40 + i * 55, 160, 85 + i * 55, 230);
const cs = L.componentes(bin, W, H), ls = L.linhasDeTexto(cs.lista, { nMin: 2 });
igual(ls.map((l) => [l.n, l.alt]), [[15, 22], [6, 70]], 'acha as duas linhas (15 pequenos e 6 grandes); as barras do código ficam de fora');
igual(L.escolherLinhas(ls.concat([{ n: 2, alt: 10, y0: 280 }, { n: 3, alt: 12, y0: 290 }]), 2).map((l) => l.n), [15, 6], 'até 2 linhas: a mais alta e a com mais algarismos');
// barras grossas do código de barras (cada uma passa no filtro de algarismo) não viram linha de texto
const bin2 = new Uint8Array(W * H);
for (let i = 0; i < 12; i++) retangulo(bin2, W, 30 + i * 18, 40, 39, 80);
for (let i = 0; i < 6; i++) retangulo(bin2, W, 40 + i * 55, 160, 85 + i * 55, 230);
igual(L.linhasDeTexto(L.componentes(bin2, W, H).lista, { nMin: 2 }).map((l) => l.n), [6], 'barras grossas lado a lado: não é linha de algarismos');
// só os pedaços da linha: as barras logo acima do número grande ficam de fora da imagem da linha
const cs2 = L.componentes(bin2, W, H), lg = L.linhasDeTexto(cs2.lista, { nMin: 2 })[0], mk = L.mascaraLinha(cs2, W, H, lg);
igual([mk.g[60 * W + 32], mk.g[200 * W + 60]], [255, 0], 'máscara da linha: barra fora, algarismo dentro');

// ---------- leitura do brinco: uma por quadro, depois votação ----------
const linha = (texto, alt, y) => ({ texto, conf: 90, alt, y, n: texto.length });
const r1 = L.leituraBrinco([linha('076123456789012', 22, 110), linha('789012', 70, 160)], [], true);
igual([r1.numero, r1.valido, r1.fonte, r1.confere, r1.manejo, r1.curto], ['076123456789012', true, 'texto', true, '789012', null], 'SISBOV lido no texto e conferido com o manejo');
const r2 = L.leituraBrinco([linha('076123456789612', 22, 110), linha('789012', 70, 160)], [], true);
igual([r2.numero, r2.confere], ['076123456789612', false], 'um algarismo errado: não confere com o manejo');
const r3 = L.leituraBrinco([linha('789012', 70, 160)], [{ digitos: '0076123456789012' }], true);
igual([r3.numero, r3.fonte, r3.confere], ['076123456789012', 'barras', true], 'pelas barras, com o manejo batendo');
const r4 = L.leituraBrinco([linha('789012', 70, 160)], [], true);
igual([r4.numero, r4.curto, r4.manejo], [null, null, '789012'], 'brinco SISBOV sem o número completo: não oferece só o manejo');
const r5 = L.leituraBrinco([linha('4721', 70, 120), linha('14', 20, 60)], [], false);
igual([r5.numero, r5.curto], [null, '4721'], 'brinco comum: o número grande');
// brinco de amostra (papel): número comprido que não começa com 076 nem 105, com o número grande dentro dele
const r6 = L.leituraBrinco([linha('123456789012049', 27, 194), linha('901204', 118, 263)], [{ digitos: '38' }], false);
igual([r6.numero, r6.valido, r6.confere, r6.grande], ['123456789012049', false, true, '901204'], 'número de amostra: vale como número do brinco, conferido pelo número grande');
const r7 = L.leituraBrinco([linha('12345678901234', 32, 284), linha('123456', 116, 411)], [], true);
igual([r7.numero, r7.valido, r7.confere], ['12345678901234', false, true], 'número de 14 algarismos também (outro padrão)');

let v = new L.Votacao('brinco'), res;
igual(v.somar(r2).estado, 'conferindo', 'uma leitura só: ainda conferindo');
res = v.somar(r1);
igual([res.texto, res.estado], ['076123456789012', 'conferindo'], 'duas leituras diferentes: vale mais a que confere com o manejo, mas ainda conferindo');
res = v.somar(r1);
igual([res.texto, res.estado, res.manejo], ['076123456789012', 'certo', '789012'], 'a terceira leitura corrige o algarismo e confirma (texto conferido 2 vezes)');
v = new L.Votacao('brinco');
v.somar(r3);
igual(v.resultado().estado, 'conferindo', 'barras uma vez: conferindo');
igual(v.somar(r3).estado, 'certo', 'barras duas vezes: confirmado');
v = new L.Votacao('brinco');
igual(v.somar(r4).estado, 'falta', 'SISBOV sem número completo: pede para chegar mais perto');
v = new L.Votacao('brinco');
v.somar(r5); v.somar(r5);
igual(v.resultado().estado, 'conferindo', 'brinco comum duas vezes: conferindo');
igual([v.somar(r5).texto, v.resultado().estado], ['4721', 'certo'], 'brinco comum três vezes: confirmado');
igual(L.votarDigitos([{ texto: '1234', peso: 1 }, { texto: '1284', peso: 1 }, { texto: '1234', peso: 1 }]), '1234', 'votação algarismo por algarismo');
v = new L.Votacao('brinco');
igual(v.somar(r6).estado, 'conferindo', 'amostra: uma leitura, conferindo');
res = v.somar(r6);
igual([res.texto, res.estado, res.sisbov, res.manejo], ['123456789012049', 'certo', false, '901204'], 'amostra: duas leituras que batem com o número grande confirmam (não é SISBOV oficial)');

// ---------- anca ----------
igual(L.leituraAnca([linha('156', 60, 20), linha('201', 58, 90)]).texto, '156201', 'duas linhas de três (manejo SISBOV marcado três a três) viram um número');
igual(L.leituraAnca([linha('3458', 80, 20), linha('5', 40, 110)]).texto, '3458', 'número grande e o algarismo do ano embaixo: fica o grande');
let va = new L.Votacao('anca');
['3458', '3453', '3458', '345', '3458'].forEach((t) => va.somar({ texto: t, conf: 80 }));
igual([va.resultado().texto, va.resultado().estado], ['3458', 'certo'], 'anca: o mais lido, confirmado com 3 leituras iguais');
va = new L.Votacao('anca');
va.somar({ texto: '3458', conf: 80 }); va.somar({ texto: '3453', conf: 60 });
igual(va.resultado().estado, 'conferindo', 'anca com leituras diferentes: conferindo');

// ---------- bastão como teclado ----------
let rj = new L.Rajada(), t = 1000;
igual(rj.tecla('0', t), true, 'primeira tecla começa uma sequência');
'76000012345678'.split('').forEach((c) => { t += 8; rj.tecla(c, t); });
igual(rj.fim(t + 8), '076000012345678', 'teclas a cada 8 ms e Enter: foi o bastão');
rj = new L.Rajada(); t = 1000;
'450'.split('').forEach((c) => { t += 150; rj.tecla(c, t); });
igual(rj.fim(t + 200), null, 'gente digitando o peso: não é o bastão');
rj = new L.Rajada(); t = 1000;
'12345'.split('').forEach((c) => { t += 5; rj.tecla(c, t); });
igual(rj.fim(t + 5), null, 'menos de 6 teclas: não é o bastão');
rj = new L.Rajada(); t = 1000;
'982000123456789'.split('').forEach((c) => { t += 10; rj.tecla(c, t); });
igual([rj.semEnter(t + 50), rj.semEnter(t + 200)], [null, '982000123456789'], 'bastão sem Enter: vale depois de uma pausa');
rj = new L.Rajada(); t = 1000;
'4'.split('').forEach((c) => { t += 10; rj.tecla(c, t); });
igual(rj.tecla('5', t + 500), true, 'pausa longa começa outra sequência');

// ---------- retângulo da tela no vídeo (vídeo cobrindo a tela) ----------
const cx = L.caixaNoVideo(1080, 1920, { left: 0, top: 0, width: 390, height: 844 }, { left: 45, top: 200, width: 300, height: 345 });
const s = 844 / 1920, ox = (390 - 1080 * s) / 2;
igual([Math.round(cx.x), Math.round(cx.y), Math.round(cx.w), Math.round(cx.h)], [Math.round((45 - ox) / s), Math.round(200 / s), Math.round(300 / s), Math.round(345 / s)],
  'mira da tela em pontos do vídeo');

if (falhas) { console.error(falhas + ' de ' + n + ' testes do leitor falharam'); process.exit(1); }
console.log('OK: ' + n + ' testes do leitor passaram');
