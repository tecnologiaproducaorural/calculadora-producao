/* Tela de PESAGEM: lote, brinco, peso e observação; contagem e médias por lote; valor com a arroba do dia;
   finalizar gera o PDF (pdf.js). Mesmas contas da planilha "Pesagem_Embarque" (aba Resumo). Tudo fica salvo no celular;
   a pesagem finalizada vai sozinha para o Drive da Produção (envio.js). */
(function () {
  'use strict';
  var A = window.App, $ = A.$, nf = A.nf, brl = A.brl, esc = A.esc;
  var CH_ATUAL = 'calcProducao.pesagem.v1', CH_HIST = 'calcProducao.historico.v1', MAX_HIST = 60;
  var LIMITE_HIST = 1500000;   // tamanho máximo do histórico (caracteres): o Chrome guarda uns 5 milhões, o iPhone pode guardar menos
  var NA_LISTA = 30;           // a lista mostra os últimos 30 animais (busca e "mostrar todos" acham os outros)
  var mostrarTodos = false;
  var CAMPOS = ['fazenda', 'data', 'rend', 'tecnico', 'balanca', 'destino'];

  function nova(base) {
    return {
      id: 'pz' + Date.now(), fazenda: base ? base.fazenda : '', data: A.hoje(), rend: base ? base.rend : '50',
      tecnico: base ? base.tecnico : '', balanca: base ? base.balanca : '', destino: base ? base.destino : '',
      horaIni: '', horaFim: '', animais: [], finalizada: false, finalizadaEm: null, arroba: null,
      rascunho: { lote: '', brinco: '', peso: '', obs: '' }
    };
  }
  function valida(p) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.animais)) return null;
    p.rascunho = p.rascunho || { lote: '', brinco: '', peso: '', obs: '' };
    CAMPOS.forEach(function (k) { if (p[k] == null) p[k] = k === 'rend' ? '50' : ''; });
    p.animais = p.animais.filter(function (a) { return a && typeof a.peso === 'number' && a.peso > 0; });
    p.animais.forEach(function (a, i) { a.n = i + 1; a.lote = a.lote || ''; a.brinco = a.brinco || ''; a.obs = a.obs || ''; });
    return p;
  }
  var pz = valida(A.ler(CH_ATUAL, null)) || nova();
  var hist = (A.ler(CH_HIST, []) || []).map(valida).filter(Boolean);
  var pendente = null, ultimoAdd = null, editando = null, pdfAtual = null, avisouGravar = false;

  function salvarPz() {
    var ok = A.gravar(CH_ATUAL, pz);
    if (!ok && !avisouGravar) { avisouGravar = true; A.toast('Atenção: não deu para salvar a pesagem neste aparelho (memória cheia?). Finalize e baixe o PDF.'); }
  }
  function salvarHist() {
    if (!A.gravar(CH_HIST, hist)) A.toast('Não deu para guardar no histórico (memória cheia?). Apague pesagens antigas.');
    A.avisar('historico-mudou');
  }
  function rend() { return Contas.lerNumero(pz.rend); }
  function resumo(p) { p = p || pz; return Contas.resumoPesagem(p.animais, Contas.lerNumero(p.rend), p === pz ? A.arroba() : (p.arroba || NaN)); }
  function arrDe(kg) { var r = rend(); return r > 0 && r < 100 ? kg * r / 100 / 15 : NaN; }
  function msg(tipo, html) { $('pz-msg').innerHTML = tipo ? '<span class="' + tipo + '">' + html + '</span>' : html; }
  function focoPeso() { var el = $('pz-peso'); try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }

  function marcarAlterada() {
    if (pz.finalizada) {
      pz.finalizada = false; pz.horaFim = '';
      $('pz-pdf').hidden = true; pdfAtual = null;
      A.toast('Pesagem alterada depois de finalizada: finalize de novo para atualizar o PDF.');
    }
  }

  /* ---------- campos da tela ---------- */
  function aplicarCampos() {
    CAMPOS.forEach(function (k) { var el = $('pz-' + k); if (el) el.value = pz[k] || ''; });
    ['lote', 'brinco', 'peso', 'obs'].forEach(function (k) { $('pz-' + k).value = pz.rascunho[k] || ''; });
    $('d-pz-dados').open = !pz.animais.length || !pz.fazenda;
  }

  /* ---------- adicionar animal ---------- */
  function adicionar() {
    var peso = Contas.lerNumero($('pz-peso').value);
    var lote = $('pz-lote').value.trim(), brinco = $('pz-brinco').value.trim(), obs = $('pz-obs').value.trim();
    if (!(peso > 0)) { msg('err', 'Digite o peso em kg.'); focoPeso(); return; }
    var alertas = [];
    if (peso < 30 || peso > 1300) alertas.push(nf(peso, 1) + ' kg está fora do comum');
    if (brinco) {
      var dup = pz.animais.filter(function (a) { return a.brinco && a.brinco.toUpperCase() === brinco.toUpperCase(); })[0];
      if (dup) alertas.push('o brinco ' + esc(brinco) + ' já foi pesado (nº ' + dup.n + ')');
    }
    var assinatura = peso + '|' + brinco.toUpperCase();
    if (alertas.length && pendente !== assinatura) {
      pendente = assinatura;
      msg('err', 'Confira: ' + alertas.join(' e ') + '. Toque em <b>Adicionar</b> de novo para confirmar.');
      focoPeso(); return;
    }
    pendente = null;
    marcarAlterada();
    if (!pz.horaIni) pz.horaIni = A.hora();
    var an = { n: pz.animais.length + 1, lote: lote, brinco: brinco, peso: peso, obs: obs, t: Date.now() };
    pz.animais.push(an);
    pz.rascunho = { lote: lote, brinco: '', peso: '', obs: '' };
    $('pz-peso').value = ''; $('pz-brinco').value = ''; $('pz-obs').value = '';
    salvarPz();
    ultimoAdd = an.t;
    render();
    msg('', '<span class="ok">Nº ' + an.n + ' adicionado: ' + (lote ? 'lote ' + esc(lote) + ' · ' : '') + nf(peso, 1) + ' kg' +
      (isFinite(arrDe(peso)) ? ' (' + nf(arrDe(peso)) + ' @)' : '') + '</span><button type="button" id="pz-desfazer">Desfazer</button>');
    if (navigator.vibrate) { try { navigator.vibrate(30); } catch (e) { /* sem vibração */ } }
    focoPeso();
  }
  function desfazer() {
    var ult = pz.animais[pz.animais.length - 1];
    if (!ult || ult.t !== ultimoAdd) { msg('err', 'Só dá para desfazer o último animal adicionado. Para outro, toque nele na lista.'); return; }
    pz.animais.pop(); ultimoAdd = null;
    marcarAlterada();
    $('pz-lote').value = ult.lote; $('pz-brinco').value = ult.brinco; $('pz-peso').value = nf(ult.peso, ult.peso % 1 ? 1 : 0).replace(/\./g, ''); $('pz-obs').value = ult.obs;
    pz.rascunho = { lote: ult.lote, brinco: ult.brinco, peso: $('pz-peso').value, obs: ult.obs };
    salvarPz(); render();
    msg('', '<span class="ok">Nº ' + ult.n + ' desfeito. Os dados voltaram para os campos para você corrigir.</span>');
    focoPeso();
  }

  /* ---------- mostrar ---------- */
  function render() {
    var r = resumo(), lots = r.lotes;
    // dados
    var partes = [pz.fazenda, A.dataBR(pz.data), pz.tecnico].filter(Boolean);
    $('pz-dados-resumo').textContent = partes.length ? partes.join(' · ') : 'fazenda, data, técnico…';
    $('pz-horas').textContent = 'Início: ' + (pz.horaIni || '—') + ' · Fim: ' + (pz.horaFim || '—') + ' (preenchidos sozinhos: no primeiro animal e ao finalizar)';
    // contadores
    var loteAtual = Contas.chaveLote($('pz-lote').value), c = '';
    var la = lots.filter(function (l) { return l.chave === loteAtual; })[0];
    if (loteAtual) c += '<div class="cont lote">Lote ' + esc($('pz-lote').value.trim()) + '<b>' + (la ? la.cab : 0) + ' cab.</b>' + (la ? 'média ' + nf(la.mediaKg, 1) + ' kg' : 'nenhum ainda') + '</div>';
    c += '<div class="cont">Total<b>' + r.cab + ' cab.</b>' + (r.cab ? 'média ' + nf(r.mediaKg, 1) + ' kg' : 'nenhum ainda') + '</div>';
    $('pz-cont').innerHTML = c;
    // resumo
    var h = '<h3>Resumo</h3>';
    if (!r.cab) h += '<p class="vazio">Nenhum animal pesado ainda. Digite o peso e toque em Adicionar.</p>';
    else {
      h += '<div class="linhas">';
      h += A.lin('Cabeças pesadas', String(r.cab), 'forte');
      h += A.lin('Peso total', nf(r.kgTot, 1) + ' kg · ' + nf(r.arrTot) + ' @');
      h += A.lin('Média por cabeça', nf(r.mediaKg, 1) + ' kg · ' + nf(r.mediaArr) + ' @', 'forte');
      h += A.lin('Mais leve · mais pesado', nf(r.min, 1) + ' kg · ' + nf(r.max, 1) + ' kg');
      h += A.lin('Rendimento usado', isFinite(r.rend) ? nf(r.rend, 1) + '%' : 'preencha nos dados');
      if (isFinite(r.arroba)) {
        h += A.lin('Arroba do dia', brl(r.arroba));
        h += A.lin('Equivale por kg vivo', brl(r.precoKg));
        h += A.lin('Valor total', brl(r.valorTot), 'forte');
        h += A.lin('Valor médio por cabeça', brl(r.valorCab));
      }
      h += '</div>';
      if (!isFinite(r.arroba)) h += '<p class="nota">Preencha a arroba do dia (no alto) para ver o valor do gado pesado.</p>';
      if (lots.length > 1 || (lots[0] && lots[0].chave)) {
        h += '<h3 class="sub">Por lote</h3><div class="linhas">';
        lots.forEach(function (l) {
          h += '<div class="lin lote"><span><b>' + (l.chave ? 'Lote ' + esc(l.lote) : 'Sem lote') + '</b> · ' + l.cab + ' cab.' +
            '<small>total ' + nf(l.kgTot, 1) + ' kg' + (isFinite(r.arroba) ? ' · ' + brl(l.valor) : '') + '</small></span>' +
            '<b>' + nf(l.mediaKg, 1) + ' kg<small>média · ' + nf(l.mediaArr) + ' @</small></b></div>';
        });
        h += '</div>';
      }
      h += '<div class="acoes mais"><button type="button" class="btn sec" id="pz-venda">Levar média para a Venda</button></div>';
    }
    $('pz-resumo').innerHTML = h;
    $('pz-lista-tit').textContent = 'Animais pesados' + (r.cab ? ' (' + r.cab + ')' : '');
    renderLista();
    $('pz-finalizar').disabled = !r.cab;
  }
  /* Lista: os últimos 30 (rápido mesmo com 1.000 animais); a busca procura nº, brinco, lote ou observação em todos. */
  function renderLista() {
    var q = ($('pz-busca').value || '').trim().toUpperCase(), todos = pz.animais, mostra, L = '';
    $('pz-busca').parentNode.hidden = todos.length < 10 && !q;
    if (q) {
      mostra = todos.filter(function (a) {
        return String(a.n) === q || (a.brinco && a.brinco.toUpperCase().indexOf(q) >= 0) || (a.obs && a.obs.toUpperCase().indexOf(q) >= 0) || Contas.chaveLote(a.lote) === q;
      });
    } else mostra = mostrarTodos ? todos : todos.slice(-NA_LISTA);
    for (var i = mostra.length - 1; i >= 0; i--) {
      var a = mostra[i], det = [a.lote ? 'lote ' + esc(a.lote) : 'sem lote', a.brinco ? 'brinco ' + esc(a.brinco) : '', a.obs ? esc(a.obs) : ''].filter(Boolean).join(' · ');
      L += '<button type="button" class="animal" data-n="' + a.n + '"><span class="n">' + a.n + '</span><span class="d">' + det + '<small>toque para corrigir ou apagar</small></span><span class="p">' + nf(a.peso, 1) + ' kg<small>' + nf(arrDe(a.peso)) + ' @</small></span></button>';
      if (editando === a.n) L += editor(a);
    }
    if (q && !mostra.length) L = '<p class="vazio">Nenhum animal com "' + esc($('pz-busca').value.trim()) + '".</p>';
    else if (!q && todos.length > NA_LISTA) {
      L += '<button type="button" class="btn sec peq mostrar" id="pz-mostrar">' + (mostrarTodos ? 'Mostrar só os últimos ' + NA_LISTA : 'Mostrar todos os ' + todos.length + ' animais') + '</button>';
    }
    $('pz-lista').innerHTML = L || '<p class="vazio">A lista aparece aqui conforme você pesa.</p>';
  }
  function editor(a) {
    return '<div class="editar" id="pz-ed"><div class="grade">' +
      '<div class="f"><label for="ed-lote">Lote</label><div class="campo"><input id="ed-lote" data-pzr="ed" value="' + esc(a.lote) + '" autocomplete="off"></div></div>' +
      '<div class="f"><label for="ed-brinco">Brinco / ID</label><div class="campo"><input id="ed-brinco" data-pzr="ed" value="' + esc(a.brinco) + '" autocomplete="off"></div></div>' +
      '<div class="f"><label for="ed-peso">Peso (kg)</label><div class="campo"><input id="ed-peso" data-pzr="ed" inputmode="decimal" value="' + esc(String(a.peso).replace('.', ',')) + '" autocomplete="off"></div></div>' +
      '<div class="f"><label for="ed-obs">Observação</label><div class="campo"><input id="ed-obs" data-pzr="ed" value="' + esc(a.obs) + '" autocomplete="off"></div></div>' +
      '</div><div class="acoes"><button type="button" class="btn peq" id="ed-salvar">Salvar</button><button type="button" class="btn sec peq" id="ed-apagar">Apagar nº ' + a.n + '</button><button type="button" class="btn sec peq" id="ed-cancelar">Cancelar</button></div></div>';
  }
  function salvarEdicao() {
    var a = pz.animais[editando - 1]; if (!a) return;
    var peso = Contas.lerNumero($('ed-peso').value);
    if (!(peso > 0)) { A.toast('Peso inválido.'); return; }
    marcarAlterada();
    a.lote = $('ed-lote').value.trim(); a.brinco = $('ed-brinco').value.trim(); a.peso = peso; a.obs = $('ed-obs').value.trim();
    editando = null; salvarPz(); render(); A.toast('Nº ' + a.n + ' corrigido.');
  }
  function apagarAnimal() {
    var n = editando; if (!pz.animais[n - 1]) return;
    marcarAlterada();
    pz.animais.splice(n - 1, 1);
    pz.animais.forEach(function (a, i) { a.n = i + 1; });
    editando = null; ultimoAdd = null; salvarPz(); render(); A.toast('Nº ' + n + ' apagado. A numeração foi refeita.');
  }

  /* ---------- histórico ---------- */
  function naoEnviada(id) { return !!(A.Envio && A.Envio.pendente && A.Envio.pendente(id)); }
  /* Para abrir espaço: a pesagem mais antiga que JÁ foi enviada (nunca a atual, nunca uma que ainda não foi enviada). -1 se não há. */
  function maisAntigaLiberavel(idAtual) {
    for (var i = hist.length - 1; i >= 0; i--) if (hist[i].id !== idAtual && !naoEnviada(hist[i].id)) return i;
    return -1;
  }
  function guardarNoHistorico() {
    var copia = JSON.parse(JSON.stringify(pz)); delete copia.rascunho;
    hist = hist.filter(function (h) { return h.id !== copia.id; });
    hist.unshift(copia);
    var tam = hist.map(function (h) { return JSON.stringify(h).length + 1; }), total = tam.reduce(function (s, x) { return s + x; }, 1);
    var apagadas = 0, i;
    while ((hist.length > MAX_HIST || total > LIMITE_HIST) && (i = maisAntigaLiberavel(copia.id)) >= 0) {
      total -= tam[i]; hist.splice(i, 1); tam.splice(i, 1); apagadas++;
    }
    while (!A.gravar(CH_HIST, hist)) {
      i = maisAntigaLiberavel(copia.id);
      if (i < 0) { A.toast('Memória do celular cheia: baixe o PDF agora. Pesagens ainda não enviadas foram mantidas.'); renderHist(); A.avisar('historico-mudou'); return; }
      hist.splice(i, 1); apagadas++;
    }
    renderHist();
    A.avisar('historico-mudou');
    if (apagadas) A.toast(apagadas === 1 ? 'A pesagem mais antiga (já enviada) saiu do histórico para liberar espaço.' : apagadas + ' pesagens antigas (já enviadas) saíram do histórico para liberar espaço.');
  }
  function renderHist() {
    var card = $('pz-hist-card');
    if (!hist.length) { card.hidden = true; return; }
    card.hidden = false;
    $('pz-hist').innerHTML = hist.map(function (p) {
      var r = resumo(p);
      var envio = A.Envio && A.Envio.rotulo ? A.Envio.rotulo(p.id) : '';
      return '<div class="hist"><div class="d"><b>' + esc(p.fazenda || 'Sem fazenda') + '</b>' + A.dataBR(p.data) + ' · ' + r.cab + ' cab. · média ' + nf(r.mediaKg, 1) + ' kg' + envio + '</div>' +
        '<button type="button" class="btn sec peq" data-hpdf="' + p.id + '">PDF</button><button type="button" class="btn sec peq" data-habrir="' + p.id + '">Abrir</button><button type="button" class="btn sec peq" data-hapagar="' + p.id + '">Apagar</button></div>';
    }).join('');
  }
  function acharHist(id) { return hist.filter(function (h) { return h.id === id; })[0]; }

  /* ---------- PDF ---------- */
  function mostrarPdf(res, p) {
    pdfAtual = res;
    $('pz-pdf-txt').textContent = 'PDF pronto: ' + res.nome + ' (' + resumo(p).cab + ' animais).';
    $('pz-pdf').hidden = false;
    $('pz-pdf').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function gerarPdf(p, botao) {
    var orig = botao ? botao.textContent : '';
    if (botao) { botao.disabled = true; botao.textContent = 'Gerando PDF…'; }
    return A.PDF.gerar(p, resumo(p)).then(function (res) { mostrarPdf(res, p); return res; }, function (err) {
      console.error(err); A.toast('Não deu para gerar o PDF: ' + (err && err.message ? err.message : err));
    }).then(function (x) { if (botao) { botao.disabled = false; botao.textContent = orig; } return x; });
  }
  function finalizar() {
    if (!pz.animais.length) { A.toast('Pese pelo menos um animal antes de finalizar.'); return; }
    var falta = [];
    if (!String(pz.fazenda || '').trim()) falta.push('a fazenda');
    if (!pz.data) falta.push('a data');
    var rr = rend(); if (!(rr > 0 && rr < 100)) falta.push('o rendimento');
    if (falta.length) {
      $('d-pz-dados').open = true; $('d-pz-dados').scrollIntoView({ behavior: 'smooth', block: 'start' });
      A.toast('Antes de finalizar, preencha ' + A.lista(falta) + ' nos dados da pesagem.'); return;
    }
    pz.horaFim = A.hora(); pz.finalizada = true; pz.finalizadaEm = new Date().toISOString();
    var arroba = A.arroba(); pz.arroba = arroba > 0 ? arroba : null;
    salvarPz(); guardarNoHistorico(); render();
    var copia = JSON.parse(JSON.stringify(pz)); delete copia.rascunho;
    // entra na fila de envio já (mesmo que o PDF da tela falhe, o envio gera o PDF de novo)
    A.avisar('pesagem-finalizada', { p: copia, pdfPronto: gerarPdf(pz, $('pz-finalizar')) });
  }
  function baixar() {
    if (!pdfAtual) return;
    var url = URL.createObjectURL(pdfAtual.blob), a = document.createElement('a');
    a.href = url; a.download = pdfAtual.nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  function compartilhar() {
    if (!pdfAtual) return;
    var arq;
    try { arq = new File([pdfAtual.blob], pdfAtual.nome, { type: 'application/pdf' }); } catch (e) { arq = null; }
    if (arq && navigator.canShare && navigator.canShare({ files: [arq] })) {
      navigator.share({ files: [arq], title: pdfAtual.nome }).catch(function (e) { if (e && e.name !== 'AbortError') baixar(); });
    } else { A.toast('Este aparelho não compartilha arquivos daqui. Baixe o PDF e envie pelo WhatsApp.'); baixar(); }
  }

  function comecarNova() {
    pz = nova(pz); pdfAtual = null; editando = null; ultimoAdd = null; pendente = null;
    salvarPz(); aplicarCampos(); $('pz-pdf').hidden = true; msg('', ''); render();
    A.toast('Nova pesagem começada. Fazenda, técnico e balança continuam preenchidos.');
  }

  /* ---------- ligações ---------- */
  A.ouvir('iniciar', function () {
    aplicarCampos();
    $('pz-peso').setAttribute('data-enter-proprio', '');
    document.addEventListener('input', function (ev) {
      var t = ev.target;
      if (t.hasAttribute && t.hasAttribute('data-pz')) {
        var k = t.getAttribute('data-pz');
        if (k === 'rend' || k === 'data') marcarAlterada();
        pz[k] = t.value; salvarPz(); render(); return;
      }
      if (t.id === 'pz-busca') { editando = null; renderLista(); return; }
      if (t.hasAttribute && t.getAttribute('data-pzr') && t.getAttribute('data-pzr') !== 'ed') {
        pz.rascunho[t.getAttribute('data-pzr')] = t.value; pendente = null; salvarPz();
        if (t.id === 'pz-lote') render();
      }
    });
    $('pz-peso').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); adicionar(); } });
    $('pz-busca').setAttribute('data-enter-proprio', '');
    $('pz-busca').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); this.blur(); } });
    $('pz-add').addEventListener('click', adicionar);
    $('pz-finalizar').addEventListener('click', finalizar);
    $('pz-compartilhar').addEventListener('click', compartilhar);
    $('pz-baixar').addEventListener('click', baixar);
    $('pz-nova').addEventListener('click', function () {
      var b = this;
      if (pz.animais.length && !pz.finalizada) {
        msg('err', 'A pesagem atual (' + pz.animais.length + ' animais) não foi finalizada. Toque de novo em "Nova pesagem" para apagá-la, ou finalize antes.');
        A.doisToques('nova', b, 'Toque de novo para apagar', function () { msg('', ''); comecarNova(); });
        return;
      }
      comecarNova();
    });
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('button') : null;
      if (!b) return;
      if (b.id === 'pz-desfazer') { desfazer(); return; }
      if (b.id === 'pz-mostrar') { mostrarTodos = !mostrarTodos; renderLista(); return; }
      if (b.id === 'pz-venda') {
        var r = resumo();
        A.definir('v-qtd', String(r.cab)); A.definir('v-peso', nf(r.mediaKg, 1).replace(/\./g, '')); A.definirUn('v-pesoUn', 'kg');
        A.trocarAba('venda'); A.toast('Levei ' + r.cab + ' cabeças com média de ' + nf(r.mediaKg, 1) + ' kg. Confira o rendimento da venda.');
        return;
      }
      if (b.classList.contains('animal')) { var n = +b.getAttribute('data-n'); editando = editando === n ? null : n; render(); if (editando) { var ed = $('ed-peso'); if (ed) ed.focus(); } return; }
      if (b.id === 'ed-salvar') { salvarEdicao(); return; }
      if (b.id === 'ed-cancelar') { editando = null; render(); return; }
      if (b.id === 'ed-apagar') { A.doisToques('apagar-animal', b, 'Toque de novo para apagar', apagarAnimal); return; }
      var id;
      if ((id = b.getAttribute('data-hpdf'))) { var hp = acharHist(id); if (hp) gerarPdf(hp, b); return; }
      if ((id = b.getAttribute('data-habrir'))) {
        var ha = acharHist(id); if (!ha) return;
        var abrir = function () { pz = valida(JSON.parse(JSON.stringify(ha))); pz.rascunho = { lote: '', brinco: '', peso: '', obs: '' }; pdfAtual = null; editando = null; salvarPz(); aplicarCampos(); $('pz-pdf').hidden = true; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); A.toast('Pesagem aberta. Se mudar algo, finalize de novo para atualizar o PDF.'); };
        if (pz.animais.length && !pz.finalizada && pz.id !== ha.id) A.doisToques('abrir-' + id, b, 'Apagar a atual?', abrir); else abrir();
        return;
      }
      if ((id = b.getAttribute('data-hapagar'))) {
        var semEnvio = naoEnviada(id);
        if (semEnvio) A.toast('Atenção: essa pesagem ainda não foi enviada para a Produção.');
        A.doisToques('hapagar-' + id, b, semEnvio ? 'Apagar mesmo?' : 'Confirmar', function () { hist = hist.filter(function (h) { return h.id !== id; }); salvarHist(); renderHist(); A.toast('Pesagem apagada do histórico.'); });
      }
    });
    render();
    renderHist();
    if (pz.finalizada) { $('pz-pdf').hidden = true; }
  });
  A.Pesagem = { resumo: resumo, acharHist: acharHist, historico: function () { return hist; }, renderHist: renderHist };
  A.ouvir('envio-mudou', renderHist);
  A.ouvir('arroba', render);
  A.ouvir('aba', function () { if (A.est.aba === 'pesagem' && A.PDF) A.PDF.preparar().catch(function () {}); });
})();
