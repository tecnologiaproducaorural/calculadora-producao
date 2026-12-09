/* Testes das contas. Rodar: node testes/contas.test.js  (sai com erro se alguma conta não bater) */
'use strict';
const assert = require('assert');
const C = require('../contas.js');

let n = 0, falhas = 0;
function perto(atual, esperado, tol, nome) {
  n++;
  const ok = Math.abs(atual - esperado) <= (tol == null ? 1e-6 : tol);
  if (!ok) { falhas++; console.error('FALHOU', nome, '-> deu', atual, 'esperado', esperado); }
}
function igual(atual, esperado, nome) {
  n++;
  try { assert.deepStrictEqual(atual, esperado); } catch (e) { falhas++; console.error('FALHOU', nome, '-> deu', JSON.stringify(atual), 'esperado', JSON.stringify(esperado)); }
}

// ---------- leitura de números ----------
igual(C.lerNumero('452,5'), 452.5, 'vírgula decimal');
igual(C.lerNumero('1.234,56'), 1234.56, 'milhar com ponto e decimal com vírgula');
igual(C.lerNumero('1.200'), 1200, 'milhar com ponto');
igual(C.lerNumero('320.50'), 320.5, 'ponto decimal');
igual(C.lerNumero('R$ 3.900,00'), 3900, 'com R$');
igual(C.lerNumero('50%'), 50, 'com %');
igual(C.lerNumero(',5'), 0.5, 'só decimal');
igual(Number.isNaN(C.lerNumero('')), true, 'vazio');
igual(Number.isNaN(C.lerNumero('abc')), true, 'texto');
igual(Number.isNaN(C.lerNumero('1,2,3')), true, 'duas vírgulas');
igual([C.lerNumero('-6,25'), C.lerNumero('−6,25'), C.lerNumero('- 12')], [-6.25, -6.25, -12], 'negativo (deságio), com hífen ou sinal de menos');

// ---------- compra: 10 garrotes de 360 kg, rendimento 50%, R$ 3.900/cab, arroba R$ 320 ----------
const baseCompra = { A: 320, qtd: 10, peso: 360, pesoUn: 'kg', rend: 50, preco: 3900, precoUn: 'cab' };
let c = C.compra(baseCompra);
igual(c.ok, true, 'compra ok');
perto(c.arr, 12, 1e-9, '@ por cabeça = 360 x 0,5 / 15');
perto(c.precoArr, 325, 1e-9, 'preço por @');
perto(c.mercCab, 3840, 1e-9, 'valor pela arroba do dia');
perto(c.dif, 60, 1e-9, 'pagando R$ 60 acima');
perto(c.agio, 1.5625, 1e-9, 'ágio 1,5625%');
igual(c.extras, false, 'sem extras');

// mesmo preço digitado por @ e por kg
perto(C.compra(Object.assign({}, baseCompra, { preco: 325, precoUn: 'arr' })).precoCab, 3900, 1e-9, 'preço por @ vira R$ 3.900/cab');
perto(C.compra(Object.assign({}, baseCompra, { preco: 3900 / 360, precoUn: 'kg' })).precoCab, 3900, 1e-9, 'preço por kg vira R$ 3.900/cab');
// peso digitado em @
perto(C.compra(Object.assign({}, baseCompra, { peso: 12, pesoUn: 'arr' })).kg, 360, 1e-9, '12 @ a 50% = 360 kg');

// frete R$ 1.000 no lote e comissão 2%
c = C.compra(Object.assign({}, baseCompra, { frete: 1000, com: 2 }));
perto(c.freteCab, 100, 1e-9, 'frete por cabeça');
perto(c.comCab, 78, 1e-9, 'comissão por cabeça');
perto(c.custoCab, 4078, 1e-9, 'custo final por cabeça');
perto(c.custoArr, 4078 / 12, 1e-9, 'custo final por @');
perto(c.agioFinal, (4078 / 3840 - 1) * 100, 1e-9, 'ágio com frete e comissão');

// prazo 30 dias a 1% ao mês
c = C.compra(Object.assign({}, baseCompra, { prazo: 30, juros: 1 }));
perto(c.vistaCab, 3900 / 1.01, 1e-9, 'à vista equivalente');
perto(c.dif, 3900 / 1.01 - 3840, 1e-9, 'diferença com prazo');
// prazo sem juros: não muda e avisa
c = C.compra(Object.assign({}, baseCompra, { prazo: 30 }));
perto(c.vistaCab, 3900, 1e-9, 'prazo sem juros não muda');
igual(c.avisos.some(a => a.indexOf('prazo sem juros') >= 0), true, 'aviso de prazo sem juros');

// faltando dados
igual(C.compra({ A: 320, peso: 360, pesoUn: 'kg', rend: 50, precoUn: 'cab' }).falta, ['o preço pedido'], 'falta o preço');
igual(C.compra({ peso: 360, pesoUn: 'kg', rend: 0, preco: 1, precoUn: 'cab' }).falta, ['a arroba do dia', 'o rendimento de carcaça'], 'falta arroba e rendimento');
// erro comum: peso em kg com "@" marcado
igual(C.compra(Object.assign({}, baseCompra, { peso: 360, pesoUn: 'arr' })).avisos.some(a => a.indexOf('não está em kg') >= 0), true, 'aviso de @ demais');
// erro comum: preço por cabeça digitado como se fosse por @
igual(C.compra(Object.assign({}, baseCompra, { preco: 3900, precoUn: 'arr' })).avisos.some(a => a.indexOf('muito grande') >= 0), true, 'aviso de unidade do preço');
// ágio só pelo preço, sem o peso (pedido do Gustavo, 09/12/2026): R$ 14/kg × 30 = R$ 420/@; ÷ R$ 320 = ágio de 31,25%
let g = C.agioPreco({ A: 320, preco: 14, precoUn: 'kg', rend: 50 });
igual([g.ok, g.fator, g.precoArr], [true, 30, 420], 'preço do kg × 30 = preço por @');
perto(g.agio, 31.25, 1e-9, 'ágio pelo preço do kg');
perto(C.agioPreco({ A: 320, preco: 12, precoUn: 'kg', rend: 52 }).precoArr, 12 * 15 / 0.52, 1e-9, 'com 52% de rendimento: × 15 ÷ 0,52');
perto(C.agioPreco({ A: 320, preco: 300, precoUn: 'arr' }).agio, -6.25, 1e-9, 'preço por @: deságio sem o peso');
g = C.agioPreco({ A: 320, preco: 14, precoUn: 'kg', rend: 50, prazo: 30, juros: 1 });
perto(g.vistaArr, 420 / 1.01, 1e-9, 'a prazo: preço por @ trazido para à vista');
perto(g.agio, (420 / 1.01 / 320 - 1) * 100, 1e-9, 'ágio a prazo');
igual([C.agioPreco({ A: 320, preco: 3900, precoUn: 'cab' }).ok, C.agioPreco({ ref: { valor: 3840, un: 'cab' }, preco: 14, precoUn: 'kg', rend: 50 }).ok,
  C.agioPreco({ A: 320, preco: 14, precoUn: 'kg' }).ok, C.agioPreco({ preco: 14, precoUn: 'kg', rend: 50 }).ok], [false, false, false, false],
  'sem ágio pelo preço: por cabeça, com o valor do animal, sem rendimento ou sem arroba do dia');
igual(C.agioPreco({ A: 320, preco: 140, precoUn: 'kg', rend: 50 }).avisos.some(a => a.indexOf('muito grande') >= 0 && a.indexOf('peso') < 0), true,
  'aviso de unidade, sem falar do peso');
// semáforo do ágio pela referência do mercado (Gustavo, 09/12/2026): comprando, até a referência verde, até 5 pontos acima
// amarelo, mais que isso vermelho; vendendo, ao contrário
igual([31.25, 40, 40.01, 45, 45.01].map(a => C.semaforoAgio(a, 40, true).cor), ['verde', 'verde', 'amarelo', 'amarelo', 'vermelho'],
  'comprando com referência de 40%: 45% ainda é amarelo');
igual([50, 40, 39.99, 35, 34.99].map(a => C.semaforoAgio(a, 40, false).cor), ['verde', 'verde', 'amarelo', 'amarelo', 'vermelho'],
  'vendendo com referência de 40%: 35% ainda é amarelo');
igual([-6.25, -10, -1.5].map(a => C.semaforoAgio(a, -6.25, true).cor), ['verde', 'verde', 'amarelo'], 'deságio: vaca com referência de −6,25%');
igual(C.semaforoAgio(31.25, 40, true), { cor: 'verde', pontos: -8.75, banda: 5 }, 'pontos = ágio − referência');
igual([C.semaforoAgio((464 / 320 - 1) * 100, 40, true).cor, C.semaforoAgio(40.004, 40, true).cor, C.semaforoAgio(45.004, 40, true).cor],
  ['amarelo', 'verde', 'amarelo'], 'compara como aparece na tela (45,00% e 40,00%)');
igual([C.semaforoAgio(31.25, NaN, true), C.semaforoAgio(NaN, 40, true), C.semaforoAgio(31.25, undefined, true)], [null, null, null],
  'sem referência ou sem ágio: sem semáforo');
// com o peso, a compra e a venda dão o mesmo preço por @ e o mesmo ágio
c = C.compra(Object.assign({}, baseCompra, { preco: 14, precoUn: 'kg' }));
perto(c.precoArr, 420, 1e-9, 'compra com peso: mesmo preço por @');
perto(c.agio, 31.25, 1e-9, 'compra com peso: mesmo ágio');
perto(C.venda({ A: 320, peso: 540, pesoUn: 'kg', rend: 50, preco: 12, precoUn: 'kg' }).agio, 12.5, 1e-9, 'venda por kg: ágio = kg × 30 ÷ arroba − 1');

// ---------- projeção: vende com 540 kg, rend 54%, arroba do dia, 12 meses, R$ 120/mês, descontos 1,5%, mortalidade 1% ----------
c = C.compra(Object.assign({}, baseCompra, {
  proj: { peso: 540, pesoUn: 'kg', rend: 54, arroba: NaN, tempo: 12, tempoUn: 'mes', custo: 120, desc: 1.5, mort: 1 }
}));
const p = c.proj;
igual(p.ok, true, 'projeção ok');
perto(p.arr, 19.44, 1e-9, '@ na venda');
perto(p.Av, 320, 1e-9, 'usa a arroba do dia');
perto(p.bruto, 6220.8, 1e-9, 'venda bruta');
perto(p.desc, 93.312, 1e-9, 'descontos');
perto(p.mort, 61.27488, 1e-9, 'mortalidade');
perto(p.receita, 6066.21312, 1e-9, 'receita esperada');
perto(p.manut, 1440, 1e-9, 'custo até a venda');
perto(p.custoTot, 5340, 1e-9, 'custo total');
perto(p.lucro, 726.21312, 1e-9, 'lucro por cabeça');
perto(p.lucroMes, 726.21312 / 12, 1e-9, 'lucro por mês');
perto(p.rentMes, 726.21312 / 5340 / 12 * 100, 1e-9, 'rentabilidade ao mês');
perto(p.arrProd, 7.44, 1e-9, '@ produzidas');
perto(p.custoArrProd, 1440 / 7.44, 1e-9, 'custo da @ produzida');
perto(p.gmd, 180 / 365.25, 1e-9, 'ganho de peso por dia');
perto(p.pmax, 4626.21312, 1e-9, 'preço máximo para empatar');
perto(p.agioMax, (4626.21312 / 3840 - 1) * 100, 1e-9, 'ágio máximo');
// conferência: comprando no preço máximo, o lucro fica zero
const cmax = C.compra(Object.assign({}, baseCompra, { preco: p.pmax, proj: c.proj && { peso: 540, pesoUn: 'kg', rend: 54, tempo: 12, tempoUn: 'mes', custo: 120, desc: 1.5, mort: 1 } }));
perto(cmax.proj.lucro, 0, 1e-6, 'lucro zero no preço máximo');
// preço máximo com frete, comissão e prazo
const cx = C.compra(Object.assign({}, baseCompra, { frete: 1000, com: 2, prazo: 60, juros: 1.2,
  proj: { peso: 540, pesoUn: 'kg', rend: 54, tempo: 365, tempoUn: 'dia', custo: 4, desc: 1.5, mort: 0 } }));
const cx2 = C.compra(Object.assign({}, baseCompra, { preco: cx.proj.pmax, frete: 1000, com: 2, prazo: 60, juros: 1.2,
  proj: { peso: 540, pesoUn: 'kg', rend: 54, tempo: 365, tempoUn: 'dia', custo: 4, desc: 1.5, mort: 0 } }));
perto(cx2.proj.lucro, 0, 1e-6, 'lucro zero no preço máximo (com frete, comissão e prazo)');
perto(cx.proj.manut, 1460, 1e-9, 'custo por dia x dias');
perto(cx.proj.meses, 365 / (365.25 / 12), 1e-9, 'dias em meses');
// projeção incompleta
igual(C.compra(Object.assign({}, baseCompra, { proj: { peso: 540, pesoUn: 'kg', rend: 54 } })).proj.falta, ['o tempo até a venda'], 'projeção sem tempo');

// ---------- venda: 20 bois de 540 kg, rend 54%, oferta R$ 315/@, arroba do dia R$ 320 ----------
const baseVenda = { A: 320, qtd: 20, peso: 540, pesoUn: 'kg', rend: 54, preco: 315, precoUn: 'arr' };
let v = C.venda(baseVenda);
perto(v.arr, 19.44, 1e-9, '@ por cabeça na venda');
perto(v.bruto, 6123.6, 1e-9, 'bruto por cabeça');
perto(v.merc, 6220.8, 1e-9, 'pela arroba do dia');
perto(v.dif, -97.2, 1e-9, 'perdendo R$ 97,20');
perto(v.agio, -1.5625, 1e-9, 'deságio 1,5625%');
v = C.venda(Object.assign({}, baseVenda, { desc: 1.5, pago: 3900, gastos: 1440 }));
perto(v.desc, 91.854, 1e-9, 'descontos na venda');
perto(v.liq, 6031.746, 1e-9, 'líquido por cabeça');
perto(v.liqArr, 6031.746 / 19.44, 1e-9, 'líquido por @');
perto(v.lucro.lucro, 691.746, 1e-9, 'lucro da venda');
perto(v.lucro.margem, 691.746 / 5340 * 100, 1e-9, 'margem sobre o custo');
perto(v.lucro.pminArr, 5340 / (19.44 * 0.985), 1e-9, 'preço mínimo por @');
// conferência: vendendo no preço mínimo, o lucro fica zero
const vmin = C.venda(Object.assign({}, baseVenda, { desc: 1.5, pago: 3900, gastos: 1440, preco: v.lucro.pminArr }));
perto(vmin.lucro.lucro, 0, 1e-6, 'lucro zero no preço mínimo');
const vmin2 = C.venda(Object.assign({}, baseVenda, { desc: 1.5, com: 1, frete: 3000, prazo: 30, juros: 1, pago: 3900, gastos: 1440 }));
const vmin3 = C.venda(Object.assign({}, baseVenda, { desc: 1.5, com: 1, frete: 3000, prazo: 30, juros: 1, pago: 3900, gastos: 1440, preco: vmin2.lucro.pminArr }));
perto(vmin3.lucro.lucro, 0, 1e-6, 'lucro zero no preço mínimo (com comissão, frete e prazo)');
// venda por kg vivo com peso em @
v = C.venda({ A: 320, peso: 20, pesoUn: 'arr', rend: 52, preco: 12, precoUn: 'kg' });
perto(v.kg, 20 * 15 / 0.52, 1e-9, '20 @ a 52% em kg vivo');
perto(v.bruto, 12 * 20 * 15 / 0.52, 1e-9, 'bruto por kg vivo');
// venda a prazo
v = C.venda(Object.assign({}, baseVenda, { prazo: 30, juros: 1 }));
perto(v.vista, 6123.6 / 1.01, 1e-9, 'venda a prazo trazida para à vista');

// ---------- pesagem: os 5 pesos da planilha Pesagem_Embarque_Palmeiras (rendimento 50%) ----------
const pesos = [450, 800, 710, 543, 651].map((peso, i) => ({ n: i + 1, lote: '', peso }));
let r = C.resumoPesagem(pesos, 50, NaN);
igual(r.cab, 5, 'cabeças pesadas (planilha: 5)');
perto(r.kgTot, 3154, 1e-9, 'peso total kg (planilha: 3154)');
perto(r.arrTot, 105.13333333333334, 1e-9, 'peso total @ (planilha: 105,13)');
perto(r.mediaKg, 630.8, 1e-9, 'média kg (planilha: 630,8)');
perto(r.mediaArr, 21.026666666666667, 1e-9, 'média @ (planilha: 21,03)');
igual([r.min, r.max], [450, 800], 'mais leve e mais pesado');
igual(Number.isNaN(r.valorTot), true, 'sem arroba, sem valor');
r = C.resumoPesagem(pesos, 50, 320);
perto(r.valorTot, 105.13333333333334 * 320, 1e-9, 'valor total');
perto(r.valorCab, 105.13333333333334 * 320 / 5, 1e-9, 'valor por cabeça');
perto(r.precoKg, 320 * 0.5 / 15, 1e-9, 'preço equivalente por kg vivo');
// lotes: ordem natural e "sem lote" no fim; "a" e "A" são o mesmo lote
r = C.resumoPesagem([
  { lote: '10', peso: 400 }, { lote: '2', peso: 410 }, { lote: '', peso: 420 }, { lote: 'a', peso: 430 },
  { lote: '1', peso: 440 }, { lote: 'A ', peso: 450 }, { lote: '2', peso: 460 }, { lote: '1', peso: 0 }
], 50, 300);
igual(r.lotes.map(l => l.chave), ['1', '2', '10', 'A', ''], 'ordem dos lotes');
igual(r.cab, 7, 'peso zero não conta');
const l2 = r.lotes[1];
igual([l2.cab, l2.kgTot, l2.mediaKg, l2.min, l2.max], [2, 870, 435, 410, 460], 'resumo do lote 2');
perto(l2.valor, 870 * 0.5 / 15 * 300, 1e-9, 'valor do lote 2');
perto(r.lotes.reduce((s, l) => s + l.cab, 0), r.cab, 0, 'soma dos lotes = total');

// ---------- leilão ----------
// bezerro de 200 kg (50% -> 6,6667 @), referência R$ 400/@ -> R$ 2.666,67 por cabeça
const baseLei = { papel: 'compra', qtd: 40, peso: 200, rend: 50, ref: { valor: 400, un: 'arr' }, lanceUn: 'parc', nParc: 30, pag: 'vista' };
let L = C.leilao(Object.assign({}, baseLei));
igual(L.ok && !L.temLance, true, 'leilão sem lance mostra só o limite');
perto(L.refCab, 2666.6666666666665, 1e-9, 'referência por cabeça');
perto(L.lim, 2666.6666666666665 / 30, 1e-9, 'limite por parcela (30x)');
L = C.leilao(Object.assign({}, baseLei, { lance: 95 }));
perto(L.cabNominal, 2850, 1e-9, '95 x 30 parcelas = R$ 2.850 por cabeça');
perto(L.pct, (2850 / 2666.6666666666665 - 1) * 100, 1e-9, 'passou 6,875% da referência');
igual(L.compensa, false, 'compra acima da referência não compensa');
perto(L.totalEfetivo, 2850 * 40, 1e-9, 'total do lote');
perto(L.efetivoKg, 14.25, 1e-9, 'por kg');
L = C.leilao(Object.assign({}, baseLei, { lance: 85 }));
igual(L.compensa, true, 'compra abaixo da referência compensa');
// comissão de 5%: o limite cai
L = C.leilao(Object.assign({}, baseLei, { lance: 95, com: 5 }));
perto(L.efetivoCab, 2850 * 1.05, 1e-9, 'custo com comissão');
perto(L.limCab, 2666.6666666666665 / 1.05, 1e-9, 'limite com comissão');
const Llim = C.leilao(Object.assign({}, baseLei, { lance: L.lim, com: 5 }));
perto(Llim.efetivoCab, Llim.refCab, 1e-6, 'no limite, custo = referência');
// parcelado com juros: 30 parcelas mensais, a 1ª em 30 dias, 1% ao mês
const fp = C.fatorParcelas(30, 30, 30, 1);
let somaEsperada = 0; for (let k = 0; k < 30; k++) somaEsperada += 1 / Math.pow(1.01, 1 + k);
perto(fp, somaEsperada / 30, 1e-12, 'fator das parcelas');
L = C.leilao(Object.assign({}, baseLei, { lance: 95, com: 5, pag: 'parc', dia1: 30, interv: 30, juros: 1 }));
perto(L.vistaCab, 2850 * fp, 1e-9, 'parcelas trazidas para à vista');
const Llim2 = C.leilao(Object.assign({}, baseLei, { lance: L.lim, com: 5, pag: 'parc', dia1: 30, interv: 30, juros: 1 }));
perto(Llim2.efetivoCab, Llim2.refCab, 1e-6, 'no limite (parcelado com juros), custo = referência');
// lance por kg e por @
L = C.leilao(Object.assign({}, baseLei, { lanceUn: 'kg', lance: 14 }));
perto(L.cabNominal, 2800, 1e-9, 'R$ 14/kg x 200 kg');
L = C.leilao(Object.assign({}, baseLei, { lanceUn: 'arr', lance: 420 }));
perto(L.cabNominal, 420 * 200 * 0.5 / 15, 1e-9, 'R$ 420/@');
perto(L.lim, 400, 1e-9, 'limite por @ = referência');
// venda: matriz, referência R$ 5.000 por cabeça, 30 parcelas de R$ 160, comissão 3%
L = C.leilao({ papel: 'venda', qtd: 10, ref: { valor: 5000, un: 'cab' }, lanceUn: 'parc', nParc: 30, pag: 'vista', lance: 160, com: 3 });
perto(L.efetivoCab, 4800 * 0.97, 1e-9, 'venda: líquido com comissão');
igual(L.compensa, false, 'venda abaixo da referência não compensa');
perto(L.limCab, 5000 / 0.97, 1e-9, 'venda: preço mínimo por cabeça');
perto(L.lim, 5000 / 0.97 / 30, 1e-9, 'venda: mínimo por parcela');
igual(C.leilao({ papel: 'venda', ref: { valor: 5000, un: 'cab' }, lanceUn: 'parc', nParc: 30, lance: 175, com: 3 }).compensa, true, 'venda acima do mínimo compensa');
// sem referência da categoria: usa a arroba do dia
L = C.leilao({ A: 320, peso: 450, rend: 50, lanceUn: 'kg', lance: 14 });
perto(L.refCab, 320 * 15, 1e-9, 'referência pela arroba do dia');
igual(L.refFonte, 'arroba do dia', 'mostra de onde veio a referência');
perto(L.pct, (6300 / 4800 - 1) * 100, 1e-9, '31,25% acima');
// faltando dados
igual(C.leilao({ ref: { valor: 400, un: 'arr' }, lanceUn: 'cab', rend: 50 }).falta, ['o peso médio'], 'referência por @ precisa do peso');
igual(C.leilao({ lanceUn: 'cab', lance: 3000 }).falta, ['a referência da categoria (ou a arroba do dia)'], 'sem referência nenhuma');
igual(C.leilao({ ref: { valor: 5000, un: 'cab' }, lanceUn: 'parc', lance: 100 }).falta, ['o número de parcelas'], 'parcela sem número de parcelas');
// referência por cabeça não precisa de peso
igual(C.leilao({ ref: { valor: 5000, un: 'cab' }, lanceUn: 'cab', lance: 4800 }).ok, true, 'touro/matriz por cabeça sem peso');

// ---------- compra e venda com referência por cabeça (o valor do animal digitado no alto; contas.js aceita @, cabeça ou kg) ----------
// bezerra de 197 kg (50% -> 6,5667 @), arroba do dia R$ 375, preço R$ 3.180 por cabeça, referência R$ 3.423 por cabeça
const arrBz = 197 * 0.5 / 15;
const baseRep = { A: 375, qtd: 30, peso: 197, pesoUn: 'kg', rend: 50, preco: 3180, precoUn: 'cab' };
c = C.compra(baseRep);
igual(c.usaRef, false, 'sem referência: compara com a arroba do dia');
perto(c.dif, 3180 - arrBz * 375, 1e-9, 'pela arroba do dia: R$ 717,50 acima');
c = C.compra(Object.assign({}, baseRep, { ref: { valor: 3423, un: 'cab' } }));
igual(c.usaRef, true, 'usa a referência da categoria');
perto(c.refCab, 3423, 1e-9, 'referência por cabeça');
perto(c.difRef, -243, 1e-9, 'R$ 243 abaixo da referência (ganhando)');
perto(c.pctRef, (3180 / 3423 - 1) * 100, 1e-9, '% abaixo da referência');
perto(c.agio, (3180 / (arrBz * 375) - 1) * 100, 1e-9, 'ágio da reposição continua sobre a arroba do dia (29,14%)');
c = C.compra(Object.assign({}, baseRep, { ref: { valor: 520, un: 'arr' } }));
perto(c.refCab, 520 * arrBz, 1e-9, 'referência por @ vira por cabeça');
c = C.compra(Object.assign({}, baseRep, { ref: { valor: 17, un: 'kg' } }));
perto(c.refCab, 17 * 197, 1e-9, 'referência por kg vira por cabeça');
// referência sem a arroba do dia: compara do mesmo jeito; o ágio fica sem valor
c = C.compra(Object.assign({}, baseRep, { A: NaN, ref: { valor: 3423, un: 'cab' } }));
igual(c.ok && c.usaRef && Number.isNaN(c.agio), true, 'referência sem arroba do dia');
// categoria sem referência: volta para a arroba do dia (e aí precisa dela)
igual(C.compra(Object.assign({}, baseRep, { A: NaN, ref: { valor: NaN, un: 'arr' } })).falta, ['a arroba do dia'], 'categoria sem referência pede a arroba do dia');
// projeção sem arroba do dia nem arroba na venda
igual(C.compra(Object.assign({}, baseRep, { A: NaN, ref: { valor: 3423, un: 'cab' }, proj: { peso: 450, pesoUn: 'kg', rend: 52, tempo: 12, tempoUn: 'mes' } })).proj.falta, ['a arroba na venda'], 'projeção pede a arroba na venda');
// venda de bezerros comparada com a referência: 300 kg (10 @), referência R$ 400/@, oferta R$ 3.800 por cabeça
v = C.venda({ A: 320, qtd: 50, peso: 300, pesoUn: 'kg', rend: 50, preco: 3800, precoUn: 'cab', ref: { valor: 400, un: 'arr' } });
perto(v.refCab, 4000, 1e-9, 'venda: referência por cabeça');
perto(v.difRef, -200, 1e-9, 'venda: R$ 200 abaixo da referência (perdendo)');
perto(v.agio, (3800 / 3200 - 1) * 100, 1e-9, 'venda: ágio sobre a arroba do dia');
// unidade em @ com peso em @: não precisa do rendimento
igual(C.compra({ A: 300, peso: 7, pesoUn: 'arr', rend: NaN, preco: 2900, precoUn: 'cab', ref: { valor: 420, un: 'arr' } }).ok, true, 'tudo em @ sem rendimento');
// referência por kg com peso em @: precisa do rendimento
igual(C.compra({ A: 300, peso: 7, pesoUn: 'arr', rend: NaN, preco: 2900, precoUn: 'cab', ref: { valor: 14, un: 'kg' } }).falta, ['o rendimento de carcaça'], 'referência por kg com peso em @ pede o rendimento');

// ---------- campo do alto: arroba do dia ou valor do animal (de R$ 1.000 para cima) ----------
igual(C.unidadeBase(320), 'arr', 'campo do alto: 320 é arroba do dia');
igual(C.unidadeBase(3423), 'cab', 'campo do alto: 3.423 é valor do animal');
igual(C.unidadeBase(NaN), 'arr', 'campo do alto vazio');
c = C.compra({ A: NaN, ref: { valor: 3423, un: 'cab' }, qtd: 30, peso: 197, pesoUn: 'kg', rend: NaN, preco: 3180, precoUn: 'cab' });
igual(c.ok && c.usaRef, true, 'valor do animal: não precisa da arroba do dia nem do rendimento');
perto(c.difRef, -243, 1e-9, 'valor do animal: R$ 243 abaixo');

// ---------- unidade reconhecida pelo valor digitado ----------
igual([12.5, 99.99, 100, 386, 999.99, 1000, 4483.06].map(C.unidadeProvavel), ['kg', 'kg', 'arr', 'arr', 'arr', 'cab', 'cab'], 'por kg abaixo de R$ 100, por @ até R$ 999, por cabeça de R$ 1.000 para cima');
igual(C.unidadeProvavel(NaN), '', 'vazio fica sem unidade');

// ---------- leilão: categoria sem referência, com o valor do animal no alto ----------
L = C.leilao({ A: 3000, Aun: 'cab', lanceUn: 'cab', lance: 2800 });
igual([L.ok, L.refCab, L.refFonte, Number.isNaN(L.agioBoi)], [true, 3000, 'valor do animal', true], 'leilão compara com o valor do animal (sem precisar do peso)');
perto(L.pct, (2800 / 3000 - 1) * 100, 1e-9, 'leilão: % sobre o valor do animal');

// ---------- faixas de peso (Scot: bezerro 6 a 8 @, garrote 10 @, boi magro 12,5 @; bezerra 6 e 7 @, novilha 9 @, vaca magra 11 @) ----------
igual(C.faixaPeso('bezerro'), { sexo: 'm', min: 0, max: 270 }, 'faixa do bezerro: até 9 @');
igual(C.faixaPeso('touro'), null, 'touro sem faixa');
igual(C.conferirFaixa('bezerro', 240).ok, true, 'bezerro de ano (8 @) cabe');
igual(C.conferirFaixa('bezerro', 300).ok, true, 'folga de 1 @ antes de avisar');
igual(C.conferirFaixa('bezerro', 301), { ok: false, sugestao: 'garrote' }, 'bezerro pesado parece garrote');
igual(C.conferirFaixa('bezerro', 380), { ok: false, sugestao: 'boi' }, 'bezerro de 380 kg parece boi');
igual(C.conferirFaixa('boi', 200), { ok: false, sugestao: 'bezerro' }, 'boi de 200 kg parece bezerro');
igual(C.conferirFaixa('novilha', 270).ok, true, 'novilha de 9 @ cabe');
igual(C.conferirFaixa('novilha', 400), { ok: false, sugestao: 'vaca' }, 'novilha de 400 kg parece vaca (só entre fêmeas)');
igual(C.conferirFaixa('vaca', 200), { ok: false, sugestao: 'bezerra' }, 'vaca de 200 kg parece bezerra');
igual(C.conferirFaixa('matriz', 150).ok, true, 'matriz sem faixa: não avisa');
igual(C.conferirFaixa('garrote', NaN).ok, true, 'sem peso: não avisa');

// ---------- pesagem: raça e lote ou baia ----------
r = C.resumoPesagem([
  { lote: '1', raca: 'Nelore', peso: 400 }, { lote: '1', raca: 'nelore ', peso: 420 }, { lote: '2', raca: 'Angus', peso: 500 },
  { lote: '2', raca: 'Tabapuã', peso: 450 }, { lote: '2', raca: 'tabapua', peso: 470 }, { lote: '2', raca: '', peso: 430 }, { lote: '3', peso: 410 },
  { lote: '3', raca: 'Brangus', peso: 0 }
], 50, 300);
igual(r.racas.map(g => [g.raca, g.cab]), [['Nelore', 2], ['Tabapuã', 2], ['Angus', 1], ['', 2]], 'raças: maiúscula, acento e espaço não separam; mais cabeças primeiro; sem raça no fim');
igual(r.lotes.map(l => l.racas), [['Nelore'], ['Angus', 'Tabapuã'], []], 'raças de cada lote');
perto(r.racas[0].mediaKg, 410, 1e-9, 'média da raça');
perto(r.racas[1].valor, 920 * 0.5 / 15 * 300, 1e-9, 'valor da raça');
perto(r.racas.reduce((s, g) => s + g.cab, 0), r.cab, 0, 'soma das raças = total');
igual(r.temRaca, true, 'pesagem com raça');
igual([C.resumoPesagem(pesos, 50, NaN).temRaca, C.resumoPesagem(pesos, 50, NaN).racas.map(g => [g.chave, g.cab])], [false, [['', 5]]], 'pesagem antiga, sem raça: um grupo só');
igual(C.resumoPesagem([{ lote: '1', raca: 'meio-sangue  angus', peso: 400 }], 50, NaN).racas[0].raca, 'Meio-sangue angus', 'nome da raça: primeira letra maiúscula, sem espaço sobrando');
igual(C.chaveRaca(' Meio-sangue  Angus '), 'MEIO-SANGUE ANGUS', 'chave da raça');
igual([C.nomeGrupo('baia').Nome, C.nomeGrupo('lote').Nome, C.nomeGrupo(undefined).nome, C.nomeGrupo('baia').informado, C.nomeGrupo('lote').informado],
  ['Baia', 'Lote', 'lote', 'informada', 'informado'], 'lote (pasto) ou baia (confinamento)');

// ---------- abate: rendimento real e valor da venda (pesos da Palmeiras: 3.154 kg vivos em 5 cabeças) ----------
const rp = C.resumoPesagem(pesos, 52, NaN);
let ab = C.resultadoAbate(rp, { carcaca: '1.703,16', un: 'kg', arroba: '320', bonif: '500' });
igual(ab.ok, true, 'abate ok');
perto(ab.rend, 54, 1e-9, 'rendimento real: 1.703,16 kg de carcaça ÷ 3.154 kg vivos = 54%');
perto(ab.arr, 113.544, 1e-9, '@ de carcaça');
perto(ab.arrCab, 22.7088, 1e-9, '@ por cabeça');
perto(ab.bruto, 113.544 * 320, 1e-9, 'venda: @ × valor da @');
perto(ab.total, 113.544 * 320 + 500, 1e-9, 'valor total com bonificação');
perto(ab.porCab, (113.544 * 320 + 500) / 5, 1e-9, 'valor por cabeça');
perto(ab.porKgVivo, (113.544 * 320 + 500) / 3154, 1e-9, 'valor por kg vivo');
igual([ab.rendPesagem, ab.avisos.length], [52, 0], 'rendimento usado na pesagem, sem avisos');
ab = C.resultadoAbate(rp, { carcaca: '113,544', un: 'arr', arroba: 320 });
perto(ab.carcKg, 1703.16, 1e-9, 'carcaça em @ vira kg');
igual(ab.bonif, 0, 'sem bonificação');
igual(Number.isNaN(C.resultadoAbate(rp, { carcaca: '1.703,16' }).total), true, 'sem o valor da @: só o rendimento');
ab = C.resultadoAbate(rp, { carcaca: '1.300', cab: '4' });
perto(ab.kgVivo, 630.8 * 4, 1e-9, '4 abatidas: peso vivo pela média');
perto(ab.rend, 1300 / (630.8 * 4) * 100, 1e-9, 'rendimento das abatidas');
igual(C.resultadoAbate(rp, { carcaca: '1.703,16', cab: '6' }).avisos.some(a => a.indexOf('Mais cabeças abatidas') >= 0), true, 'aviso: mais abatidas que pesadas');
igual(C.resultadoAbate(rp, { carcaca: '300' }).avisos.some(a => a.indexOf('fora do comum') >= 0), true, 'aviso: rendimento fora do comum');
igual(C.resultadoAbate(rp, { carcaca: '' }).ok, false, 'sem peso de carcaça, sem resultado');
igual(C.resultadoAbate(rp, { carcaca: '1.703,16', arroba: '320', bonif: '-200' }).bonif, -200, 'desconto entra como bonificação negativa');
igual([C.unidadeCarcaca(1703.16, 3154), C.unidadeCarcaca(113.54, 3154), C.unidadeCarcaca(22.7, 3154), C.unidadeCarcaca(NaN, 3154)], ['kg', 'arr', '', ''],
  'peso de carcaça total: kg ou @ pelo valor');

console.log(falhas ? `${falhas} de ${n} testes FALHARAM` : `OK: ${n} testes das contas passaram`);
process.exit(falhas ? 1 : 0);
