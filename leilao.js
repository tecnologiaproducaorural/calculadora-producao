/* Tela de LEILÃO: referências por categoria, condições (comprando ou vendendo, comissão, parcelas, prazo), faixa de peso da
   categoria (com aviso e botão para trocar), lance cantado x referência, preço limite antes do lance, lotes arrematados com total e PDF.
   As contas ficam em contas.js (Contas.leilao); os campos e as escolhas são salvos por app.js; a lista de lotes, aqui. */
(function () {
  'use strict';
  var A = window.App, $ = A.$, nf = A.nf, brl = A.brl, brlS = A.brlS, pctS = A.pctS, esc = A.esc, lin = A.lin;
  var CH = 'calcProducao.leilao.v1';
  var CATS = [['bezerro', 'Bezerro'], ['bezerra', 'Bezerra'], ['garrote', 'Garrote'], ['novilha', 'Novilha'],
    ['boi', 'Boi'], ['vaca', 'Vaca'], ['touro', 'Touro'], ['matriz', 'Matriz']];
  var NOME = {}; CATS.forEach(function (c) { NOME[c[0]] = c[1]; });
  var UN = { cab: 'por cabeça', parc: 'por parcela', kg: 'por kg', arr: 'por @' };
  var PASSOS = { cab: [10, 20, 50, 100], parc: [1, 2, 5, 10], kg: [0.05, 0.1, 0.25, 0.5], arr: [1, 2, 5, 10] };
  var dados = A.ler(CH, null);
  if (!dados || !Array.isArray(dados.lotes)) dados = { lotes: [] };
  var ultimo = null, pdfAtual = null, passosUn = null;

  function salvar() { if (!A.gravar(CH, dados)) A.toast('Não deu para salvar a lista do leilão (memória cheia?).'); }
  function cat() { return A.est.un['l-cat'] || 'bezerro'; }
  function txtNum(v) { return String(Math.round(v * 100) / 100).replace('.', ','); }
  function ler() {
    var n = A.num, u = A.est.un, c = cat(), b = A.base();
    return {
      A: b.valor, Aun: b.un, papel: u['l-papel'], qtd: n('l-qtd'), peso: n('l-peso'), rend: n('l-rend'),
      lance: n('l-lance'), lanceUn: u['l-lanceUn'], nParc: n('l-nparc'), pag: u['l-pag'],
      dia1: n('l-dia1'), interv: n('l-interv'), juros: n('l-juros'), com: n('l-com'),
      ref: { valor: n('lr-' + c), un: u['lr-' + c + 'Un'] }
    };
  }
  // faixa de peso da categoria (contas.js: FAIXAS), em @ (peso ÷ 30) e kg
  function faixaTxt(f) {
    function arr(kg) { return A.nfx(kg / 30, 1); }
    if (!f.min) return 'até ' + arr(f.max) + ' @ (' + nf(f.max, 0) + ' kg)';
    if (!isFinite(f.max)) return 'acima de ' + arr(f.min) + ' @ (' + nf(f.min, 0) + ' kg)';
    return 'de ' + arr(f.min) + ' a ' + arr(f.max) + ' @ (' + nf(f.min, 0) + ' a ' + nf(f.max, 0) + ' kg)';
  }
  function mostrarFaixa(c, peso) {
    var el = $('l-faixa'), f = Contas.faixaPeso(c);
    if (!f) { el.hidden = true; el.innerHTML = ''; return; }
    var conf = Contas.conferirFaixa(c, peso), h = 'Peso de ' + NOME[c].toLowerCase() + ': ' + faixaTxt(f) + '.';
    el.hidden = false;
    if (conf.ok || !conf.sugestao) { el.className = 'dica'; el.innerHTML = h; return; }
    var s = NOME[conf.sugestao].toLowerCase();
    el.className = 'dica alerta';
    el.innerHTML = h + ' Com ' + nf(peso, 0) + ' kg (' + A.nfx(peso / 30, 1) + ' @), parece ' + s + '. <button type="button" class="lnk" data-trocar-cat="' + conf.sugestao + '">Trocar para ' + s + '</button>';
  }
  function lanceTxt(v, un, n) {
    return brl(v) + ' ' + UN[un] + (un === 'parc' && n ? ' (' + n + 'x)' : '');
  }

  function resumos(e) {
    var feitas = CATS.filter(function (c) { return A.num('lr-' + c[0]) > 0; }).length;
    $('l-ref-resumo').textContent = feitas ? feitas + ' de 8 preenchidas' : 'nenhuma preenchida';
    var partes = [e.papel === 'venda' ? 'vendendo' : 'comprando'];
    if (e.com > 0) partes.push('comissão ' + A.nfx(e.com) + '%');
    partes.push(e.pag === 'parc' ? (e.nParc > 0 ? nf(e.nParc, 0) + ' parcelas' : 'parcelado') : 'à vista');
    $('l-cond-resumo').textContent = partes.join(' · ');
  }

  // botões para subir o lance conforme o leiloeiro canta (e um para voltar o menor passo)
  function passos(e) {
    if (passosUn === e.lanceUn) return;
    passosUn = e.lanceUn;
    var p = PASSOS[e.lanceUn] || PASSOS.cab, rot = function (s) { return s % 1 ? nf(s) : nf(s, 0); };
    $('l-passos').innerHTML = '<button type="button" class="btn sec" data-passo="-' + p[0] + '" aria-label="Diminuir ' + rot(p[0]) + '">−' + rot(p[0]) + '</button>' +
      p.map(function (s) { return '<button type="button" class="btn sec" data-passo="' + s + '" aria-label="Aumentar ' + rot(s) + '">+' + rot(s) + '</button>'; }).join('');
  }

  function mostrar() {
    var e = ler(), r = Contas.leilao(e), el = $('res-leilao'), det = $('res-leilao-det'), compra = e.papel !== 'venda', c = cat();
    $('painel-leilao').classList.toggle('parcelado', e.pag === 'parc');
    $('l-arrematei').textContent = compra ? 'Arrematei' : 'Vendi';
    $('l-lista-tit').textContent = compra ? 'Lotes arrematados' : 'Lotes vendidos';
    resumos(e);
    passos(e);
    mostrarFaixa(c, e.peso);
    ultimo = null; det.innerHTML = '';
    if (!r.ok) { el.innerHTML = A.vazio(r.falta); return; }
    var h = '', un = e.lanceUn, fonte = r.refFonte === 'categoria' ? 'referência ' + NOME[c].toLowerCase() : r.refFonte;
    var masc = r.refFonte === 'valor do animal', pela = (masc ? 'pelo ' : 'pela ') + fonte, da = (masc ? 'do ' : 'da ') + fonte;
    var chip = NOME[c] + ($('l-lote').value.trim() ? ' · lote ' + esc($('l-lote').value.trim()) : '') + (r.q > 1 ? ' · ' + A.cabTxt(r.q) : '');
    // limite: o que dá para dar (compra) ou o mínimo para aceitar (venda), na unidade em que o lance é cantado
    if (isFinite(r.lim) && r.lim > 0) {
      var extra = [];
      if (un !== 'cab') extra.push(brl(r.limCab) + ' por cabeça');
      if (un !== 'kg' && e.peso > 0) extra.push(brl(r.limCab / e.peso) + ' por kg');
      if (un !== 'arr' && isFinite(r.arr)) extra.push(brl(r.limCab / r.arr) + ' por @');
      h += '<div class="lim"><div class="t">' + (compra ? 'Pode ir até ' : 'Não venda abaixo de ') + brl(r.lim) + ' ' + UN[un] + '</div>' +
        '<div class="s">' + (extra.length ? '= ' + extra.join(' · ') + ' · ' : '') + pela + (r.f < 1 ? ', com o prazo' : '') + (e.com > 0 ? ', com a comissão' : '') + '</div></div>';
    } else {
      h += '<div class="aviso">Com essa comissão e esse prazo não dá para calcular o limite. Confira as condições do leilão.</div>';
    }
    if (!r.temLance) {
      el.innerHTML = h + A.ver('empate', chip, 'Aguardando o lance', 'Digite o valor que o leiloeiro cantar.') + A.avisos(r.avisos);
      return;
    }
    // resultado: título curto (uma linha) para bater o olho; a diferença vem embaixo
    var dCab = Math.abs(r.dif), tipo, titulo, sub;
    if (Math.abs(r.pct) < 0.05) { tipo = 'empate'; titulo = 'No limite'; sub = 'Igual ' + (masc ? 'ao ' : 'à ') + fonte + '.'; }
    else {
      tipo = r.compensa ? 'ganha' : 'perde';
      titulo = r.compensa ? 'Compensa' : (compra ? 'Passou do limite' : 'Abaixo do mínimo');
      sub = brl(dCab) + ' por cabeça ' + (r.dif < 0 ? 'abaixo' : 'acima') + ' ' + da + ' (' + nf(Math.abs(r.pct)) + '%)' +
        (r.q > 1 ? ' · ' + brl(dCab * r.q) + ' no lote' : '');
    }
    el.innerHTML = h + A.ver(tipo, chip, titulo, sub) + A.avisos(r.avisos);
    h = '<div class="linhas">';
    h += lin('Lance', lanceTxt(e.lance, un, r.n));
    if (un !== 'cab') h += lin('Valor por cabeça', brl(r.cabNominal));
    if (r.f < 1) h += lin('À vista equivalente', brl(r.vistaCab) + ' por cabeça');
    if (r.comCab > 0) h += lin('Comissão (' + A.nfx(e.com) + '%)', (compra ? '+' : '−') + brl(r.comCab));
    h += lin(compra ? 'Custo final por cabeça' : 'Líquido por cabeça', brl(r.efetivoCab), 'forte');
    if (isFinite(r.efetivoKg)) h += lin('Por kg', brl(r.efetivoKg));
    if (isFinite(r.efetivoArr)) h += lin('Por @', brl(r.efetivoArr));
    h += lin('Referência por cabeça', brl(r.refCab));
    if (r.refFonte === 'categoria' && isFinite(r.agioBoi)) h += lin('Ágio sobre a arroba do dia', pctS(r.agioBoi));
    if (r.q > 1) {
      h += lin((compra ? 'Custo do lote' : 'Líquido do lote') + ' (' + A.cabTxt(r.q) + ')', brl(r.totalEfetivo), 'forte');
      h += lin('Lote pela referência', brl(r.totalRef));
    }
    h += '</div>';
    det.innerHTML = '<h3 class="sub">Conta do lance</h3>' + h;
    ultimo = { e: e, r: r, c: c };
  }

  /* ---------- lotes arrematados ---------- */
  function totais() {
    var t = { lotes: 0, cab: 0, efetivo: 0, nominal: 0, ref: 0, arr: 0, temArr: true };
    dados.lotes.forEach(function (l) {
      t.lotes++; t.cab += l.qtd; t.efetivo += l.totalEfetivo; t.nominal += l.totalNominal; t.ref += l.totalRef;
      if (isFinite(l.arr) && l.arr > 0) t.arr += l.arr * l.qtd; else t.temArr = false;
    });
    return t;
  }
  function renderLista() {
    var card = $('l-lista-card');
    if (!dados.lotes.length) { card.hidden = true; return; }
    card.hidden = false;
    var compra = (dados.lotes[0].papel || 'compra') !== 'venda', t = totais();
    var h = '<div class="linhas">';
    h += lin('Lotes', String(t.lotes), 'forte');
    h += lin('Cabeças', nf(t.cab, 0));
    h += lin(compra ? 'Total (custo final)' : 'Total (líquido)', brl(t.efetivo), 'forte');
    if (Math.abs(t.nominal - t.efetivo) > 0.004) h += lin('Total dos lances', brl(t.nominal));
    h += lin('Média por cabeça', brl(t.efetivo / t.cab));
    if (t.temArr && t.arr > 0) h += lin('Média por @', brl(t.efetivo / t.arr));
    var dif = t.efetivo - t.ref, bom = compra ? dif <= 0 : dif >= 0;
    h += lin('Diferença para as referências', brlS(dif) + ' (' + pctS((t.efetivo / t.ref - 1) * 100) + ')', bom ? 'pos' : 'neg');
    h += '</div>';
    $('l-resumo').innerHTML = h;
    $('l-lista').innerHTML = dados.lotes.slice().reverse().map(function (l) {
      var bomL = compra ? l.pct <= 0.05 : l.pct >= -0.05;
      return '<div class="lote-ar"><div class="d"><b>' + (l.lote ? 'Lote ' + esc(l.lote) + ' · ' : '') + NOME[l.cat] + '</b>' +
        A.cabTxt(l.qtd) + (l.peso > 0 ? ' · ' + nf(l.peso, 0) + ' kg' : '') + ' · ' + lanceTxt(l.lance, l.lanceUn, l.n) +
        ' <button type="button" class="lnk" data-lapagar="' + l.id + '">apagar</button></div>' +
        '<div class="v">' + brl(l.totalEfetivo) + '<small class="' + (bomL ? 'pos' : 'neg') + '">' + pctS(l.pct) + ' da ref.</small></div></div>';
    }).join('');
  }
  function arrematar() {
    if (!ultimo || !ultimo.r.temLance) { A.toast('Digite o lance antes.'); return; }
    var e = ultimo.e, r = ultimo.r;
    if (dados.lotes.length && (dados.lotes[0].papel || 'compra') !== e.papel) {
      A.toast('A lista é de ' + (dados.lotes[0].papel === 'venda' ? 'vendas' : 'compras') + '. Para mudar, comece um novo leilão.');
      return;
    }
    dados.lotes.push({
      id: 'lt' + Date.now(), t: Date.now(), papel: e.papel, lote: $('l-lote').value.trim(), cat: ultimo.c, qtd: r.q,
      peso: e.peso > 0 ? e.peso : null, arr: isFinite(r.arr) ? r.arr : null, lance: e.lance, lanceUn: e.lanceUn, n: r.n || null,
      cabNominal: r.cabNominal, efetivoCab: r.efetivoCab, refCab: r.refCab, refFonte: r.refFonte, pct: r.pct,
      totalNominal: r.totalNominal, totalEfetivo: r.totalEfetivo, totalRef: r.totalRef
    });
    salvar(); renderLista();
    A.toast((e.papel === 'venda' ? 'Venda' : 'Compra') + ' guardada: ' + NOME[ultimo.c] + ', ' + A.cabTxt(r.q) + ', ' + brl(r.totalEfetivo) + '.');
    limparLote();
  }
  // limpa o lote para o próximo; se o nº do lote for número, já sugere o seguinte
  function limparLote() {
    var m = /^(\d{1,6})$/.exec($('l-lote').value.trim());
    A.definir('l-lote', m ? String(+m[1] + 1) : '');
    ['l-qtd', 'l-peso', 'l-lance'].forEach(function (id) { A.definir(id, ''); });
    $('l-pdf-box').hidden = true; pdfAtual = null;
    var alvo = m ? $('l-qtd') : $('l-lote');
    try { alvo.focus({ preventScroll: true }); } catch (err) { alvo.focus(); }
  }

  /* ---------- PDF ---------- */
  function baixar() {
    if (!pdfAtual) return;
    var url = URL.createObjectURL(pdfAtual.blob), a = document.createElement('a');
    a.href = url; a.download = pdfAtual.nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  function compartilhar() {
    if (!pdfAtual) return;
    var arq;
    try { arq = new File([pdfAtual.blob], pdfAtual.nome, { type: 'application/pdf' }); } catch (err) { arq = null; }
    if (arq && navigator.canShare && navigator.canShare({ files: [arq] })) {
      navigator.share({ files: [arq], title: pdfAtual.nome }).catch(function (err) { if (err && err.name !== 'AbortError') baixar(); });
    } else { A.toast('Este aparelho não compartilha arquivos daqui. Baixe o PDF e envie pelo WhatsApp.'); baixar(); }
  }
  function gerarPdf() {
    if (!dados.lotes.length) return;
    var b = $('l-pdf'), orig = b.textContent, e = ler();
    b.disabled = true; b.textContent = 'Gerando PDF…';
    A.PDF.gerarLeilao({
      nome: $('l-nome').value.trim(), data: A.hoje(), papel: dados.lotes[0].papel || 'compra', lotes: dados.lotes, totais: totais(),
      cond: { com: e.com, pag: e.pag, nParc: e.nParc, dia1: e.dia1, interv: e.interv, juros: e.juros, rend: e.rend },
      nomesCat: NOME, unidades: UN
    }).then(function (res) {
      pdfAtual = res; $('l-pdf-txt').textContent = 'PDF pronto: ' + res.nome + '.'; $('l-pdf-box').hidden = false;
      $('l-pdf-box').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, function (err) { A.toast('Não deu para gerar o PDF: ' + (err && err.message ? err.message : err)); })
      .then(function () { b.disabled = false; b.textContent = orig; });
  }

  /* ---------- ligações ---------- */
  A.ouvir('iniciar', function () {
    $('l-arrematei').addEventListener('click', arrematar);
    $('l-proximo').addEventListener('click', function () { limparLote(); A.toast('Pronto para o próximo lote.'); });
    $('l-pdf').addEventListener('click', gerarPdf);
    $('l-baixar').addEventListener('click', baixar);
    $('l-compartilhar').addEventListener('click', compartilhar);
    $('l-novo').addEventListener('click', function () {
      A.doisToques('l-novo', this, 'Apagar a lista?', function () {
        dados = { lotes: [] }; salvar(); pdfAtual = null; $('l-pdf-box').hidden = true; renderLista(); A.toast('Lista do leilão apagada. Referências e condições continuam.');
      });
    });
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('button') : null;
      if (!b) return;
      var tc = b.getAttribute('data-trocar-cat');
      if (tc) { A.definirUn('l-cat', tc); return; }
      var passo = b.getAttribute('data-passo');
      if (passo) {
        var atual = A.num('l-lance'), novo = (atual > 0 ? atual : 0) + Number(passo);
        A.definir('l-lance', novo > 0 ? txtNum(novo) : '');
        return;
      }
      var id = b.getAttribute('data-lapagar');
      if (id) {
        A.doisToques('lap-' + id, b, 'confirmar', function () {
          dados.lotes = dados.lotes.filter(function (l) { return l.id !== id; }); salvar(); renderLista(); A.toast('Lote apagado da lista.');
        });
      }
    });
    mostrar();
    renderLista();
  });
  A.ouvir('campos', mostrar);
  A.ouvir('aba', function () { if (A.est.aba === 'leilao' && A.PDF) A.PDF.preparar().catch(function () {}); });
  A.Leilao = { mostrar: mostrar, dados: function () { return dados; } };
})();
