/* Tela de PESAGEM: lote (a pasto) ou baia (confinamento), raça, brinco, peso e observação; contagem e médias por lote ou
   baia; valor com a arroba do dia; finalizar gera o PDF (pdf.js). Mesmas contas da planilha "Pesagem_Embarque"
   (aba Resumo). Tudo fica salvo no celular; a pesagem finalizada vai sozinha para o Drive da Produção (envio.js).
   Depois do abate, o resultado do frigorífico (peso de carcaça, @ vendida, bonificação e descontos) é lançado na pesagem
   finalizada.
   Ganho de peso (14/12/2026): comparada com uma pesagem anterior (escolhida ou a última da mesma fazenda), mostra o GMD
   do total, de cada lote ou baia e de cada animal pelo brinco; ao pesar, já mostra o ganho do animal (Contas.ganhoPeso). */
(function () {
  'use strict';
  var A = window.App, $ = A.$, nf = A.nf, brl = A.brl, esc = A.esc;
  var CH_ATUAL = 'calcProducao.pesagem.v1', CH_HIST = 'calcProducao.historico.v1', MAX_HIST = 60;
  var LIMITE_HIST = 1500000;   // tamanho máximo do histórico (caracteres): o Chrome guarda uns 5 milhões, o iPhone pode guardar menos
  var NA_LISTA = 30;           // a lista mostra os últimos 30 animais (busca e "mostrar todos" acham os outros)
  var mostrarTodos = false;
  var CAMPOS = ['fazenda', 'data', 'rend', 'tecnico', 'balanca', 'destino'];
  // sugestões do campo Raça (pode escrever qualquer outra; as já usadas na pesagem também aparecem)
  var RACAS = ['Nelore', 'Anelorado', 'Angus', 'Brangus', 'Cruzado', 'Meio-sangue Angus', 'Senepol', 'Tabapuã', 'Guzerá',
    'Brahman', 'Hereford', 'Braford', 'Caracu', 'Mestiço'];
  // botões de raça para alternar com um toque: estas três e as que já foram usadas na pesagem (ordem fixa, até 8)
  var RACAS_RAPIDAS = ['Nelore', 'Angus', 'Cruzado'], MAX_BOTOES_RACA = 8;

  function rascVazio(lote, raca) { return { lote: lote || '', raca: raca || '', brinco: '', anca: '', peso: '', obs: '' }; }
  // pesagem em branco: data de hoje, rendimento de 50% e separada por lote (a pasto)
  function nova() {
    return {
      id: 'pz' + Date.now(), fazenda: '', data: A.hoje(), rend: '50', tecnico: '', balanca: '', destino: '', separar: 'lote',
      horaIni: '', horaFim: '', animais: [], finalizada: false, finalizadaEm: null, arroba: null,
      rascunho: rascVazio()
    };
  }
  /* Também arruma pesagens antigas (de antes da raça e da baia): ficam separadas por lote, sem raça. */
  function valida(p) {
    if (!p || typeof p !== 'object' || !Array.isArray(p.animais)) return null;
    p.rascunho = p.rascunho || rascVazio();
    p.separar = p.separar === 'baia' ? 'baia' : 'lote';
    CAMPOS.forEach(function (k) { if (p[k] == null) p[k] = k === 'rend' ? '50' : ''; });
    p.animais = p.animais.filter(function (a) { return a && typeof a.peso === 'number' && a.peso > 0; });
    p.animais.forEach(function (a, i) { a.n = i + 1; a.lote = a.lote || ''; a.raca = a.raca || ''; a.brinco = a.brinco || ''; a.anca = a.anca || ''; a.obs = a.obs || ''; });
    if (p.abate && typeof p.abate !== 'object') delete p.abate;
    if (p.comparar != null && typeof p.comparar !== 'string') delete p.comparar;
    return p;
  }
  function grupo() { return Contas.nomeGrupo(pz.separar); }
  function limpaRaca(t) { var s = String(t || '').trim().replace(/\s+/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); } // "nelore" vira "Nelore"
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
    ['lote', 'raca', 'brinco', 'anca', 'peso', 'obs'].forEach(function (k) { $('pz-' + k).value = pz.rascunho[k] || ''; });
    $('d-pz-dados').open = !pz.animais.length || !pz.fazenda;
    aplicarGrupo();
  }
  /* Lote (pasto) ou baia (confinamento): muda o nome do campo e os textos; os números são os mesmos. */
  function aplicarGrupo() {
    $('pz-lote-rot').textContent = grupo().Nome;
    document.querySelectorAll('#pz-sep button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-sep') === pz.separar)); });
  }
  function trocarGrupo(sep) {
    sep = sep === 'baia' ? 'baia' : 'lote';
    if (sep === pz.separar) return;
    pz.separar = sep; marcarAlterada(); salvarPz(); aplicarGrupo(); render();
  }
  var racasHtml = null;
  function atualizarRacas() {
    var vistas = Object.create(null), h = '';
    RACAS.concat(pz.animais.map(function (a) { return a.raca; })).forEach(function (x) {
      var k = Contas.chaveRaca(x);
      if (k && !vistas[k]) { vistas[k] = true; h += '<option value="' + esc(limpaRaca(x)) + '">'; }
    });
    if (h !== racasHtml) { racasHtml = h; $('pz-racas').innerHTML = h; }
  }
  /* Botões de raça: um toque troca a raça do próximo animal (sem fechar o teclado do peso). */
  var botoesHtml = null;
  function renderBotoesRaca() {
    var vistas = Object.create(null), atual = Contas.chaveRaca($('pz-raca').value), n = 0, h = '';
    RACAS_RAPIDAS.concat(pz.animais.map(function (a) { return a.raca; })).forEach(function (x) {
      var k = Contas.chaveRaca(x);
      if (!k || vistas[k] || n >= MAX_BOTOES_RACA) return;
      vistas[k] = true; n++;
      h += '<button type="button" data-raca="' + esc(limpaRaca(x)) + '" aria-pressed="' + (k === atual) + '">' + esc(limpaRaca(x)) + '</button>';
    });
    if (h !== botoesHtml) { botoesHtml = h; $('pz-botoes-raca').innerHTML = h; }
  }
  function escolherRaca(x) {
    $('pz-raca').value = x; pz.rascunho.raca = x; pendente = null; salvarPz();
    renderBotoesRaca(); focoPeso();
  }

  /* ---------- adicionar animal ---------- */
  function adicionar() {
    var peso = Contas.lerNumero($('pz-peso').value);
    var lote = $('pz-lote').value.trim(), raca = limpaRaca($('pz-raca').value), brinco = $('pz-brinco').value.trim(), anca = $('pz-anca').value.trim(), obs = $('pz-obs').value.trim();
    if (!(peso > 0)) { msg('err', 'Digite o peso em kg.'); focoPeso(); return; }
    var alertas = [];
    if (peso < 30 || peso > 1300) alertas.push(nf(peso, 1) + ' kg está fora do comum');
    if (brinco) {
      var dup = pz.animais.filter(function (a) { return a.brinco && a.brinco.toUpperCase() === brinco.toUpperCase(); })[0];
      if (dup) alertas.push('o brinco ' + esc(brinco) + ' já foi pesado (nº ' + dup.n + ')');
    }
    if (anca) {
      var dupA = pz.animais.filter(function (a) { return a.anca && a.anca.toUpperCase() === anca.toUpperCase(); })[0];
      if (dupA) alertas.push('a anca ' + esc(anca) + ' já foi pesada (nº ' + dupA.n + ')');
    }
    var assinatura = peso + '|' + brinco.toUpperCase() + '|' + anca.toUpperCase();
    if (alertas.length && pendente !== assinatura) {
      pendente = assinatura;
      msg('err', 'Confira: ' + alertas.join(' e ') + '. Toque em <b>Adicionar</b> de novo para confirmar.');
      focoPeso(); return;
    }
    pendente = null;
    marcarAlterada();
    if (!pz.horaIni) pz.horaIni = A.hora();
    var cmp = brinco || anca ? comparada() : null, ga = cmp ? Contas.ganhoAnimal(cmp, pz.data, brinco, peso, anca) : null;
    var an = { n: pz.animais.length + 1, lote: lote, raca: raca, brinco: brinco, anca: anca, peso: peso, obs: obs, t: Date.now() };
    pz.animais.push(an);
    pz.rascunho = rascVazio(lote, raca); // lote (ou baia) e raça continuam para o próximo animal
    $('pz-peso').value = ''; $('pz-brinco').value = ''; $('pz-anca').value = ''; $('pz-obs').value = ''; $('pz-raca').value = raca;
    salvarPz();
    ultimoAdd = an.t;
    render();
    msg('', '<span class="ok">Nº ' + an.n + ' adicionado: ' + (lote ? grupo().nome + ' ' + esc(lote) + ' · ' : '') + (raca ? esc(raca) + ' · ' : '') + nf(peso, 1) + ' kg' +
      (isFinite(arrDe(peso)) ? ' (' + nf(arrDe(peso)) + ' @)' : '') + '</span>' +
      (ga ? ' <span class="' + (ga.ganho < 0 ? 'err' : 'ok') + '">' + (ga.ganho < 0 ? 'Perdeu ' : 'Ganhou ') + nf(Math.abs(ga.ganho), 1) + ' kg em ' + ga.dias + ' dias (' + sinalKg(ga.gmd, 3) + ' kg/dia).</span>' : '') +
      '<button type="button" id="pz-desfazer">Desfazer</button>');
    if (navigator.vibrate) { try { navigator.vibrate(30); } catch (e) { /* sem vibração */ } }
    focoPeso();
  }
  function desfazer() {
    var ult = pz.animais[pz.animais.length - 1];
    if (!ult || ult.t !== ultimoAdd) { msg('err', 'Só dá para desfazer o último animal adicionado. Para outro, toque nele na lista.'); return; }
    pz.animais.pop(); ultimoAdd = null;
    marcarAlterada();
    $('pz-lote').value = ult.lote; $('pz-raca').value = ult.raca || ''; $('pz-brinco').value = ult.brinco; $('pz-anca').value = ult.anca || ''; $('pz-peso').value = nf(ult.peso, ult.peso % 1 ? 1 : 0).replace(/\./g, ''); $('pz-obs').value = ult.obs;
    pz.rascunho = { lote: ult.lote, raca: ult.raca || '', brinco: ult.brinco, anca: ult.anca || '', peso: $('pz-peso').value, obs: ult.obs };
    salvarPz(); render();
    msg('', '<span class="ok">Nº ' + ult.n + ' desfeito. Os dados voltaram para os campos para você corrigir.</span>');
    focoPeso();
  }

  /* ---------- mostrar ---------- */
  function render() {
    var r = resumo(), lots = r.lotes, g = grupo();
    // dados
    var partes = [pz.separar === 'baia' ? 'Confinamento' : '', pz.fazenda, A.dataBR(pz.data), pz.tecnico].filter(Boolean);
    $('pz-dados-resumo').textContent = partes.length ? partes.join(' · ') : 'fazenda, data, técnico…';
    $('pz-horas').textContent = 'Início ' + (pz.horaIni || '—') + ' · Fim ' + (pz.horaFim || '—') + ' (automático)';
    // contadores
    var loteAtual = Contas.chaveLote($('pz-lote').value), c = '';
    var la = lots.filter(function (l) { return l.chave === loteAtual; })[0];
    if (loteAtual) c += '<div class="cont lote">' + g.Nome + ' ' + esc($('pz-lote').value.trim()) + '<b>' + (la ? la.cab : 0) + ' cab.</b>' + (la ? 'média ' + nf(la.mediaKg, 1) + ' kg' : 'nenhum ainda') + '</div>';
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
      if (!isFinite(r.rend)) h += A.lin('Rendimento', 'preencha nos dados');
      if (isFinite(r.arroba)) {
        h += A.lin('Valor total', brl(r.valorTot), 'forte');
        h += A.lin('Valor médio por cabeça', brl(r.valorCab));
      }
      h += '</div>';
      if (!isFinite(r.arroba)) h += '<p class="nota">Preencha a arroba do dia (no alto) para ver o valor do gado pesado.</p>';
      var porGrupo = function (titulo, grupos, nomeDe) {
        h += '<h3 class="sub">' + titulo + '</h3><div class="linhas">';
        grupos.forEach(function (l) {
          h += '<div class="lin lote"><span><b>' + nomeDe(l) + '</b> · ' + l.cab + ' cab.' +
            '<small>total ' + nf(l.kgTot, 1) + ' kg' + (isFinite(r.arroba) ? ' · ' + brl(l.valor) : '') + '</small></span>' +
            '<b>' + nf(l.mediaKg, 1) + ' kg<small>média · ' + nf(l.mediaArr) + ' @</small></b></div>';
        });
        h += '</div>';
      };
      if (lots.length > 1 || (lots[0] && lots[0].chave)) porGrupo('Por ' + g.nome, lots, function (l) { return l.chave ? g.Nome + ' ' + esc(l.lote) : 'Sem ' + g.nome; });
      if (r.temRaca && r.racas.length > 1) porGrupo('Por raça', r.racas, function (x) { return x.chave ? esc(x.raca) : 'Sem raça'; });
    }
    $('pz-resumo').innerHTML = h;
    $('pz-lista-tit').textContent = 'Animais pesados' + (r.cab ? ' (' + r.cab + ')' : '');
    $('pz-lista-dica').hidden = !r.cab;
    renderLista();
    atualizarRacas();
    renderBotoesRaca();
    $('pz-finalizar').disabled = !r.cab;
    renderGmd();
  }

  /* ---------- ganho de peso: comparar com uma pesagem anterior (GMD) ---------- */
  function sinalKg(x, d) { return isFinite(x) ? (x > 0 ? '+' : (x < 0 ? '−' : '')) + nf(Math.abs(x), d) : '—'; }
  function chaveFazenda(s) { return Contas.chaveRaca(s); } // sem acento, sem espaço sobrando, maiúsculas
  function outras() { return hist.filter(function (h) { return h.id !== pz.id && h.animais && h.animais.length; }); }
  /* Sugestão: a última pesagem da mesma fazenda com data anterior à desta. */
  function sugerida(p) {
    var f = chaveFazenda(p.fazenda), melhor = null;
    if (!f) return null;
    hist.forEach(function (h) {
      if (h.id === p.id || !h.animais || !h.animais.length || chaveFazenda(h.fazenda) !== f || !(Contas.diasEntre(h.data, p.data) > 0)) return;
      if (!melhor || h.data > melhor.data || (h.data === melhor.data && String(h.finalizadaEm || '') > String(melhor.finalizadaEm || ''))) melhor = h;
    });
    return melhor;
  }
  /* A pesagem anterior desta: a escolhida (p.comparar), nenhuma ('nenhuma') ou, sem escolha, a sugerida. */
  function comparada(p) {
    p = p || pz;
    if (p.comparar === 'nenhuma') return null;
    if (p.comparar) { var h = acharHist(p.comparar); if (h && h.id !== p.id) return h; }
    return sugerida(p);
  }
  function comparacao(p) {
    var c = comparada(p); if (!c) return null;
    var g = Contas.ganhoPeso(c, p);
    return g.ok ? { c: c, g: g } : null;
  }
  var opcoesGmd = null;
  function renderGmd() {
    var card = $('d-pz-gmd'), os = outras();
    if (!os.length) { card.hidden = true; return; }
    card.hidden = false;
    os.sort(function (a, b) { return a.data < b.data ? 1 : (a.data > b.data ? -1 : 0); });
    var ops = '<option value="nenhuma">Não comparar</option>' + os.map(function (h) {
      return '<option value="' + esc(h.id) + '">' + A.dataBR(h.data) + ' · ' + esc(h.fazenda || 'Sem fazenda') + ' · ' + h.animais.length + ' cab.</option>';
    }).join('');
    var sel = $('pz-comparar'), c = comparada(), res = $('pz-gmd-res'), sum = $('pz-gmd-resumo');
    if (ops !== opcoesGmd) { opcoesGmd = ops; sel.innerHTML = ops; }
    sel.value = c ? c.id : 'nenhuma';
    if (!c) {
      sum.textContent = '';
      res.innerHTML = '<p class="nota">Escolha uma pesagem anterior do mesmo gado para ver o ganho de peso por dia (GMD).' +
        (chaveFazenda(pz.fazenda) ? '' : ' Com a fazenda preenchida, o app sugere a última pesagem dela.') + '</p>';
      return;
    }
    var g = Contas.ganhoPeso(c, pz);
    if (!g.ok) {
      sum.textContent = '';
      res.innerHTML = '<p class="nota">' + (g.vazio ? 'Pese os animais para ver o ganho de peso desde ' + A.dataBR(c.data) + '.'
        : 'A pesagem escolhida (' + A.dataBR(c.data) + ') não é anterior a esta (' + A.dataBR(pz.data) + '). Confira as datas.') + '</p>';
      return;
    }
    sum.textContent = 'GMD ' + sinalKg(g.gmd, 3) + ' kg/dia';
    res.innerHTML = gmdHtml(c, g);
  }
  function gmdHtml(c, g) {
    var gr = grupo(), pr = g.pares, h = '<div class="linhas">';
    h += A.lin('Desde ' + A.dataBR(c.data), g.dias + ' dias', 'forte');
    h += A.lin('Média', nf(g.antes.media, 1) + ' → ' + nf(g.agora.media, 1) + ' kg<small>' + g.antes.cab + ' cab. antes · ' + g.agora.cab + ' agora</small>');
    h += A.lin('Ganho médio', sinalKg(g.ganho, 1) + ' kg<small>GMD ' + sinalKg(g.gmd, 3) + ' kg/dia</small>', 'forte ' + (g.ganho < 0 ? 'neg' : 'pos'));
    h += '</div>';
    if (g.lotes.length > 1 || (g.lotes[0] && g.lotes[0].chave)) {
      h += '<h3 class="sub">Por ' + gr.nome + '</h3><div class="rolar"><table class="tab"><thead><tr><th>' + gr.Nome + '</th><th>Antes</th><th>Agora</th><th>GMD</th></tr></thead><tbody>';
      g.lotes.forEach(function (l) {
        h += '<tr><td>' + (l.chave ? esc(l.lote) : 'sem ' + gr.nome) + '</td><td>' + (l.antes ? nf(l.antes.media, 1) : '—') + '</td><td>' +
          (l.agora ? nf(l.agora.media, 1) : '—') + '</td><td>' + sinalKg(l.gmd, 3) + '</td></tr>';
      });
      h += '</tbody></table></div><p class="nota">Médias em kg; GMD em kg por dia.</p>';
    }
    if (pr.n) {
      h += '<h3 class="sub">Animal por animal (mesmo brinco' + (pr.porAnca ? ' ou anca' : '') + ')</h3><div class="linhas">';
      h += A.lin('Animais comparados', String(pr.n));
      h += A.lin('GMD médio', sinalKg(pr.gmd, 3) + ' kg/dia', 'forte');
      if (pr.n > 1) h += A.lin('Maior · menor', sinalKg(pr.max.gmd, 3) + ' · ' + sinalKg(pr.min.gmd, 3) + '<small>' + ident(pr.max) + ' · ' + ident(pr.min) + '</small>');
      h += A.lin('Perderam peso', pr.perderam.length ? pr.perderam.length + (pr.perderam.length === 1 ? ' animal' : ' animais') : 'nenhum', pr.perderam.length ? 'neg' : '');
      h += '</div>';
      if (pr.perderam.length) {
        h += '<p class="nota perdeu">' + pr.perderam.slice(0, 12).map(function (q) { var t = ident(q); return t.charAt(0).toUpperCase() + t.slice(1) + ': ' + sinalKg(q.ganho, 1) + ' kg'; }).join(' · ') +
          (pr.perderam.length > 12 ? ' e mais ' + (pr.perderam.length - 12) : '') + '</p>';
      }
    } else h += '<p class="nota">Para o ganho de cada animal, digite o brinco (ou a anca) nas duas pesagens.</p>';
    if (pr.repetidos) h += '<p class="nota">' + pr.repetidos + (pr.repetidos === 1 ? ' brinco repetido ficou' : ' brincos repetidos ficaram') + ' de fora da conta animal por animal.</p>';
    if (pr.repetidasAnca) h += '<p class="nota">' + pr.repetidasAnca + (pr.repetidasAnca === 1 ? ' anca repetida ficou' : ' ancas repetidas ficaram') + ' de fora da conta pela anca.</p>';
    return h;
  }
  function ident(q) { return q.porAnca ? 'anca ' + esc(q.anca) : 'brinco ' + esc(q.brinco); }
  function trocarComparacao(v) {
    pz.comparar = v || 'nenhuma'; salvarPz();
    var h = acharHist(pz.id);
    if (h) { h.comparar = pz.comparar; salvarHist(); }
    renderGmd();
    if (pz.finalizada) A.toast('Comparação trocada. Para o PDF levar a nova, toque em "PDF" na pesagem finalizada.');
  }
  /* Lista: os últimos 30 (rápido mesmo com 1.000 animais); a busca procura nº, brinco, anca, raça, lote (ou baia) ou observação em todos. */
  function renderLista() {
    var q = ($('pz-busca').value || '').trim().toUpperCase(), qr = Contas.chaveRaca(q), todos = pz.animais, mostra, L = '', g = grupo();
    $('pz-busca').parentNode.hidden = todos.length < 10 && !q;
    if (q) {
      mostra = todos.filter(function (a) {
        return String(a.n) === q || (a.brinco && a.brinco.toUpperCase().indexOf(q) >= 0) || (a.anca && a.anca.toUpperCase().indexOf(q) >= 0) || (a.obs && a.obs.toUpperCase().indexOf(q) >= 0) ||
          (a.raca && Contas.chaveRaca(a.raca).indexOf(qr) >= 0) || Contas.chaveLote(a.lote) === q;
      });
    } else mostra = mostrarTodos ? todos : todos.slice(-NA_LISTA);
    for (var i = mostra.length - 1; i >= 0; i--) {
      var a = mostra[i], det = [a.lote ? g.nome + ' ' + esc(a.lote) : 'sem ' + g.nome, a.raca ? esc(a.raca) : '', a.brinco ? 'brinco ' + esc(a.brinco) : '', a.anca ? 'anca ' + esc(a.anca) : '', a.obs ? esc(a.obs) : ''].filter(Boolean).join(' · ');
      L += '<button type="button" class="animal" data-n="' + a.n + '"><span class="n">' + a.n + '</span><span class="d">' + det + '</span><span class="p">' + nf(a.peso, 1) + ' kg<small>' + nf(arrDe(a.peso)) + ' @</small></span></button>';
      if (editando === a.n) L += editor(a);
    }
    if (q && !mostra.length) L = '<p class="vazio">Nenhum animal com "' + esc($('pz-busca').value.trim()) + '".</p>';
    else if (!q && todos.length > NA_LISTA) {
      L += '<button type="button" class="btn sec peq mostrar" id="pz-mostrar">' + (mostrarTodos ? 'Mostrar só os últimos ' + NA_LISTA : 'Mostrar todos os ' + todos.length + ' animais') + '</button>';
    }
    $('pz-lista').innerHTML = L || '<p class="vazio">A lista aparece aqui conforme você pesa.</p>';
  }
  function editor(a) {
    return '<div class="editar" id="pz-ed"><div class="grade dupla">' +
      '<div class="f"><label for="ed-lote">' + grupo().Nome + '</label><div class="campo"><input id="ed-lote" data-pzr="ed" value="' + esc(a.lote) + '" autocomplete="off"></div></div>' +
      '<div class="f"><label for="ed-raca">Raça</label><div class="campo"><input id="ed-raca" data-pzr="ed" list="pz-racas" value="' + esc(a.raca) + '" autocomplete="off" autocapitalize="words"></div></div>' +
      '<div class="f"><label for="ed-brinco">Brinco / ID</label><div class="campo"><input id="ed-brinco" data-pzr="ed" value="' + esc(a.brinco) + '" autocomplete="off"></div></div>' +
      '<div class="f"><label for="ed-anca">Anca</label><div class="campo"><input id="ed-anca" data-pzr="ed" value="' + esc(a.anca || '') + '" autocomplete="off"></div></div>' +
      '<div class="f"><label for="ed-peso">Peso (kg)</label><div class="campo"><input id="ed-peso" data-pzr="ed" inputmode="decimal" value="' + esc(String(a.peso).replace('.', ',')) + '" autocomplete="off"></div></div>' +
      '</div><div class="f"><label for="ed-obs">Observação</label><div class="campo"><input id="ed-obs" data-pzr="ed" value="' + esc(a.obs) + '" autocomplete="off"></div></div>' +
      '<div class="acoes"><button type="button" class="btn peq" id="ed-salvar">Salvar</button><button type="button" class="btn sec peq" id="ed-apagar">Apagar nº ' + a.n + '</button><button type="button" class="btn sec peq" id="ed-cancelar">Cancelar</button></div></div>';
  }
  function salvarEdicao() {
    var a = pz.animais[editando - 1]; if (!a) return;
    var peso = Contas.lerNumero($('ed-peso').value);
    if (!(peso > 0)) { A.toast('Peso inválido.'); return; }
    marcarAlterada();
    a.lote = $('ed-lote').value.trim(); a.raca = limpaRaca($('ed-raca').value); a.brinco = $('ed-brinco').value.trim(); a.anca = $('ed-anca').value.trim(); a.peso = peso; a.obs = $('ed-obs').value.trim();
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
  /* Envio e abate de cada pesagem finalizada (a linha de baixo, que muda sozinha). */
  function statusHist(p, r) {
    var envio = A.Envio && A.Envio.rotulo ? A.Envio.rotulo(p.id) : '';
    var ab = p.abate ? Contas.resultadoAbate(r || resumo(p), p.abate) : { ok: false }, txt;
    if (ab.ok) txt = 'Abate: rendimento ' + nf(ab.rend, 1) + '%' + (isFinite(ab.total) ? ' · ' + brl(ab.total) : '') + (p.abate.pdf === false ? ' · falta atualizar o PDF' : '');
    else txt = 'Lançar resultado do abate';
    envio = envio.replace(/^<br>/, '');
    return envio + (envio ? '<br>' : '') + '<button type="button" class="lnk abate-lnk" data-habate="' + esc(p.id) + '">' + txt + '</button>';
  }
  function renderHist() {
    var card = $('pz-hist-card'), lista = $('pz-hist');
    if (!hist.length) { card.hidden = true; abateAberto = null; return; }
    card.hidden = false;
    var ids = hist.map(function (p) { return p.id; }).join(',');
    var ed = $('ab-ed');
    // digitando o abate: só troca os textos de status, sem refazer o quadro (o teclado não fecha)
    if (ed && abateAberto && ed.getAttribute('data-id') === abateAberto && ed.contains(document.activeElement) && lista.getAttribute('data-ids') === ids) {
      hist.forEach(function (p) { var s = lista.querySelector('[data-hstatus="' + esc(p.id) + '"]'); if (s) s.innerHTML = statusHist(p); });
      return;
    }
    if (abateAberto && !acharHist(abateAberto)) abateAberto = null;
    lista.setAttribute('data-ids', ids);
    lista.innerHTML = hist.map(function (p) {
      var r = resumo(p);
      return '<div class="hist"><div class="d"><b>' + esc(p.fazenda || 'Sem fazenda') + '</b>' + A.dataBR(p.data) + ' · ' + r.cab + ' cab. · média ' + nf(r.mediaKg, 1) + ' kg</div>' +
        '<button type="button" class="btn sec peq" data-hpdf="' + p.id + '">PDF</button><button type="button" class="btn sec peq" data-habrir="' + p.id + '">Abrir</button><button type="button" class="btn sec peq" data-hapagar="' + p.id + '">Apagar</button>' +
        '<div class="st" data-hstatus="' + esc(p.id) + '">' + statusHist(p, r) + '</div></div>' +
        (abateAberto === p.id ? editorAbate(p, r) : '');
    }).join('');
  }

  /* ---------- resultado do abate (romaneio do frigorífico), lançado na pesagem finalizada ---------- */
  var abateAberto = null;
  var SUF_VALOR = { arr: 'por @', kg: 'por kg', total: 'da nota' };
  function editorAbate(p, r) {
    var a = p.abate || {}, un = a.un === 'arr' ? 'arr' : 'kg', vun = a.valorUn === 'kg' || a.valorUn === 'total' ? a.valorUn : 'arr';
    return '<div class="editar abate" id="ab-ed" data-id="' + esc(p.id) + '"><h3 class="sub">Resultado do abate</h3>' +
      '<div class="f"><label for="ab-carcaca">Peso de carcaça (total do lote)</label>' +
      '<div class="seg" role="group" aria-label="Unidade do peso de carcaça" id="ab-un"><button type="button" data-abun="kg" aria-pressed="' + (un === 'kg') + '">kg</button><button type="button" data-abun="arr" aria-pressed="' + (un === 'arr') + '">@</button></div>' +
      '<div class="campo"><input id="ab-carcaca" data-pzr="ab" data-ab="carcaca" inputmode="decimal" autocomplete="off" placeholder="do romaneio do frigorífico" value="' + esc(a.carcaca || '') + '"><span class="suf" id="ab-suf">' + (un === 'arr' ? '@' : 'kg') + '</span></div></div>' +
      '<div class="f"><label for="ab-arroba">Valor da venda</label>' +
      '<div class="seg" role="group" aria-label="O valor da venda é" id="ab-vun"><button type="button" data-abvun="arr" aria-pressed="' + (vun === 'arr') + '">por @</button>' +
      '<button type="button" data-abvun="kg" aria-pressed="' + (vun === 'kg') + '">por kg</button><button type="button" data-abvun="total" aria-pressed="' + (vun === 'total') + '">total da nota</button></div>' +
      '<div class="campo"><span class="pre">R$</span><input id="ab-arroba" data-pzr="ab" data-ab="arroba" inputmode="decimal" autocomplete="off" placeholder="0,00" value="' + esc(a.arroba || '') + '"><span class="suf" id="ab-vsuf">' + SUF_VALOR[vun] + '</span></div>' +
      '<p class="dica">Como está na nota: por @, por kg de carcaça ou o total. Assim os centavos fecham com a nota.</p></div>' +
      '<div class="f"><label for="ab-bonif">Bonificação (total do lote)</label><div class="campo"><span class="pre">R$</span><input id="ab-bonif" data-pzr="ab" data-ab="bonif" inputmode="decimal" autocomplete="off" placeholder="se tiver" value="' + esc(a.bonif || '') + '"></div></div>' +
      '<div class="f"><label for="ab-desc">Descontos (total do lote)</label><div class="campo"><span class="pre">R$</span><input id="ab-desc" data-pzr="ab" data-ab="desc" inputmode="decimal" autocomplete="off" placeholder="Funrural, taxas... se tiver" value="' + esc(a.desc || '') + '"></div></div>' +
      '<div class="f"><label for="ab-cab">Cabeças abatidas</label><div class="campo"><input id="ab-cab" data-pzr="ab" data-ab="cab" inputmode="numeric" autocomplete="off" placeholder="' + r.cab + '" value="' + esc(a.cab || '') + '"></div></div>' +
      '<div id="ab-res">' + resultadoAbateHtml(p, r) + '</div>' +
      '<div class="acoes"><button type="button" class="btn peq" id="ab-salvar">Atualizar PDF e enviar</button><button type="button" class="btn sec peq" id="ab-fechar">Fechar</button></div></div>';
  }
  function resultadoAbateHtml(p, r) {
    var ab = Contas.resultadoAbate(r, p.abate);
    if (!ab.ok) return '<p class="nota">Digite o peso de carcaça do romaneio para ver o rendimento.</p>';
    var h = '<div class="linhas">';
    h += A.lin('Rendimento de carcaça', nf(ab.rend, 2) + '%' + (isFinite(ab.rendPesagem) ? '<small>na pesagem: ' + nf(ab.rendPesagem, 1) + '%</small>' : ''), 'forte');
    h += A.lin('Carcaça', nf(ab.arr) + ' @<small>' + nf(ab.arrCab) + ' @ por cabeça</small>');
    if (isFinite(ab.total)) {
      h += A.lin('Venda', brl(ab.bruto) + '<small>' + (ab.valorUn === 'total' ? 'total da nota'
        : (ab.valorUn === 'kg' ? nf(ab.carcKg, 1) + ' kg × R$ ' + A.nfx(ab.valorDig, 6) : nf(ab.arr) + ' @ × ' + brl(ab.valorDig))) + '</small>');
      if (ab.valorUn !== 'arr') h += A.lin('Valor da @', brl(ab.arroba) + '<small>R$ ' + A.nfx(ab.kgCarc, 4) + ' por kg de carcaça</small>');
      if (ab.bonif) h += A.lin('Bonificação', brl(ab.bonif));
      if (ab.desc) h += A.lin('Descontos', '−' + brl(ab.desc), 'neg');
      h += A.lin('Valor total', brl(ab.total) + (ab.desc ? '<small>venda + bonificação − descontos</small>' : ''), 'forte');
      h += A.lin('Por cabeça', brl(ab.porCab) + '<small>' + brl(ab.porKgVivo) + ' por kg vivo</small>');
    }
    h += '</div>';
    if (!isFinite(ab.total)) h += '<p class="nota">Digite o valor da venda (por @, por kg ou o total da nota) para ver o valor.</p>';
    return h + A.avisos(ab.avisos);
  }
  function pesagemDoAbate() { var ed = $('ab-ed'); return ed ? acharHist(ed.getAttribute('data-id')) : null; }
  // a pesagem aberta na tela é a mesma do histórico: leva o abate junto
  function abateMudou(h) {
    h.abate.pdf = false;
    if (pz.id === h.id) { pz.abate = JSON.parse(JSON.stringify(h.abate)); salvarPz(); }
    salvarHist();
    $('ab-res').innerHTML = resultadoAbateHtml(h, resumo(h));
    var s = $('pz-hist').querySelector('[data-hstatus="' + esc(h.id) + '"]'); if (s) s.innerHTML = statusHist(h);
  }
  function aplicarVunAbate(v) {
    document.querySelectorAll('#ab-vun button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-abvun') === v)); });
    $('ab-vsuf').textContent = SUF_VALOR[v] || SUF_VALOR.arr;
  }
  function aplicarUnAbate(un) {
    document.querySelectorAll('#ab-un button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-abun') === un)); });
    $('ab-suf').textContent = un === 'arr' ? '@' : 'kg';
  }
  function digitouAbate(t) {
    var h = pesagemDoAbate(); if (!h) return;
    var k = t.getAttribute('data-ab');
    h.abate = h.abate || { un: 'kg' };
    h.abate[k] = t.value;
    if (k === 'carcaca') {
      if (!t.value.trim()) delete h.abate.unManual;
      else if (!h.abate.unManual) { // kg ou @ pelo valor digitado
        var u = Contas.unidadeCarcaca(Contas.lerNumero(t.value), resumo(h).kgTot);
        if (u && u !== (h.abate.un || 'kg')) { h.abate.un = u; aplicarUnAbate(u); }
      }
    }
    if (k === 'arroba') { // valor da venda: por @, por kg de carcaça ou o total da nota, pelo valor digitado
      if (!t.value.trim()) delete h.abate.valorUnManual;
      else if (!h.abate.valorUnManual) {
        var vu = Contas.unidadeValorAbate(Contas.lerNumero(t.value));
        if (vu && vu !== (h.abate.valorUn || 'arr')) { h.abate.valorUn = vu; aplicarVunAbate(vu); }
      }
    }
    abateMudou(h);
  }
  function salvarAbate() {
    var h = pesagemDoAbate(); if (!h) return;
    if (!Contas.resultadoAbate(resumo(h), h.abate).ok) { A.toast('Digite o peso de carcaça do romaneio.'); $('ab-carcaca').focus(); return; }
    h.abate.pdf = true;
    if (pz.id === h.id) { pz.abate = JSON.parse(JSON.stringify(h.abate)); salvarPz(); }
    salvarHist();
    abateAberto = null; renderHist();
    var copia = JSON.parse(JSON.stringify(h));
    A.avisar('pesagem-finalizada', { p: copia, pdfPronto: gerarPdf(h, null) });
    A.toast('Resultado do abate salvo. O PDF novo vai para o Drive da Produção.');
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
    if (!pz.comparar) { var cmp = comparada(); if (cmp) pz.comparar = cmp.id; } // a comparação sugerida fica gravada (o PDF a usa)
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

  /* Nova pesagem: limpa todos os campos (também fazenda, técnico, balança e destino) e volta para os dados da pesagem.
     A pesagem finalizada continua salva como está, em "Pesagens finalizadas". */
  function comecarNova() {
    var salva = pz.finalizada && pz.animais.length > 0;
    pz = nova(); pdfAtual = null; editando = null; ultimoAdd = null; pendente = null; mostrarTodos = false;
    $('pz-busca').value = '';
    salvarPz(); aplicarCampos(); $('pz-pdf').hidden = true; msg('', ''); render();
    $('d-pz-dados').scrollIntoView({ behavior: 'smooth', block: 'start' });
    A.toast(salva ? 'Pronto para a próxima pesagem. A anterior continua salva em Pesagens finalizadas.' : 'Pronto para a próxima pesagem.');
  }

  /* ---------- ligações ---------- */
  A.ouvir('iniciar', function () {
    aplicarCampos();
    $('pz-peso').setAttribute('data-enter-proprio', '');
    // Enter no brinco ou na anca vai direto para o peso (a observação é rara)
    ['pz-brinco', 'pz-anca'].forEach(function (id) {
      $(id).setAttribute('data-enter-proprio', '');
      $(id).addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); focoPeso(); } });
    });
    document.addEventListener('input', function (ev) {
      var t = ev.target;
      if (t.hasAttribute && t.hasAttribute('data-pz')) {
        var k = t.getAttribute('data-pz');
        if (k === 'rend' || k === 'data') marcarAlterada();
        pz[k] = t.value; salvarPz(); render(); return;
      }
      if (t.id === 'pz-busca') { editando = null; renderLista(); return; }
      if (t.getAttribute && t.getAttribute('data-pzr') === 'ab') { digitouAbate(t); return; }
      if (t.hasAttribute && t.getAttribute('data-pzr') && t.getAttribute('data-pzr') !== 'ed') {
        pz.rascunho[t.getAttribute('data-pzr')] = t.value; pendente = null; salvarPz();
        if (t.id === 'pz-lote') render();
        if (t.id === 'pz-raca') renderBotoesRaca();
      }
    });
    $('pz-peso').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); adicionar(); } });
    // tocar no botão da raça não tira o foco do peso (o teclado continua aberto)
    $('pz-botoes-raca').addEventListener('mousedown', function (ev) { if (ev.target.closest && ev.target.closest('button')) ev.preventDefault(); });
    $('pz-busca').setAttribute('data-enter-proprio', '');
    $('pz-busca').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); this.blur(); } });
    $('pz-add').addEventListener('click', adicionar);
    $('pz-comparar').addEventListener('change', function () { trocarComparacao(this.value); });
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
      if (b.hasAttribute('data-sep')) { trocarGrupo(b.getAttribute('data-sep')); return; }
      if (b.hasAttribute('data-raca')) { escolherRaca(b.getAttribute('data-raca')); return; }
      if (b.hasAttribute('data-habate')) {
        var ida = b.getAttribute('data-habate');
        abateAberto = abateAberto === ida ? null : ida; renderHist();
        if (abateAberto && $('ab-ed')) { $('ab-ed').scrollIntoView({ behavior: 'smooth', block: 'start' }); if (!$('ab-carcaca').value) $('ab-carcaca').focus({ preventScroll: true }); }
        return;
      }
      if (b.hasAttribute('data-abvun')) {
        var hv = pesagemDoAbate(); if (!hv) return;
        var vv = b.getAttribute('data-abvun');
        hv.abate = hv.abate || {}; hv.abate.valorUn = vv === 'kg' || vv === 'total' ? vv : 'arr'; hv.abate.valorUnManual = true;
        aplicarVunAbate(hv.abate.valorUn); abateMudou(hv); return;
      }
      if (b.hasAttribute('data-abun')) {
        var hb = pesagemDoAbate(); if (!hb) return;
        hb.abate = hb.abate || {}; hb.abate.un = b.getAttribute('data-abun') === 'arr' ? 'arr' : 'kg'; hb.abate.unManual = true;
        aplicarUnAbate(hb.abate.un); abateMudou(hb); return;
      }
      if (b.id === 'ab-salvar') { salvarAbate(); return; }
      if (b.id === 'ab-fechar') { abateAberto = null; renderHist(); return; }
      if (b.id === 'pz-mostrar') { mostrarTodos = !mostrarTodos; renderLista(); return; }
      if (b.classList.contains('animal')) { var n = +b.getAttribute('data-n'); editando = editando === n ? null : n; render(); if (editando) { var ed = $('ed-peso'); if (ed) ed.focus(); } return; }
      if (b.id === 'ed-salvar') { salvarEdicao(); return; }
      if (b.id === 'ed-cancelar') { editando = null; render(); return; }
      if (b.id === 'ed-apagar') { A.doisToques('apagar-animal', b, 'Toque de novo para apagar', apagarAnimal); return; }
      var id;
      if ((id = b.getAttribute('data-hpdf'))) { var hp = acharHist(id); if (hp) gerarPdf(hp, b); return; }
      if ((id = b.getAttribute('data-habrir'))) {
        var ha = acharHist(id); if (!ha) return;
        var abrir = function () { pz = valida(JSON.parse(JSON.stringify(ha))); pz.rascunho = rascVazio(); pdfAtual = null; editando = null; salvarPz(); aplicarCampos(); $('pz-pdf').hidden = true; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); A.toast('Pesagem aberta. Se mudar algo, finalize de novo para atualizar o PDF.'); };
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
  /* Número lido pela câmera (brinco ou anca) ou pelo bastão (brinco): vai para o campo, fica no rascunho e o cursor volta
     ao peso. Se o número já foi pesado nesta pesagem, avisa logo (a confirmação continua no "Adicionar"). */
  function usarNumero(campo, valor, origem) {
    var k = campo === 'anca' ? 'anca' : 'brinco', v = String(valor || '').trim();
    $('pz-' + k).value = v; pz.rascunho[k] = v; pendente = null; salvarPz();
    var nome = k === 'anca' ? 'Anca ' : 'Brinco ', jaFoi = v ? pz.animais.filter(function (a) { return (a[k] || '').toUpperCase() === v.toUpperCase(); })[0] : null;
    if (jaFoi) msg('err', nome + esc(v) + ' já foi pesado (nº ' + jaFoi.n + '). Confira antes de adicionar.');
    else msg('ok', nome + esc(v) + (origem === 'bastao' ? ' lido pelo bastão.' : ' lido pela câmera.'));
    focoPeso();
  }
  A.Pesagem = { resumo: resumo, acharHist: acharHist, historico: function () { return hist; }, renderHist: renderHist, comparacao: comparacao, usarNumero: usarNumero };
  A.ouvir('historico-mudou', function () { if ($('d-pz-gmd')) renderGmd(); });
  A.ouvir('envio-mudou', renderHist);
  A.ouvir('arroba', render);
  A.ouvir('aba', function () { if (A.est.aba === 'pesagem' && A.PDF) A.PDF.preparar().catch(function () {}); });
})();
