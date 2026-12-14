/* Tela PASTO (Gustavo, 14/12/2026): lotação e suplementação do lote.
   Lotação: UA (unidade animal) = 450 kg de peso vivo; UA/ha = cabeças × peso médio ÷ 450 ÷ área; com a lotação desejada,
   quantas cabeças cabem e quanta área o lote pede (Contas.lotacao).
   Suplementação: consumo por cabeça por dia (% do peso vivo ou gramas) → kg por dia e no período (30 dias se em branco),
   sacos e custo (Contas.suplementacao). Cabeças e peso médio podem vir da pesagem aberta, com um toque. */
(function () {
  'use strict';
  var A = window.App, $ = A.$, nf = A.nf, nfx = A.nfx, brl = A.brl, lin = A.lin;
  var texto = null; // o que o "Compartilhar" manda

  function duas(principal, detalhe) { return principal + (detalhe ? '<small>' + detalhe + '</small>' : ''); }
  function semEspacoDuro(t) { return t.split(String.fromCharCode(160)).join(' '); }
  function cabTxt(n) { return nfx(n, 1) + (n === 1 ? ' cabeça' : ' cabeças'); }
  function sacosTxt(n) { return Math.abs(n - Math.round(n)) < 1e-9 ? nfx(n, 0) + (Math.round(n) === 1 ? ' saco' : ' sacos') : nf(n, 1) + ' sacos'; }

  /* a pesagem aberta pode preencher cabeças e peso médio com um toque */
  function sugerirPesagem() {
    var el = $('pa-da-pesagem'), r = A.Pesagem && A.Pesagem.resumo ? A.Pesagem.resumo() : null;
    if (!r || !r.cab) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = 'Pesagem aberta: ' + r.cab + ' cab., média de ' + nf(r.mediaKg, 1) + ' kg. <button type="button" class="lnk" id="pa-usar">Usar estes números</button>';
  }
  function usarPesagem() {
    var r = A.Pesagem && A.Pesagem.resumo ? A.Pesagem.resumo() : null;
    if (!r || !r.cab) return;
    A.definir('pa-cab', String(r.cab));
    A.definir('pa-peso', nf(r.mediaKg, 1).replace(/\./g, ''));
    A.toast('Cabeças e peso médio da pesagem aberta.');
  }

  function calcular() {
    var cab = A.num('pa-cab'), peso = A.num('pa-peso'), tx = [], h = '';
    // lotação
    var l = Contas.lotacao({ cab: cab, peso: peso, area: A.num('pa-area'), alvo: A.num('pa-alvo') });
    if (!l.ok) h = A.vazio(l.falta);
    else {
      h += '<div class="linhas">';
      h += lin('Unidades animais', duas(nf(l.ua, 1) + ' UA', nfx(cab, 1) + ' cab. × ' + nfx(peso, 1) + ' kg ÷ 450'), 'forte');
      if (isFinite(l.uaHa)) h += lin('Lotação', duas(nf(l.uaHa, 2) + ' UA/ha', nf(l.cabHa, 2) + ' cab./ha · ' + nf(l.kgHa, 0) + ' kg/ha em ' + nfx(l.area, 2) + ' ha'), 'forte');
      if (l.alvo) {
        if (isFinite(l.cabem)) {
          h += lin('Cabem com ' + nfx(l.alvo, 2) + ' UA/ha', duas(cabTxt(l.cabem),
            l.sobra > 0 ? nfx(l.sobra, 1) + ' a mais no lote' : (l.sobra < 0 ? 'cabem mais ' + nfx(-l.sobra, 1) : 'o lote inteiro')), l.sobra > 0 ? 'neg' : '');
        }
        h += lin('Área para o lote', duas(nf(l.areaPrecisa, 1) + ' ha', 'com ' + nfx(l.alvo, 2) + ' UA/ha'));
      }
      h += '</div>';
      if (!isFinite(l.uaHa)) h += '<p class="nota">Preencha a área para ver a lotação (UA por hectare).</p>';
      h += A.avisos(l.avisos);
      var lt = 'Lotação: ' + nf(l.ua, 1) + ' UA';
      if (isFinite(l.uaHa)) lt += ' em ' + nfx(l.area, 2) + ' ha = ' + nf(l.uaHa, 2) + ' UA/ha (' + nf(l.cabHa, 2) + ' cab./ha)';
      tx.push(lt);
      if (l.alvo) {
        tx.push('Com ' + nfx(l.alvo, 2) + ' UA/ha: ' + (isFinite(l.cabem) ? 'cabem ' + cabTxt(l.cabem) + '; ' : '') + 'o lote pede ' + nf(l.areaPrecisa, 1) + ' ha');
      }
    }
    $('pa-lot-res').innerHTML = h;

    // suplementação
    var un = A.est.un['pa-consUn'] === 'g' ? 'g' : 'pct';
    var s = Contas.suplementacao({ cab: cab, peso: peso, cons: A.num('pa-cons'), consUn: un, dias: A.num('pa-dias'), saco: A.num('pa-saco'), precoSaco: A.num('pa-preco') });
    h = '';
    if (!s.ok) h = A.vazio(s.falta);
    else {
      h += '<div class="linhas">';
      h += lin('Por cabeça por dia', duas(nf(s.gCab, 0) + ' g', isFinite(s.pctPv) ? nfx(s.pctPv, 3) + '% do peso vivo' : ''));
      h += lin('Lote por dia', duas(nf(s.kgDia, 1) + ' kg', isFinite(s.sacosDia) ? nf(s.sacosDia, 1) + ' sacos de ' + nfx(s.saco, 1) + ' kg' : cabTxt(cab)), 'forte');
      h += lin('Em ' + s.dias + ' dias', duas(nf(s.kgPeriodo, 0) + ' kg', isFinite(s.sacos)
        ? sacosTxt(s.sacos) + (Math.abs(s.sacos - Math.round(s.sacos)) < 1e-9 ? '' : ' (' + s.sacosCheios + ' fechados)') + ' de ' + nfx(s.saco, 1) + ' kg'
        : 'preencha o peso do saco para ver os sacos'), 'forte');
      if (isFinite(s.custoPeriodo)) {
        h += lin('Custo em ' + s.dias + ' dias', duas(brl(s.custoPeriodo), brl(s.custoDia) + ' por dia'), 'forte');
        h += lin('Custo por cabeça', duas(brl(s.custoCabDia) + ' por dia', brl(s.custoCabMes) + ' por mês'));
        h += lin('Preço do kg', brl(s.precoKg));
      }
      h += '</div>';
      if (s.diasPadrao) h += '<p class="nota">Período em branco: a conta usa 30 dias.</p>';
      h += A.avisos(s.avisos);
      tx.push('Suplementação: ' + nf(s.gCab, 0) + ' g por cabeça por dia' + (isFinite(s.pctPv) ? ' (' + nfx(s.pctPv, 3) + '% do peso vivo)' : '') + ' = ' + nf(s.kgDia, 1) + ' kg por dia no lote');
      tx.push('Em ' + s.dias + ' dias: ' + nf(s.kgPeriodo, 0) + ' kg' + (isFinite(s.sacos) ? ' = ' + sacosTxt(s.sacos) + ' de ' + nfx(s.saco, 1) + ' kg' : '') +
        (isFinite(s.custoPeriodo) ? ' · ' + brl(s.custoPeriodo) + ' (' + brl(s.custoCabDia) + ' por cabeça por dia)' : ''));
    }
    $('pa-sup-res').innerHTML = h;
    texto = tx.length ? semEspacoDuro(['Calculadora Produção · Pasto', 'Lote: ' + cabTxt(cab) + (peso > 0 ? ', peso médio de ' + nfx(peso, 1) + ' kg' : '')].concat(tx).join('\n')) : null;
  }

  A.ouvir('iniciar', function () {
    $('pa-compartilhar').addEventListener('click', function () {
      if (!texto) { A.toast('Preencha as cabeças e o peso médio para ter um resultado.'); return; }
      A.compartilharTexto(texto);
    });
    $('pa-da-pesagem').addEventListener('click', function (ev) { if (ev.target && ev.target.id === 'pa-usar') usarPesagem(); });
    calcular();
    sugerirPesagem();
  });
  A.ouvir('campos', calcular);
  A.ouvir('aba', function () { if (A.est.aba === 'pasto') sugerirPesagem(); });
  A.Pasto = { calcular: calcular, texto: function () { return texto; } };
})();
