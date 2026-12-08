/* Telas de COMPRA e VENDA: lê os campos, chama as contas (contas.js) e mostra o resultado. */
(function () {
  'use strict';
  var A = window.App, $ = A.$, nf = A.nf, brl = A.brl, brlS = A.brlS, pctS = A.pctS, lin = A.lin;
  var ultimo = { compra: null, venda: null };
  var resVisivel = { compra: false, venda: false };
  var NOMES = { bezerro: 'Bezerro', bezerra: 'Bezerra', garrote: 'Garrote', novilha: 'Novilha', boi: 'Boi', vaca: 'Vaca', touro: 'Touro', matriz: 'Matriz' };

  /* "Comparar com": '@ do dia' ou uma categoria (usa as Referências por categoria, as mesmas do leilão) */
  function refDe(chave) {
    var c = A.est.un[chave];
    if (!NOMES[c]) return null;
    return { cat: c, valor: A.num('lr-' + c), un: A.est.un['lr-' + c + 'Un'] };
  }
  // valor principal e, embaixo, o detalhe em letra menor (não quebra a linha no celular)
  function duas(principal, detalhe) { return principal + (detalhe ? '<small>' + detalhe + '</small>' : ''); }
  function notaSemRef(cat) {
    return '<p class="nota">' + NOMES[cat] + ' sem referência do dia: comparado com a arroba do dia. Preencha em <b>Referências</b> (no alto).</p>';
  }

  function lerCompra() {
    var n = A.num, u = A.est.un;
    return {
      A: n('arrobaDia'), qtd: n('c-qtd'), peso: n('c-peso'), pesoUn: u['c-pesoUn'], rend: n('c-rend'),
      preco: n('c-preco'), precoUn: u['c-precoUn'], frete: n('c-frete'), com: n('c-com'), prazo: n('c-prazo'), juros: n('c-juros'), ref: refDe('c-ref'),
      proj: { peso: n('p-peso'), pesoUn: u['p-pesoUn'], rend: n('p-rend'), arroba: n('p-arroba'), tempo: n('p-tempo'), tempoUn: u['p-tempoUn'], custo: n('p-custo'), desc: n('p-desc'), mort: n('p-mort') }
    };
  }
  function lerVenda() {
    var n = A.num, u = A.est.un;
    return {
      A: n('arrobaDia'), qtd: n('v-qtd'), peso: n('v-peso'), pesoUn: u['v-pesoUn'], rend: n('v-rend'),
      preco: n('v-preco'), precoUn: u['v-precoUn'], desc: n('v-desc'), com: n('v-com'), frete: n('v-frete'),
      prazo: n('v-prazo'), juros: n('v-juros'), pago: n('v-pago'), gastos: n('v-gastos'), ref: refDe('v-ref')
    };
  }
  function pesoTxt(r) { return nf(r.arr) + ' @' + (isFinite(r.kg) ? ' · ' + nf(r.kg, 0) + ' kg vivo' : ''); }
  function tempoTxt(p) { return nf(p.tempo, Math.round(p.tempo) === p.tempo ? 0 : 1) + (p.tempoUn === 'dia' ? ' dias' : (p.tempo === 1 ? ' mês' : ' meses')); }
  function semEspacoDuro(t) { return t.replace(/ /g, ' '); }

  /* ================= COMPRA ================= */
  function mostrarCompra() {
    var e = lerCompra(), r = Contas.compra(e), el = $('res-compra');
    if (!r.ok) {
      el.innerHTML = A.vazio(r.falta); ultimo.compra = null;
      $('res-proj').innerHTML = '<p class="nota">Preencha os dados da compra (acima) para ver a projeção.</p>';
      return;
    }
    var q = r.q, lote = q > 1, h = '', tipo, titulo, sub, texto = [], cat = e.ref && e.ref.cat, temAgio = isFinite(r.agio);
    // com referência da categoria, o veredito é contra ela; sem, contra a arroba do dia
    var base = r.usaRef ? 'referência ' + NOMES[cat].toLowerCase() : 'arroba do dia';
    var dif = r.usaRef ? r.difRef : r.dif, pct = r.usaRef ? r.pctRef : r.agio;
    if (Math.abs(pct) < 0.005) { tipo = 'empate'; titulo = r.usaRef ? 'No valor da referência' : 'No valor da arroba do dia'; sub = r.usaRef ? 'Igual à ' + base + '.' : 'Sem ágio nem deságio.'; }
    else if (dif > 0) { tipo = 'perde'; titulo = 'Perdendo ' + brl(dif) + ' por cabeça'; sub = (r.usaRef ? nf(pct) + '% acima da ' + base : 'Ágio de ' + nf(pct) + '% sobre a arroba do dia') + (lote ? ' · ' + brl(dif * q) + ' no lote' : ''); }
    else { tipo = 'ganha'; titulo = 'Ganhando ' + brl(-dif) + ' por cabeça'; sub = (r.usaRef ? nf(-pct) + '% abaixo da ' + base : 'Deságio de ' + nf(-pct) + '%: abaixo da arroba do dia') + (lote ? ' · ' + brl(-dif * q) + ' no lote' : ''); }
    h += A.ver(tipo, 'Comparado à ' + base, titulo, sub);
    if (cat && !r.usaRef) h += notaSemRef(cat);
    // só o essencial: a diferença por cabeça e no lote já está no título
    h += '<div class="linhas">';
    h += lin('Preço', duas(brl(r.precoCab) + '/cab', brl(r.precoArr) + '/@'));
    if (r.f < 1) h += lin('À vista equivalente', brl(r.vistaCab) + '/cab');
    if (r.usaRef) {
      h += lin('Referência ' + NOMES[cat].toLowerCase(), duas(brl(r.refCab) + '/cab', isFinite(r.refArr) ? brl(r.refArr) + '/@' : ''));
      if (temAgio) h += lin(r.agio >= 0 ? 'Ágio da reposição' : 'Deságio', duas(pctS(r.agio), 'sobre a @ do dia'));
    } else {
      h += lin('Pela arroba do dia', duas(brl(r.mercCab) + '/cab', brl(e.A) + '/@'));
    }
    h += lin('Peso', pesoTxt(r));
    if (r.extras) {
      h += lin('Custo final (frete e comissão)', duas(brl(r.custoCab) + '/cab', brl(r.custoArr) + '/@'), 'forte');
      if (isFinite(r.agioFinal)) h += lin('Ágio com frete e comissão', pctS(r.agioFinal));
    }
    if (lote) h += lin((r.extras ? 'Custo do lote' : 'Total do lote') + ' (' + A.cabTxt(q) + ')', brl((r.extras ? r.custoCab : r.precoCab) * q), 'forte');
    h += '</div>';
    h += A.avisos(r.avisos);

    texto.push('Calculadora Produção · Compra');
    if (r.usaRef) texto.push('Referência ' + NOMES[cat].toLowerCase() + ': ' + brl(r.refCab) + ' por cabeça');
    if (isFinite(e.A)) texto.push('Arroba do dia: ' + brl(e.A));
    texto.push(A.cabTxt(q) + ' · ' + pesoTxt(r));
    texto.push('Preço: ' + brl(r.precoCab) + ' por cabeça (' + brl(r.precoArr) + '/@)');
    if (r.usaRef) {
      texto.push(titulo + ' (' + nf(Math.abs(pct)) + '% ' + (dif > 0 ? 'acima' : 'abaixo') + ' da ' + base + ')');
      if (temAgio) texto.push((r.agio >= 0 ? 'Ágio da reposição: ' : 'Deságio: ') + nf(Math.abs(r.agio)) + '% sobre a arroba do dia');
    } else {
      texto.push('Pela arroba do dia: ' + brl(r.mercCab) + ' por cabeça');
      texto.push(titulo + ' (' + (r.agio >= 0 ? 'ágio' : 'deságio') + ' de ' + nf(Math.abs(r.agio)) + '%)');
    }
    if (lote) texto.push('No lote: ' + brlS(dif * q) + ' em relação à ' + base);
    if (r.extras) texto.push('Custo final com frete e comissão: ' + brl(r.custoCab) + ' por cabeça (' + brl(r.custoArr) + '/@)');

    var curto2 = temAgio ? (r.agio >= 0 ? (r.usaRef ? 'Ágio da reposição ' : 'Ágio ') : 'Deságio ') + nf(Math.abs(r.agio)) + '%' : 'Comparado à ' + base;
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
    } else if (!r.usaRef && r.agio > 0) {
      h += '<p class="nota">Na reposição, ágio sobre o boi gordo é normal: em <b>Comparar com</b>, escolha a categoria.</p>';
    }
    $('res-proj').innerHTML = hp || '<p class="nota">Preencha o peso na venda, o tempo e o custo por cabeça para ver se a compra dá lucro.</p>';
    el.innerHTML = h;
    ultimo.compra = { tipo: tipo, curto: titulo, curto2: curto2, texto: semEspacoDuro(texto.join('\n')) };
  }

  /* ================= VENDA ================= */
  function mostrarVenda() {
    var e = lerVenda(), r = Contas.venda(e), el = $('res-venda');
    if (!r.ok) {
      el.innerHTML = A.vazio(r.falta); ultimo.venda = null;
      $('res-lucro').innerHTML = '<p class="nota">Preencha os dados da venda (acima) para ver o lucro.</p>';
      return;
    }
    var q = r.q, lote = q > 1, h = '', tipo, titulo, sub, texto = [], cat = e.ref && e.ref.cat, temAgio = isFinite(r.agio);
    var base = r.usaRef ? 'referência ' + NOMES[cat].toLowerCase() : 'arroba do dia';
    var dif = r.usaRef ? r.difRef : r.dif, pct = r.usaRef ? r.pctRef : r.agio;
    if (Math.abs(pct) < 0.005) { tipo = 'empate'; titulo = r.usaRef ? 'No valor da referência' : 'No valor da arroba do dia'; sub = r.usaRef ? 'Igual à ' + base + '.' : 'Sem ágio nem deságio.'; }
    else if (dif > 0) { tipo = 'ganha'; titulo = 'Ganhando ' + brl(dif) + ' por cabeça'; sub = (r.usaRef ? nf(pct) + '% acima da ' + base : 'Ágio de ' + nf(pct) + '% sobre a arroba do dia') + (lote ? ' · ' + brl(dif * q) + ' no lote' : ''); }
    else { tipo = 'perde'; titulo = 'Perdendo ' + brl(-dif) + ' por cabeça'; sub = (r.usaRef ? nf(-pct) + '% abaixo da ' + base : 'Deságio de ' + nf(-pct) + '%: abaixo da arroba do dia') + (lote ? ' · ' + brl(-dif * q) + ' no lote' : ''); }
    h += A.ver(tipo, 'Comparado à ' + base, titulo, sub);
    if (cat && !r.usaRef) h += notaSemRef(cat);
    h += '<div class="linhas">';
    h += lin('Preço', duas(brl(r.bruto) + '/cab', brl(r.precoArr) + '/@'));
    if (r.f < 1) h += lin('À vista equivalente', brl(r.vista) + '/cab');
    if (r.usaRef) {
      h += lin('Referência ' + NOMES[cat].toLowerCase(), duas(brl(r.refCab) + '/cab', isFinite(r.refArr) ? brl(r.refArr) + '/@' : ''));
      if (temAgio) h += lin(r.agio >= 0 ? 'Ágio' : 'Deságio', duas(pctS(r.agio), 'sobre a @ do dia'));
    } else {
      h += lin('Pela arroba do dia', duas(brl(r.merc) + '/cab', brl(e.A) + '/@'));
    }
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
    if (r.usaRef) texto.push('Referência ' + NOMES[cat].toLowerCase() + ': ' + brl(r.refCab) + ' por cabeça');
    if (isFinite(e.A)) texto.push('Arroba do dia: ' + brl(e.A));
    texto.push(A.cabTxt(q) + ' · ' + pesoTxt(r));
    texto.push('Oferta: ' + brl(r.precoArr) + '/@ = ' + brl(r.bruto) + ' por cabeça');
    if (r.usaRef) {
      texto.push(titulo + ' (' + nf(Math.abs(pct)) + '% ' + (dif > 0 ? 'acima' : 'abaixo') + ' da ' + base + ')');
      if (temAgio) texto.push((r.agio >= 0 ? 'Ágio: ' : 'Deságio: ') + nf(Math.abs(r.agio)) + '% sobre a arroba do dia');
    } else {
      texto.push('Pela arroba do dia: ' + brl(r.merc) + ' por cabeça');
      texto.push(titulo + ' (' + (r.agio >= 0 ? 'ágio' : 'deságio') + ' de ' + nf(Math.abs(r.agio)) + '%)');
    }
    if (lote) texto.push('No lote: ' + brlS(dif * q) + ' em relação à ' + base);
    if (r.extras) texto.push('Líquido: ' + brl(r.liq) + ' por cabeça' + (lote ? ' (' + brl(r.liq * q) + ' no lote)' : ''));

    var curto2 = temAgio ? (r.agio >= 0 ? 'Ágio ' : 'Deságio ') + nf(Math.abs(r.agio)) + '%' : 'Comparado à ' + base;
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
