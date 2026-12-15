/* Envio das pesagens finalizadas para a pasta "Aplicativo - Pesagens" no Google Drive da Produção
   (receptor: ferramentas/receptor-pesagens.gs, publicado como App da Web na conta Google da Produção).
   Fila no celular: sem internet, a pesagem fica "aguardando" e vai sozinha quando o sinal voltar.
   Desligado enquanto config.js não tiver o endereço do receptor. */
(function () {
  'use strict';
  var A = window.App, C = window.CONFIG || {};
  var CH = 'calcProducao.envios.v1';
  var fila = A.ler(CH, {}) || {}; // id da pesagem -> { estado: 'pendente' | 'enviada' | 'erro', tentativas, erro, link, enviadaEm }
  var enviando = false, deNovo = false; // deNovo: pediram para enviar enquanto já estava enviando

  function ligado() { return typeof C.envioUrl === 'string' && (/^https:\/\//.test(C.envioUrl) || /^http:\/\/localhost[:/]/.test(C.envioUrl)); }
  function salvar() { A.gravar(CH, fila); }
  function arred(x, d) { return isFinite(x) ? Math.round(x * Math.pow(10, d)) / Math.pow(10, d) : ''; }

  function rotulo(id) {
    var f = fila[id];
    if (!ligado() || !f) return '';
    if (f.estado === 'enviada') return '<br><span class="env ok">✓ enviada para a Produção</span>';
    var botao = ' <button type="button" class="lnk" data-enviar="' + A.esc(id) + '">enviar agora</button>';
    if (f.estado === 'erro') return '<br><span class="env erro">ainda não enviada: ' + A.esc(f.erro || 'erro') + ' (tenta de novo sozinho)</span>' + botao;
    return '<br><span class="env pend">aguardando internet para enviar à Produção</span>' + botao;
  }
  function pendente(id) { var f = fila[id]; return ligado() && !!f && f.estado !== 'enviada'; }
  // pesagens do histórico que ainda não chegaram na Produção
  function naoEnviadas() {
    if (!ligado() || !A.Pesagem) return [];
    return Object.keys(fila).filter(function (id) { return fila[id].estado !== 'enviada' && !!A.Pesagem.acharHist(id); });
  }

  /* Aviso no alto da tela enquanto houver pesagem sem enviar, com o botão "Enviar agora" */
  function faixa() {
    var el = A.$('pendentes');
    if (!el) return;
    var n = naoEnviadas().length;
    if (!n) { el.hidden = true; return; }
    A.$('pend-txt').textContent = (n === 1 ? '1 pesagem ainda não foi' : n + ' pesagens ainda não foram') + ' para a Produção' +
      (navigator.onLine ? '.' : ' (sem internet agora; vai sozinha quando tiver sinal).');
    var b = A.$('pend-btn');
    b.disabled = enviando; b.textContent = enviando ? 'Enviando…' : 'Enviar agora';
    el.hidden = false;
  }
  function enviarAgora() {
    if (!ligado()) return;
    if (!navigator.onLine) { A.toast('Sem internet agora. Assim que o celular tiver sinal, a pesagem vai sozinha.'); return; }
    if (enviando) { deNovo = true; A.toast('Enviando… aguarde.'); return; }
    enviarPendentes().then(function () {
      var resta = naoEnviadas();
      if (resta.length) {
        var f = fila[resta[0]] || {};
        A.toast('Ainda não foi' + (f.erro ? ': ' + f.erro : '') + '. O aplicativo tenta de novo sozinho.');
      }
    });
  }

  function base64(blob) {
    return new Promise(function (ok, erro) {
      var fr = new FileReader();
      fr.onload = function () { ok(String(fr.result).split(',')[1] || ''); };
      fr.onerror = function () { erro(fr.error || new Error('não leu o PDF')); };
      fr.readAsDataURL(blob);
    });
  }

  function enviarUm(id) {
    var p = A.Pesagem && A.Pesagem.acharHist(id);
    if (!p) { delete fila[id]; salvar(); return Promise.resolve(false); } // apagada do histórico: nada a enviar
    var r = A.Pesagem.resumo(p), g = Contas.nomeGrupo(p.separar), ab = Contas.resultadoAbate(r, p.abate), nomePdf = '', v = (fila[id] || {}).v;
    // se a pesagem for finalizada de novo durante o envio, esta resposta é da versão velha: não mexe na fila
    function mudou() { return (fila[id] || {}).v !== v; }
    return A.PDF.gerar(p, r).then(function (pdf) {
      nomePdf = pdf.nome;
      return base64(pdf.blob);
    }).then(function (b64) {
      var corpo = {
        chave: C.envioChave, id: p.id, versao: A.VERSAO, nome: nomePdf, pdf: b64,
        fazenda: p.fazenda, data: A.dataBR(p.data), tecnico: p.tecnico, destino: p.destino, balanca: p.balanca,
        rend: arred(Contas.lerNumero(p.rend), 2), horaIni: p.horaIni, horaFim: p.horaFim,
        separar: g.Nome, // "Lote" (a pasto) ou "Baia" (confinamento)
        resumo: {
          cab: r.cab, kgTot: arred(r.kgTot, 1), mediaKg: arred(r.mediaKg, 1), mediaArr: arred(r.mediaArr, 2),
          arroba: isFinite(r.arroba) ? r.arroba : '', valorTot: arred(r.valorTot, 2),
          lotes: r.lotes.map(function (l) { return (l.chave ? g.Nome + ' ' + l.lote : 'Sem ' + g.nome) + ': ' + l.cab + ' cab., média ' + A.nf(l.mediaKg, 1) + ' kg'; }).join(' | '),
          racas: r.temRaca ? r.racas.map(function (x) { return (x.chave ? x.raca : 'Sem raça') + ': ' + x.cab + ' cab., média ' + A.nf(x.mediaKg, 1) + ' kg'; }).join(' | ') : ''
        },
        animais: p.animais.map(function (a) { return { n: a.n, lote: a.lote, raca: a.raca || '', brinco: a.brinco, anca: a.anca || '', peso: a.peso, obs: a.obs }; })
      };
      if (ab.ok) { // resultado do abate, quando já lançado
        corpo.abate = { cab: ab.cab, carcacaKg: arred(ab.carcKg, 1), arrobas: arred(ab.arr, 2), rendimento: arred(ab.rend, 2),
          arroba: isFinite(ab.arroba) ? arred(ab.arroba, 2) : '', bonificacao: ab.bonif || '', descontos: ab.desc ? arred(ab.desc, 2) : '',
          valorTotal: arred(ab.total, 2) };
      }
      // Sem cabeçalho próprio: assim o navegador manda direto, sem consulta prévia (o Google não aceita a consulta)
      return fetch(C.envioUrl, { method: 'POST', body: JSON.stringify(corpo), redirect: 'follow', cache: 'no-store' });
    }).then(function (resp) {
      if (!resp.ok) throw new Error('o receptor respondeu ' + resp.status);
      return resp.text().then(function (t) {
        try { return JSON.parse(t); } catch (e) { throw new Error('resposta estranha do receptor'); }
      });
    }).then(function (j) {
      if (!j || !j.ok) throw new Error(j && j.erro ? j.erro : 'o receptor recusou');
      if (mudou()) return false;
      fila[id] = { estado: 'enviada', enviadaEm: new Date().toISOString(), link: j.link || '', v: v };
      salvar(); A.avisar('envio-mudou');
      return true;
    }).catch(function (err) { // pega qualquer falha acima, inclusive a recusa do receptor
      if (mudou()) return false;
      var f = fila[id] || {}, semRede = !navigator.onLine;
      fila[id] = {
        estado: semRede ? 'pendente' : 'erro', tentativas: (f.tentativas || 0) + 1, v: v,
        erro: semRede ? '' : (err && err.name === 'TypeError' ? 'sem resposta do receptor' : String((err && err.message) || err).slice(0, 80))
      };
      salvar(); A.avisar('envio-mudou');
      return false;
    });
  }

  function enviarPendentes() {
    if (!ligado() || !navigator.onLine) return Promise.resolve(0);
    if (enviando) { deNovo = true; return Promise.resolve(0); }
    var ids = Object.keys(fila).filter(function (id) { return fila[id].estado !== 'enviada'; });
    if (!ids.length) return Promise.resolve(0);
    enviando = true; faixa();
    var enviadas = 0, seq = Promise.resolve();
    ids.forEach(function (id) { seq = seq.then(function () { return enviarUm(id).then(function (ok) { if (ok) enviadas++; }); }); });
    function fim() {
      enviando = false; faixa();
      if (deNovo) { deNovo = false; setTimeout(enviarPendentes, 300); } // o que chegou durante o envio vai logo em seguida
      return enviadas;
    }
    return seq.then(function () {
      if (enviadas) A.toast(enviadas === 1 ? 'Pesagem enviada para a Produção ✓' : enviadas + ' pesagens enviadas para a Produção ✓');
      return fim();
    }, fim);
  }

  // d.pdfPronto: o PDF que a tela está gerando; espera ele terminar para não gerar dois ao mesmo tempo
  A.ouvir('pesagem-finalizada', function (d) {
    if (!ligado() || !d || !d.p) return;
    fila[d.p.id] = { estado: 'pendente', tentativas: 0, v: ((fila[d.p.id] || {}).v || 0) + 1 };
    salvar(); A.avisar('envio-mudou');
    if (!navigator.onLine) { A.toast('Sem internet agora: a pesagem vai para a Produção sozinha quando o celular tiver sinal.'); return; }
    Promise.resolve(d.pdfPronto).then(function () { enviarPendentes(); }, function () { enviarPendentes(); });
  });
  A.ouvir('envio-mudou', faixa);
  A.ouvir('historico-mudou', faixa);
  A.ouvir('iniciar', function () {
    if (!ligado()) return;
    // tira da fila o que não está mais no histórico (apagado pela pessoa)
    var mudou = false;
    Object.keys(fila).forEach(function (id) { if (!A.Pesagem || !A.Pesagem.acharHist(id)) { delete fila[id]; mudou = true; } });
    if (mudou) salvar();
    A.$('pend-btn').addEventListener('click', enviarAgora);
    document.addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('button[data-enviar]') : null;
      if (b) enviarAgora();
    });
    window.addEventListener('online', function () { faixa(); enviarPendentes(); });
    window.addEventListener('offline', faixa);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') enviarPendentes(); });
    setInterval(enviarPendentes, 5 * 60 * 1000);
    setTimeout(enviarPendentes, 3000);
    faixa();
  });

  A.Envio = { ligado: ligado, rotulo: rotulo, pendente: pendente, naoEnviadas: naoEnviadas, enviarPendentes: enviarPendentes, enviarAgora: enviarAgora, fila: function () { return fila; } };
})();
