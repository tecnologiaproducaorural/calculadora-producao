/* Telas de COMPRA e VENDA: lê os campos, chama as contas (contas.js) e mostra o resultado. */
(function () {
  'use strict';
  var A = window.App, $ = A.$, nf = A.nf, brl = A.brl, brlS = A.brlS, pctS = A.pctS, lin = A.lin;
  var ultimo = { compra: null, venda: null };
  var resVisivel = { compra: false, venda: false };

  /* Campo do alto: com a arroba do dia, compara com o boi gordo (ágio); com o valor do animal (a partir de R$ 1.000,
     por cabeça), compara com ele, como referência por cabeça (contas.js: e.ref). */
  function baseDe() { var b = A.base(); return b.un === 'cab' ? { A: NaN, ref: { valor: b.valor, un: 'cab' } } : { A: b.valor, ref: null }; }
  // valor principal e, embaixo, o detalhe em letra menor (não quebra a linha no celular)
  function duas(principal, detalhe) { return principal + (detalhe ? '<small>' + detalhe + '</small>' : ''); }
  // textos da base da comparação
  function textosBase(animal) {
    return animal ? { o: 'o valor do animal', da: 'do valor do animal', ao: 'ao valor do animal', igual: 'No valor do animal' }
      : { o: 'a arroba do dia', da: 'da arroba do dia', ao: 'à arroba do dia', igual: 'No valor da arroba do dia' };
  }

  function lerCompra() {
    var n = A.num, u = A.est.un, b = baseDe();
    return {
      A: b.A, ref: b.ref, qtd: n('c-qtd'), peso: n('c-peso'), pesoUn: u['c-pesoUn'], rend: n('c-rend'),
      preco: n('c-preco'), precoUn: u['c-precoUn'], frete: n('c-frete'), com: n('c-com'), prazo: n('c-prazo'), juros: n('c-juros'),
      proj: { peso: n('p-peso'), pesoUn: u['p-pesoUn'], rend: n('p-rend'), arroba: n('p-arroba'), tempo: n('p-tempo'), tempoUn: u['p-tempoUn'], custo: n('p-custo'), desc: n('p-desc'), mort: n('p-mort') }
    };
  }
  function lerVenda() {
    var n = A.num, u = A.est.un, b = baseDe();
    return {
      A: b.A, ref: b.ref, qtd: n('v-qtd'), peso: n('v-peso'), pesoUn: u['v-pesoUn'], rend: n('v-rend'),
      preco: n('v-preco'), precoUn: u['v-precoUn'], desc: n('v-desc'), com: n('v-com'), frete: n('v-frete'),
      prazo: n('v-prazo'), juros: n('v-juros'), pago: n('v-pago'), gastos: n('v-gastos')
    };
  }
  function pesoTxt(r) { return nf(r.arr) + ' @' + (isFinite(r.kg) ? ' · ' + nf(r.kg, 0) + ' kg vivo' : ''); }
  function tempoTxt(p) { return nf(p.tempo, Math.round(p.tempo) === p.tempo ? 0 : 1) + (p.tempoUn === 'dia' ? ' dias' : (p.tempo === 1 ? ' mês' : ' meses')); }
  function semEspacoDuro(t) { return t.replace(/ /g, ' '); }
  // a conta do preço por kg: "R$ 14,00 por kg × 30" (com outro rendimento, diz qual)
  function contaKg(preco, rend) {
    return brl(preco) + ' por kg × ' + A.nfx(Contas.fatorKgArroba(rend)) + (Math.abs(rend - 50) < 1e-9 ? '' : ' (rendimento de ' + A.nfx(rend, 1) + '%)');
  }
  /* Só o ágio, sem o peso (pedido do Gustavo, 09/12/2026): preço do kg × 30 = preço por @; ÷ arroba do dia = ágio.
     lado: 'compra' (pagar acima da arroba do dia é perder) ou 'venda' (receber acima é ganhar). */
  function mostrarAgio(lado, e, g, falta) {
    var compra = lado === 'compra', pct = g.agio, tipo, titulo, sub;
    if (Math.abs(pct) < 0.005) { tipo = 'empate'; titulo = 'No valor da arroba do dia'; sub = 'Sem ágio nem deságio.'; }
    else {
      tipo = (pct > 0) === compra ? 'perde' : 'ganha';
      titulo = (pct > 0 ? 'Ágio de ' : 'Deságio de ') + nf(Math.abs(pct)) + '%';
      sub = brl(g.vistaArr) + (g.f < 1 ? ' à vista' : '') + ' por @ ÷ ' + brl(e.A);
    }
    var h = A.ver(tipo, 'Comparado à arroba do dia', titulo, sub) + '<div class="linhas">';
    h += lin('Preço por @', duas(brl(g.precoArr), g.un === 'kg' ? contaKg(g.preco, g.rend) : ''));
    if (g.f < 1) h += lin('À vista equivalente', brl(g.vistaArr) + '/@');
    h += lin('Arroba do dia', brl(e.A));
    h += '</div>' + A.avisos(g.avisos) + '<p class="nota">Preencha ' + A.lista(falta) + ' para ver por cabeça e no lote.</p>';
    var texto = ['Calculadora Produção · ' + (compra ? 'Compra' : 'Venda'), 'Arroba do dia: ' + brl(e.A),
      'Preço: ' + (g.un === 'kg' ? contaKg(g.preco, g.rend) + ' = ' : '') + brl(g.precoArr) + ' por @' + (g.f < 1 ? ' (' + brl(g.vistaArr) + ' à vista)' : ''),
      titulo + (tipo === 'empate' ? '' : ' sobre a arroba do dia')];
    ultimo[lado] = { tipo: tipo, curto: titulo, curto2: brl(g.precoArr) + ' por @ · arroba do dia ' + brl(e.A), texto: semEspacoDuro(texto.join('\n')) };
    return h;
  }

  /* Ágio pelo kg vivo (Geraldo e Gustavo, 09/12/2026): só o preço do kg vivo e a arroba do dia; o app faz o resto.
     @ = preço do kg × 30 (rendimento de 50%, como na reposição), sem depender do rendimento do quadro opcional;
     ágio = @ ÷ arroba do dia (1,3125 = 31,25% de ágio). Igual na compra e na venda. */
  var agioTxt = { compra: null, venda: null };
  function mostrarAgioKg(lado) {
    var compra = lado === 'compra', el = $('agio-' + lado), kg = A.num(compra ? 'c-kg' : 'v-kg'), b = A.base();
    agioTxt[lado] = null;
    if (!(kg > 0)) { el.innerHTML = ''; return; }
    if (b.un === 'cab' || !(b.valor > 0)) {
      el.innerHTML = '<p class="nota">' + (b.un === 'cab' ? 'No alto está o valor do animal (por cabeça). Para o ágio, digite lá a arroba do dia (R$ por @).'
        : 'Preencha a arroba do dia, no alto, para ver o ágio.') + '</p>';
      return;
    }
    var g = Contas.agioPreco({ A: b.valor, preco: kg, precoUn: 'kg', rend: 50 }), pct = g.agio, nome = compra ? '@ de compra' : '@ de venda';
    var titulo = Math.abs(pct) < 0.005 ? 'Sem ágio' : (pct > 0 ? 'Ágio de ' : 'Deságio de ') + nf(Math.abs(pct)) + '%';
    var conta = brl(g.precoArr) + ' ÷ ' + brl(b.valor) + ' = ' + A.nfx(g.precoArr / b.valor, 4);
    var avisos = kg >= 60 || kg < 3 ? ['R$ ' + nf(kg) + ' por kg vivo está fora do comum. Confira: aqui vai o preço do kg vivo (ex.: 14,00).'] : [];
    el.innerHTML = A.ver('empate', 'Ágio sobre a arroba do dia', titulo, conta) + '<div class="linhas">' +
      lin(nome, duas(brl(g.precoArr), brl(kg) + ' por kg × 30')) + lin('Arroba do dia', brl(b.valor)) + '</div>' + A.avisos(avisos);
    agioTxt[lado] = semEspacoDuro(['Calculadora Produção · ' + (compra ? 'Compra' : 'Venda'), 'Preço do kg vivo: ' + brl(kg),
      nome + ': ' + brl(kg) + ' × 30 = ' + brl(g.precoArr), 'Arroba do dia: ' + brl(b.valor), 'Ágio: ' + conta + ' (' + titulo.toLowerCase() + ')'].join('\n'));
  }

  /* ================= COMPRA ================= */
  function mostrarCompra() {
    var e = lerCompra(), r = Contas.compra(e), el = $('res-compra');
    if (!r.ok) {
      var g = Contas.agioPreco(e); // sem o peso, o preço por kg (ou por @) já dá o ágio
      if (g.ok) {
        el.innerHTML = mostrarAgio('compra', e, g, r.falta);
        $('res-proj').innerHTML = '<p class="nota">Preencha ' + A.lista(r.falta) + ' da compra (acima) para ver a projeção.</p>';
        return;
      }
      el.innerHTML = A.vazio(r.falta); ultimo.compra = null;
      $('res-proj').innerHTML = '<p class="nota">Preencha os dados da compra (acima) para ver a projeção.</p>';
      return;
    }
    var q = r.q, lote = q > 1, h = '', tipo, titulo, sub, texto = [];
    // com o valor do animal no alto, o veredito é contra ele; com a arroba do dia, contra o boi gordo
    var animal = r.usaRef, tb = textosBase(animal);
    var dif = animal ? r.difRef : r.dif, pct = animal ? r.pctRef : r.agio;
    if (Math.abs(pct) < 0.005) { tipo = 'empate'; titulo = tb.igual; sub = 'Sem ágio nem deságio.'; }
    else if (dif > 0) { tipo = 'perde'; titulo = 'Perdendo ' + brl(dif) + ' por cabeça'; sub = 'Ágio de ' + nf(pct) + '% sobre ' + tb.o + (lote ? ' · ' + brl(dif * q) + ' no lote' : ''); }
    else { tipo = 'ganha'; titulo = 'Ganhando ' + brl(-dif) + ' por cabeça'; sub = 'Deságio de ' + nf(-pct) + '%: abaixo ' + tb.da + (lote ? ' · ' + brl(-dif * q) + ' no lote' : ''); }
    h += A.ver(tipo, 'Comparado ' + tb.ao, titulo, sub);
    // só o essencial: a diferença por cabeça e no lote já está no título
    h += '<div class="linhas">';
    var kg = e.precoUn === 'kg' && isFinite(r.precoArr) ? contaKg(e.preco, e.rend) : '';
    h += lin('Preço', duas(brl(r.precoCab) + '/cab', brl(r.precoArr) + '/@' + (kg ? ' · ' + kg : '')));
    if (r.f < 1) h += lin('À vista equivalente', brl(r.vistaCab) + '/cab');
    if (animal) h += lin('Valor do animal', duas(brl(r.refCab) + '/cab', isFinite(r.refArr) ? brl(r.refArr) + '/@' : ''));
    else h += lin('Pela arroba do dia', duas(brl(r.mercCab) + '/cab', brl(e.A) + '/@'));
    h += lin('Peso', pesoTxt(r));
    if (r.extras) {
      var agioF = animal ? (r.custoCab / r.refCab - 1) * 100 : r.agioFinal;
      h += lin('Custo final (frete e comissão)', duas(brl(r.custoCab) + '/cab', brl(r.custoArr) + '/@'), 'forte');
      if (isFinite(agioF)) h += lin('Ágio com frete e comissão', pctS(agioF));
    }
    if (lote) h += lin((r.extras ? 'Custo do lote' : 'Total do lote') + ' (' + A.cabTxt(q) + ')', brl((r.extras ? r.custoCab : r.precoCab) * q), 'forte');
    h += '</div>';
    h += A.avisos(r.avisos);

    texto.push('Calculadora Produção · Compra');
    texto.push(animal ? 'Valor do animal: ' + brl(r.refCab) + ' por cabeça' : 'Arroba do dia: ' + brl(e.A));
    texto.push(A.cabTxt(q) + ' · ' + pesoTxt(r));
    texto.push('Preço: ' + brl(r.precoCab) + ' por cabeça (' + (kg ? kg + ' = ' : '') + brl(r.precoArr) + '/@)');
    if (!animal) texto.push('Pela arroba do dia: ' + brl(r.mercCab) + ' por cabeça');
    texto.push(titulo + ' (' + (pct >= 0 ? 'ágio' : 'deságio') + ' de ' + nf(Math.abs(pct)) + '%' + (animal ? ' sobre o valor do animal' : '') + ')');
    if (lote) texto.push('No lote: ' + brlS(dif * q) + ' em relação ' + tb.ao);
    if (r.extras) texto.push('Custo final com frete e comissão: ' + brl(r.custoCab) + ' por cabeça (' + brl(r.custoArr) + '/@)');

    var curto2 = (pct >= 0 ? 'Ágio ' : 'Deságio ') + nf(Math.abs(pct)) + '%';
    var hp = '';
    if (r.proj) {
      var p = r.proj;
      if (!p.ok) hp += A.vazio(p.falta, 'Para a projeção, preencha ');
      else {
        var tp = p.lucro > 0.004 ? 'ganha' : (p.lucro < -0.004 ? 'perde' : 'empate');
        var tt = tp === 'ganha' ? 'Lucro previsto de ' + brl(p.lucro) + ' por cabeça' : (tp === 'perde' ? 'Prejuízo previsto de ' + brl(-p.lucro) + ' por cabeça' : 'Empata: sem lucro nem prejuízo');
        var ss = [];
        if (lote) ss.push(brlS(p.lucro * q) + ' no lote');
        if (isFinite(p.rentMes)) ss.push('rentabilidade de ' + pctS(p.rentMes) + ' ao mês');
        hp += A.ver(tp, 'Projeção da operação', tt, ss.join(' · '));
        var cls = p.lucro > 0.004 ? 'pos' : (p.lucro < -0.004 ? 'neg' : '');
        hp += '<div class="linhas">';
        hp += lin('Arrobas por cabeça na venda', pesoTxt(p));
        hp += lin('Arroba usada na venda', brl(p.Av) + (p.arrobaPropria ? '' : ' (a do dia)'));
        hp += lin('Venda prevista por cabeça', brl(p.bruto));
        if (p.desc > 0) hp += lin('Descontos na venda', '−' + brl(p.desc));
        if (p.mort > 0) hp += lin('Perda com mortalidade', '−' + brl(p.mort));
        hp += lin('Custo da compra por cabeça', '−' + brl(p.custoCompra));
        hp += lin('Custo até a venda (' + tempoTxt(p) + ')', '−' + brl(p.manut));
        hp += lin('Lucro por cabeça', brlS(p.lucro), 'forte ' + cls);
        if (lote) hp += lin('Lucro no lote', brlS(p.lucro * q), 'forte ' + cls);
        hp += lin('Lucro por cabeça por mês', brlS(p.lucroMes));
        if (isFinite(p.rentMes)) hp += lin('Rentabilidade média ao mês', pctS(p.rentMes));
        hp += lin('Arrobas produzidas por cabeça', nf(p.arrProd) + ' @');
        if (isFinite(p.custoArrProd)) hp += lin('Custo por @ produzida', brl(p.custoArrProd));
        if (isFinite(p.gmd)) hp += lin('Ganho de peso necessário', nf(p.gmd, 3) + ' kg por dia');
        if (p.pmax > 0) {
          hp += lin('Preço máximo para empatar', brl(p.pmax) + ' por cabeça', 'forte');
          hp += lin('Que é por @', brl(p.pmaxArr) + (isFinite(p.agioMax) ? ' (ágio de ' + pctS(p.agioMax) + ')' : ''));
        } else hp += lin('Preço máximo para empatar', 'a venda não cobre os custos', 'neg');
        hp += '</div>' + A.avisos(p.avisos);
        texto.push('');
        texto.push('Projeção: venda com ' + pesoTxt(p) + ' em ' + tempoTxt(p) + ', a ' + brl(p.Av) + '/@');
        texto.push(tt + (lote ? ' (' + brlS(p.lucro * q) + ' no lote)' : '') + (isFinite(p.rentMes) ? ', ' + pctS(p.rentMes) + ' ao mês' : ''));
        if (p.pmax > 0) texto.push('Preço máximo para empatar: ' + brl(p.pmax) + ' por cabeça (' + brl(p.pmaxArr) + '/@)');
        curto2 += ' · ' + (tp === 'perde' ? 'prejuízo previsto ' + brl(-p.lucro) : 'lucro previsto ' + brl(p.lucro)) + '/cab.';
      }
    } else if (!animal && r.agio > 0) {
      h += '<p class="nota">Na reposição, ágio sobre o boi gordo é normal. Para comparar com o valor de mercado do animal, digite o valor por cabeça no lugar da arroba do dia.</p>';
    }
    $('res-proj').innerHTML = hp || '<p class="nota">Preencha o peso na venda, o tempo e o custo por cabeça para ver se a compra dá lucro.</p>';
    el.innerHTML = h;
    ultimo.compra = { tipo: tipo, curto: titulo, curto2: curto2, texto: semEspacoDuro(texto.join('\n')) };
  }

  /* ================= VENDA ================= */
  function mostrarVenda() {
    var e = lerVenda(), r = Contas.venda(e), el = $('res-venda');
    if (!r.ok) {
      var g = Contas.agioPreco(e); // sem o peso, o preço por kg (ou por @) já dá o ágio
      if (g.ok) {
        el.innerHTML = mostrarAgio('venda', e, g, r.falta);
        $('res-lucro').innerHTML = '<p class="nota">Preencha ' + A.lista(r.falta) + ' da venda (acima) para ver o lucro.</p>';
        return;
      }
      el.innerHTML = A.vazio(r.falta); ultimo.venda = null;
      $('res-lucro').innerHTML = '<p class="nota">Preencha os dados da venda (acima) para ver o lucro.</p>';
      return;
    }
    var q = r.q, lote = q > 1, h = '', tipo, titulo, sub, texto = [];
    var animal = r.usaRef, tb = textosBase(animal);
    var dif = animal ? r.difRef : r.dif, pct = animal ? r.pctRef : r.agio;
    if (Math.abs(pct) < 0.005) { tipo = 'empate'; titulo = tb.igual; sub = 'Sem ágio nem deságio.'; }
    else if (dif > 0) { tipo = 'ganha'; titulo = 'Ganhando ' + brl(dif) + ' por cabeça'; sub = 'Ágio de ' + nf(pct) + '% sobre ' + tb.o + (lote ? ' · ' + brl(dif * q) + ' no lote' : ''); }
    else { tipo = 'perde'; titulo = 'Perdendo ' + brl(-dif) + ' por cabeça'; sub = 'Deságio de ' + nf(-pct) + '%: abaixo ' + tb.da + (lote ? ' · ' + brl(-dif * q) + ' no lote' : ''); }
    h += A.ver(tipo, 'Comparado ' + tb.ao, titulo, sub);
    h += '<div class="linhas">';
    var kg = e.precoUn === 'kg' && isFinite(r.precoArr) ? contaKg(e.preco, e.rend) : '';
    h += lin('Preço', duas(brl(r.bruto) + '/cab', brl(r.precoArr) + '/@' + (kg ? ' · ' + kg : '')));
    if (r.f < 1) h += lin('À vista equivalente', brl(r.vista) + '/cab');
    if (animal) h += lin('Valor do animal', duas(brl(r.refCab) + '/cab', isFinite(r.refArr) ? brl(r.refArr) + '/@' : ''));
    else h += lin('Pela arroba do dia', duas(brl(r.merc) + '/cab', brl(e.A) + '/@'));
    h += lin('Peso', pesoTxt(r));
    if (r.extras || r.f < 1) {
      if (r.f < 1) {
        h += lin('Líquido à vista', duas(brl(r.liqVista) + '/cab', brl(r.liqArr) + '/@'), 'forte');
        h += lin('Líquido a prazo', brl(r.liq) + '/cab');
      } else h += lin('Líquido', duas(brl(r.liq) + '/cab', brl(r.liqArr) + '/@ · com descontos'), 'forte');
    }
    if (lote) h += lin((r.extras ? 'Líquido do lote' : 'Bruto do lote') + ' (' + A.cabTxt(q) + ')', brl((r.extras ? r.liq : r.bruto) * q), 'forte');
    h += '</div>';
    h += A.avisos(r.avisos);

    texto.push('Calculadora Produção · Venda');
    texto.push(animal ? 'Valor do animal: ' + brl(r.refCab) + ' por cabeça' : 'Arroba do dia: ' + brl(e.A));
    texto.push(A.cabTxt(q) + ' · ' + pesoTxt(r));
    texto.push('Oferta: ' + (kg ? kg + ' = ' : '') + brl(r.precoArr) + '/@ = ' + brl(r.bruto) + ' por cabeça');
    if (!animal) texto.push('Pela arroba do dia: ' + brl(r.merc) + ' por cabeça');
    texto.push(titulo + ' (' + (pct >= 0 ? 'ágio' : 'deságio') + ' de ' + nf(Math.abs(pct)) + '%' + (animal ? ' sobre o valor do animal' : '') + ')');
    if (lote) texto.push('No lote: ' + brlS(dif * q) + ' em relação ' + tb.ao);
    if (r.extras) texto.push('Líquido: ' + brl(r.liq) + ' por cabeça' + (lote ? ' (' + brl(r.liq * q) + ' no lote)' : ''));

    var curto2 = (pct >= 0 ? 'Ágio ' : 'Deságio ') + nf(Math.abs(pct)) + '%';
    var hl = '';
    if (r.lucro) {
      var L = r.lucro, tp = L.lucro > 0.004 ? 'ganha' : (L.lucro < -0.004 ? 'perde' : 'empate');
      var tt = tp === 'ganha' ? 'Lucro de ' + brl(L.lucro) + ' por cabeça' : (tp === 'perde' ? 'Prejuízo de ' + brl(-L.lucro) + ' por cabeça' : 'Empata: sem lucro nem prejuízo');
      var ss = (lote ? brlS(L.lucro * q) + ' no lote · ' : '') + 'preço mínimo para empatar: ' + brl(L.pminArr) + '/@';
      var cls = L.lucro > 0.004 ? 'pos' : (L.lucro < -0.004 ? 'neg' : '');
      hl += A.ver(tp, 'Venda − custo do gado', tt, ss);
      hl += '<div class="linhas">';
      hl += lin('Líquido por cabeça' + (r.f < 1 ? ' (à vista)' : ''), brl(r.liqVista));
      hl += lin('Pagou por cabeça', '−' + brl(L.pago));
      if (L.gastos > 0) hl += lin('Gastos por cabeça', '−' + brl(L.gastos));
      hl += lin('Lucro por cabeça', brlS(L.lucro), 'forte ' + cls);
      if (lote) hl += lin('Lucro no lote', brlS(L.lucro * q), 'forte ' + cls);
      hl += lin('Sobre o custo', pctS(L.margem));
      hl += lin('Preço mínimo para empatar', brl(L.pminArr) + '/@ · ' + brl(L.pminCab) + ' por cabeça');
      hl += '</div>';
      texto.push('');
      texto.push(tt + (lote ? ' (' + brlS(L.lucro * q) + ' no lote)' : '') + ', ' + pctS(L.margem) + ' sobre o custo');
      texto.push('Preço mínimo para empatar: ' + brl(L.pminArr) + '/@');
      curto2 += ' · ' + (tp === 'perde' ? 'prejuízo ' + brl(-L.lucro) : 'lucro ' + brl(L.lucro)) + '/cab.';
    }
    $('res-lucro').innerHTML = hl || '<p class="nota">Preencha quanto pagou por cabeça para ver o lucro da venda.</p>';
    el.innerHTML = h;
    ultimo.venda = { tipo: tipo, curto: titulo, curto2: curto2, texto: semEspacoDuro(texto.join('\n')) };
  }

  /* ================= barra fixa embaixo (resultado sempre à vista enquanto digita) ================= */
  // só enquanto se digita nos quadros opcionais (por cabeça, projeção, lucro) e o resultado deles está fora da tela;
  // o ágio pelo kg vivo já fica logo embaixo do campo
  var CAIXAS = { compra: ['d-c-calc', 'd-proj'], venda: ['d-v-calc', 'd-v-custo'] };
  function digitandoNasCaixas(aba) {
    var a = document.activeElement;
    return !!(CAIXAS[aba] && a && CAIXAS[aba].some(function (id) { var d = $(id); return d && d.open && d.contains(a); }));
  }
  function atualizarBarra() {
    var aba = A.est.aba, u = ultimo[aba], b = $('barra');
    if (!u || resVisivel[aba] || !digitandoNasCaixas(aba)) { b.hidden = true; return; }
    b.hidden = false; b.className = 'barra ' + u.tipo;
    $('barra-t').textContent = u.curto; $('barra-s').textContent = u.curto2 || '';
  }
  function calcular() {
    ['compra', 'venda'].forEach(function (lado) {
      try { mostrarAgioKg(lado); } catch (err) { $('agio-' + lado).innerHTML = '<div class="aviso">Erro na conta do ágio: ' + A.esc(err.message) + '</div>'; console.error(err); }
    });
    try { mostrarCompra(); } catch (err) { $('res-compra').innerHTML = '<div class="aviso">Erro na conta da compra: ' + A.esc(err.message) + '</div>'; console.error(err); }
    try { mostrarVenda(); } catch (err) { $('res-venda').innerHTML = '<div class="aviso">Erro na conta da venda: ' + A.esc(err.message) + '</div>'; console.error(err); }
    atualizarBarra();
  }

  A.ouvir('iniciar', function () {
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (ents) {
        ents.forEach(function (en) { resVisivel[en.target.id === 'res-compra' ? 'compra' : 'venda'] = en.isIntersecting; });
        atualizarBarra();
      }, { threshold: 0.12 });
      io.observe($('res-compra')); io.observe($('res-venda'));
    }
    $('barra').addEventListener('click', function () { var r = $('res-' + A.est.aba); if (r) r.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    ['d-c-calc', 'd-v-calc'].forEach(function (id) { $(id).addEventListener('toggle', atualizarBarra); });
    document.addEventListener('focusin', atualizarBarra);
    document.addEventListener('focusout', function () { setTimeout(atualizarBarra, 0); });
    // compartilha o ágio pelo kg vivo e, com o quadro "Por cabeça e no lote" aberto, a conta dele
    document.querySelectorAll('[data-compartilhar]').forEach(function (b) {
      b.addEventListener('click', function () {
        var lado = b.getAttribute('data-compartilhar'), u = ultimo[lado], ag = agioTxt[lado], det = $(lado === 'compra' ? 'd-c-calc' : 'd-v-calc'), partes = [];
        if (ag) partes.push(ag);
        if (u && det.open) partes.push(ag ? u.texto.split('\n').slice(1).join('\n') : u.texto);
        if (!partes.length) { A.toast('Digite o preço do kg vivo para ter um resultado.'); return; }
        A.compartilharTexto(partes.join('\n\n'));
      });
    });
    document.querySelectorAll('[data-limpar]').forEach(function (b) {
      b.addEventListener('click', function () {
        var lado = b.getAttribute('data-limpar');
        A.doisToques('limpar-' + lado, b, 'Toque de novo', function () {
          A.limparCampos(lado === 'compra' ? ['c-', 'p-'] : ['v-']);
          A.toast('Campos da ' + lado + ' limpos. A arroba do dia continua.');
        });
      });
    });
    calcular();
  });
  A.ouvir('campos', calcular);
  A.ouvir('aba', atualizarBarra);
  A.Calc = { calcular: calcular, ultimo: ultimo };
})();
