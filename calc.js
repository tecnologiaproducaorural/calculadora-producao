/* Telas de COMPRA e VENDA: lê os campos, chama as contas (contas.js) e mostra o resultado. */
(function () {
  'use strict';
  var A = window.App, $ = A.$, nf = A.nf, brl = A.brl, brlS = A.brlS, pctS = A.pctS, lin = A.lin;
  var ultimo = { compra: null, venda: null };
  var resVisivel = { compra: false, venda: false };

  function lerCompra() {
    var n = A.num, u = A.est.un;
    return {
      A: n('arrobaDia'), qtd: n('c-qtd'), peso: n('c-peso'), pesoUn: u['c-pesoUn'], rend: n('c-rend'),
      preco: n('c-preco'), precoUn: u['c-precoUn'], frete: n('c-frete'), com: n('c-com'), prazo: n('c-prazo'), juros: n('c-juros'),
      proj: { peso: n('p-peso'), pesoUn: u['p-pesoUn'], rend: n('p-rend'), arroba: n('p-arroba'), tempo: n('p-tempo'), tempoUn: u['p-tempoUn'], custo: n('p-custo'), desc: n('p-desc'), mort: n('p-mort') }
    };
  }
  function lerVenda() {
    var n = A.num, u = A.est.un;
    return {
      A: n('arrobaDia'), qtd: n('v-qtd'), peso: n('v-peso'), pesoUn: u['v-pesoUn'], rend: n('v-rend'),
      preco: n('v-preco'), precoUn: u['v-precoUn'], desc: n('v-desc'), com: n('v-com'), frete: n('v-frete'),
      prazo: n('v-prazo'), juros: n('v-juros'), pago: n('v-pago'), gastos: n('v-gastos')
    };
  }
  function pesoTxt(r) { return nf(r.arr) + ' @' + (isFinite(r.kg) ? ' · ' + nf(r.kg, 0) + ' kg vivo' : ''); }
  function tempoTxt(p) { return nf(p.tempo, Math.round(p.tempo) === p.tempo ? 0 : 1) + (p.tempoUn === 'dia' ? ' dias' : (p.tempo === 1 ? ' mês' : ' meses')); }
  function semEspacoDuro(t) { return t.replace(/ /g, ' '); }

  /* ================= COMPRA ================= */
  function mostrarCompra() {
    var e = lerCompra(), r = Contas.compra(e), el = $('res-compra');
    if (!r.ok) { el.innerHTML = A.vazio(r.falta); ultimo.compra = null; return; }
    var q = r.q, lote = q > 1, h = '', tipo, titulo, sub, texto = [];
    if (Math.abs(r.agio) < 0.005) { tipo = 'empate'; titulo = 'No valor da arroba do dia'; sub = 'Sem ágio nem deságio.'; }
    else if (r.dif > 0) { tipo = 'perde'; titulo = 'Perdendo ' + brl(r.dif) + ' por cabeça'; sub = 'Ágio de ' + nf(r.agio) + '% sobre a arroba do dia' + (lote ? ' · ' + brl(r.dif * q) + ' no lote' : ''); }
    else { tipo = 'ganha'; titulo = 'Ganhando ' + brl(-r.dif) + ' por cabeça'; sub = 'Deságio de ' + nf(-r.agio) + '%: abaixo da arroba do dia' + (lote ? ' · ' + brl(-r.dif * q) + ' no lote' : ''); }
    h += A.ver(tipo, 'Comparado à arroba do dia', titulo, sub);
    h += '<div class="linhas">';
    h += lin('Arrobas por cabeça', pesoTxt(r));
    h += lin('Preço por @', brl(r.precoArr));
    h += lin('Preço por cabeça', brl(r.precoCab));
    if (r.f < 1) h += lin('À vista equivalente', brl(r.vistaCab) + ' por cabeça');
    h += lin('Pela arroba do dia', brl(r.mercCab) + ' por cabeça');
    h += lin('Diferença por cabeça', brlS(r.dif), r.dif > 0.004 ? 'neg' : (r.dif < -0.004 ? 'pos' : ''));
    h += lin(r.agio >= 0 ? 'Ágio sobre a arroba do dia' : 'Deságio sobre a arroba do dia', pctS(r.agio));
    if (r.extras) {
      if (r.freteCab > 0) h += lin('Frete por cabeça', brl(r.freteCab));
      if (r.comCab > 0) h += lin('Comissão por cabeça', brl(r.comCab));
      h += lin('Custo final por cabeça', brl(r.custoCab), 'forte');
      h += lin('Custo final por @', brl(r.custoArr));
      h += lin('Ágio com frete e comissão', pctS(r.agioFinal));
    }
    h += '</div>';
    if (lote) {
      h += '<h3 class="sub">No lote (' + A.cabTxt(q) + ')</h3><div class="linhas">';
      h += lin('Total da compra', brl(r.precoCab * q));
      if (r.extras) h += lin('Custo final do lote', brl(r.custoCab * q), 'forte');
      h += lin('Diferença para a arroba do dia', brlS(r.dif * q), r.dif > 0.004 ? 'neg' : (r.dif < -0.004 ? 'pos' : ''));
      h += '</div>';
    }
    h += A.avisos(r.avisos);

    texto.push('Calculadora Produção · Compra');
    texto.push('Arroba do dia: ' + brl(e.A));
    texto.push(A.cabTxt(q) + ' · ' + pesoTxt(r));
    texto.push('Preço: ' + brl(r.precoCab) + ' por cabeça (' + brl(r.precoArr) + '/@)');
    texto.push('Pela arroba do dia: ' + brl(r.mercCab) + ' por cabeça');
    texto.push(titulo + ' (' + (r.agio >= 0 ? 'ágio' : 'deságio') + ' de ' + nf(Math.abs(r.agio)) + '%)');
    if (lote) texto.push('No lote: ' + brlS(r.dif * q) + ' em relação à arroba do dia');
    if (r.extras) texto.push('Custo final com frete e comissão: ' + brl(r.custoCab) + ' por cabeça (' + brl(r.custoArr) + '/@)');

    var curto2 = (r.agio >= 0 ? 'Ágio ' : 'Deságio ') + nf(Math.abs(r.agio)) + '%';
    if (r.proj) {
      var p = r.proj;
      h += '<h3 class="sub">Projeção até a venda</h3>';
      if (!p.ok) h += A.vazio(p.falta, 'Para a projeção, preencha ');
      else {
        var tp = p.lucro > 0.004 ? 'ganha' : (p.lucro < -0.004 ? 'perde' : 'empate');
        var tt = tp === 'ganha' ? 'Lucro previsto de ' + brl(p.lucro) + ' por cabeça' : (tp === 'perde' ? 'Prejuízo previsto de ' + brl(-p.lucro) + ' por cabeça' : 'Empata: sem lucro nem prejuízo');
        var ss = [];
        if (lote) ss.push(brlS(p.lucro * q) + ' no lote');
        if (isFinite(p.rentMes)) ss.push('rentabilidade de ' + pctS(p.rentMes) + ' ao mês');
        h += A.ver(tp, 'Projeção da operação', tt, ss.join(' · '));
        var cls = p.lucro > 0.004 ? 'pos' : (p.lucro < -0.004 ? 'neg' : '');
        h += '<div class="linhas">';
        h += lin('Arrobas por cabeça na venda', pesoTxt(p));
        h += lin('Arroba usada na venda', brl(p.Av) + (p.arrobaPropria ? '' : ' (a do dia)'));
        h += lin('Venda prevista por cabeça', brl(p.bruto));
        if (p.desc > 0) h += lin('Descontos na venda', '−' + brl(p.desc));
        if (p.mort > 0) h += lin('Perda com mortalidade', '−' + brl(p.mort));
        h += lin('Custo da compra por cabeça', '−' + brl(p.custoCompra));
        h += lin('Custo até a venda (' + tempoTxt(p) + ')', '−' + brl(p.manut));
        h += lin('Lucro por cabeça', brlS(p.lucro), 'forte ' + cls);
        if (lote) h += lin('Lucro no lote', brlS(p.lucro * q), 'forte ' + cls);
        h += lin('Lucro por cabeça por mês', brlS(p.lucroMes));
        if (isFinite(p.rentMes)) h += lin('Rentabilidade média ao mês', pctS(p.rentMes));
        h += lin('Arrobas produzidas por cabeça', nf(p.arrProd) + ' @');
        if (isFinite(p.custoArrProd)) h += lin('Custo por @ produzida', brl(p.custoArrProd));
        if (isFinite(p.gmd)) h += lin('Ganho de peso necessário', nf(p.gmd, 3) + ' kg por dia');
        if (p.pmax > 0) {
          h += lin('Preço máximo para empatar', brl(p.pmax) + ' por cabeça', 'forte');
          h += lin('Que é por @', brl(p.pmaxArr) + ' (ágio de ' + pctS(p.agioMax) + ')');
        } else h += lin('Preço máximo para empatar', 'a venda não cobre os custos', 'neg');
        h += '</div>' + A.avisos(p.avisos);
        texto.push('');
        texto.push('Projeção: venda com ' + pesoTxt(p) + ' em ' + tempoTxt(p) + ', a ' + brl(p.Av) + '/@');
        texto.push(tt + (lote ? ' (' + brlS(p.lucro * q) + ' no lote)' : '') + (isFinite(p.rentMes) ? ', ' + pctS(p.rentMes) + ' ao mês' : ''));
        if (p.pmax > 0) texto.push('Preço máximo para empatar: ' + brl(p.pmax) + ' por cabeça (' + brl(p.pmaxArr) + '/@)');
        curto2 += ' · ' + (tp === 'perde' ? 'prejuízo previsto ' + brl(-p.lucro) : 'lucro previsto ' + brl(p.lucro)) + '/cab.';
      }
    } else if (r.agio > 0) {
      h += '<p class="nota">Na reposição (bezerro, garrote, boi magro) é comum pagar ágio sobre a arroba do boi gordo. Para saber se a compra vai dar lucro, abra <b>Projeção</b> e preencha os dados da venda.</p>';
    }
    el.innerHTML = h;
    ultimo.compra = { tipo: tipo, curto: titulo, curto2: curto2, texto: semEspacoDuro(texto.join('\n')) };
  }

  /* ================= VENDA ================= */
  function mostrarVenda() {
    var e = lerVenda(), r = Contas.venda(e), el = $('res-venda');
    if (!r.ok) { el.innerHTML = A.vazio(r.falta); ultimo.venda = null; return; }
    var q = r.q, lote = q > 1, h = '', tipo, titulo, sub, texto = [];
    if (Math.abs(r.agio) < 0.005) { tipo = 'empate'; titulo = 'No valor da arroba do dia'; sub = 'Sem ágio nem deságio.'; }
    else if (r.dif > 0) { tipo = 'ganha'; titulo = 'Ganhando ' + brl(r.dif) + ' por cabeça'; sub = 'Ágio de ' + nf(r.agio) + '% sobre a arroba do dia' + (lote ? ' · ' + brl(r.dif * q) + ' no lote' : ''); }
    else { tipo = 'perde'; titulo = 'Perdendo ' + brl(-r.dif) + ' por cabeça'; sub = 'Deságio de ' + nf(-r.agio) + '%: abaixo da arroba do dia' + (lote ? ' · ' + brl(-r.dif * q) + ' no lote' : ''); }
    h += A.ver(tipo, 'Comparado à arroba do dia', titulo, sub);
    var clsDif = r.dif > 0.004 ? 'pos' : (r.dif < -0.004 ? 'neg' : '');
    h += '<div class="linhas">';
    h += lin('Arrobas por cabeça', pesoTxt(r));
    h += lin('Preço por @', brl(r.precoArr));
    h += lin('Valor bruto por cabeça', brl(r.bruto));
    if (r.f < 1) h += lin('À vista equivalente', brl(r.vista) + ' por cabeça');
    h += lin('Pela arroba do dia', brl(r.merc) + ' por cabeça');
    h += lin('Diferença por cabeça', brlS(r.dif), clsDif);
    h += lin(r.agio >= 0 ? 'Ágio sobre a arroba do dia' : 'Deságio sobre a arroba do dia', pctS(r.agio));
    if (r.extras || r.f < 1) {
      if (r.desc > 0) h += lin('Descontos (' + nf(e.desc) + '%)', '−' + brl(r.desc));
      if (r.com > 0) h += lin('Comissão (' + nf(e.com) + '%)', '−' + brl(r.com));
      if (r.frete > 0) h += lin('Frete por cabeça', '−' + brl(r.frete));
      h += lin('Líquido por cabeça', brl(r.liq), 'forte');
      if (r.f < 1) h += lin('Líquido à vista equivalente', brl(r.liqVista));
      h += lin('Líquido por @', brl(r.liqArr));
    }
    h += '</div>';
    if (lote) {
      h += '<h3 class="sub">No lote (' + A.cabTxt(q) + ')</h3><div class="linhas">';
      h += lin('Bruto do lote', brl(r.bruto * q));
      if (r.extras) h += lin('Líquido do lote', brl(r.liq * q), 'forte');
      h += lin('Diferença para a arroba do dia', brlS(r.dif * q), clsDif);
      h += '</div>';
    }
    h += A.avisos(r.avisos);

    texto.push('Calculadora Produção · Venda');
    texto.push('Arroba do dia: ' + brl(e.A));
    texto.push(A.cabTxt(q) + ' · ' + pesoTxt(r));
    texto.push('Oferta: ' + brl(r.precoArr) + '/@ = ' + brl(r.bruto) + ' por cabeça');
    texto.push('Pela arroba do dia: ' + brl(r.merc) + ' por cabeça');
    texto.push(titulo + ' (' + (r.agio >= 0 ? 'ágio' : 'deságio') + ' de ' + nf(Math.abs(r.agio)) + '%)');
    if (lote) texto.push('No lote: ' + brlS(r.dif * q) + ' em relação à arroba do dia');
    if (r.extras) texto.push('Líquido: ' + brl(r.liq) + ' por cabeça' + (lote ? ' (' + brl(r.liq * q) + ' no lote)' : ''));

    var curto2 = (r.agio >= 0 ? 'Ágio ' : 'Deságio ') + nf(Math.abs(r.agio)) + '%';
    if (r.lucro) {
      var L = r.lucro, tp = L.lucro > 0.004 ? 'ganha' : (L.lucro < -0.004 ? 'perde' : 'empate');
      var tt = tp === 'ganha' ? 'Lucro de ' + brl(L.lucro) + ' por cabeça' : (tp === 'perde' ? 'Prejuízo de ' + brl(-L.lucro) + ' por cabeça' : 'Empata: sem lucro nem prejuízo');
      var ss = (lote ? brlS(L.lucro * q) + ' no lote · ' : '') + 'preço mínimo para empatar: ' + brl(L.pminArr) + '/@';
      var cls = L.lucro > 0.004 ? 'pos' : (L.lucro < -0.004 ? 'neg' : '');
      h += '<h3 class="sub">Lucro da venda</h3>' + A.ver(tp, 'Venda − custo do gado', tt, ss);
      h += '<div class="linhas">';
      h += lin('Líquido por cabeça' + (r.f < 1 ? ' (à vista)' : ''), brl(r.liqVista));
      h += lin('Pagou por cabeça', '−' + brl(L.pago));
      if (L.gastos > 0) h += lin('Gastos por cabeça', '−' + brl(L.gastos));
      h += lin('Lucro por cabeça', brlS(L.lucro), 'forte ' + cls);
      if (lote) h += lin('Lucro no lote', brlS(L.lucro * q), 'forte ' + cls);
      h += lin('Sobre o custo', pctS(L.margem));
      h += lin('Preço mínimo para empatar', brl(L.pminArr) + '/@ · ' + brl(L.pminCab) + ' por cabeça');
      h += '</div>';
      texto.push('');
      texto.push(tt + (lote ? ' (' + brlS(L.lucro * q) + ' no lote)' : '') + ', ' + pctS(L.margem) + ' sobre o custo');
      texto.push('Preço mínimo para empatar: ' + brl(L.pminArr) + '/@');
      curto2 += ' · ' + (tp === 'perde' ? 'prejuízo ' + brl(-L.lucro) : 'lucro ' + brl(L.lucro)) + '/cab.';
    } else {
      h += '<p class="nota">Quer saber o lucro dessa venda? Abra <b>Quanto custou esse gado?</b> e preencha quanto pagou e quanto gastou.</p>';
    }
    el.innerHTML = h;
    ultimo.venda = { tipo: tipo, curto: titulo, curto2: curto2, texto: semEspacoDuro(texto.join('\n')) };
  }

  /* ================= barra fixa embaixo (resultado sempre à vista enquanto digita) ================= */
  function atualizarBarra() {
    var aba = A.est.aba, u = ultimo[aba], b = $('barra');
    if (aba === 'pesagem' || !u || resVisivel[aba]) { b.hidden = true; return; }
    b.hidden = false; b.className = 'barra ' + u.tipo;
    $('barra-t').textContent = u.curto; $('barra-s').textContent = u.curto2 || '';
  }
  function calcular() {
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
    document.querySelectorAll('[data-compartilhar]').forEach(function (b) {
      b.addEventListener('click', function () {
        var u = ultimo[b.getAttribute('data-compartilhar')];
        if (!u) { A.toast('Preencha os campos para ter um resultado.'); return; }
        A.compartilharTexto(u.texto);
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
