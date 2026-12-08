/* Envio das pesagens finalizadas para a pasta "Aplicativo - Pesagens" no Google Drive da Produção
   (receptor: ferramentas/receptor-pesagens.gs, publicado como App da Web na conta Google da Produção).
   Fila no celular: sem internet, a pesagem fica "aguardando" e vai sozinha quando o sinal voltar.
   Desligado enquanto config.js não tiver o endereço do receptor. */
(function () {
  'use strict';
  var A = window.App, C = window.CONFIG || {};
  var CH = 'calcProducao.envios.v1';
  var fila = A.ler(CH, {}) || {}; // id da pesagem -> { estado: 'pendente' | 'enviada' | 'erro', tentativas, erro, link, enviadaEm }
  var enviando = false;

  function ligado() { return typeof C.envioUrl === 'string' && (/^https:\/\//.test(C.envioUrl) || /^http:\/\/localhost[:/]/.test(C.envioUrl)); }
  function salvar() { A.gravar(CH, fila); }
  function arred(x, d) { return isFinite(x) ? Math.round(x * Math.pow(10, d)) / Math.pow(10, d) : ''; }

  function rotulo(id) {
    var f = fila[id];
    if (!ligado() || !f) return '';
    if (f.estado === 'enviada') return '<br><span class="env ok">✓ enviada para a Produção</span>';
    if (f.estado === 'erro') return '<br><span class="env erro">ainda não enviada: ' + A.esc(f.erro || 'erro') + ' (tenta de novo sozinho)</span>';
    return '<br><span class="env pend">aguardando internet para enviar à Produção</span>';
  }
  function pendente(id) { var f = fila[id]; return ligado() && !!f && f.estado !== 'enviada'; }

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
    var r = A.Pesagem.resumo(p), nomePdf = '';
    return A.PDF.gerar(p, r).then(function (pdf) {
      nomePdf = pdf.nome;
      return base64(pdf.blob);
    }).then(function (b64) {
      var corpo = {
        chave: C.envioChave, id: p.id, versao: A.VERSAO, nome: nomePdf, pdf: b64,
        fazenda: p.fazenda, data: A.dataBR(p.data), tecnico: p.tecnico, destino: p.destino, balanca: p.balanca,
        rend: arred(Contas.lerNumero(p.rend), 2), horaIni: p.horaIni, horaFim: p.horaFim,
        resumo: {
          cab: r.cab, kgTot: arred(r.kgTot, 1), mediaKg: arred(r.mediaKg, 1), mediaArr: arred(r.mediaArr, 2),
          arroba: isFinite(r.arroba) ? r.arroba : '', valorTot: arred(r.valorTot, 2),
          lotes: r.lotes.map(function (l) { return (l.chave ? 'Lote ' + l.lote : 'Sem lote') + ': ' + l.cab + ' cab., média ' + A.nf(l.mediaKg, 1) + ' kg'; }).join(' | ')
        },
        animais: p.animais.map(function (a) { return { n: a.n, lote: a.lote, brinco: a.brinco, peso: a.peso, obs: a.obs }; })
      };
      // Sem cabeçalho próprio: assim o navegador manda direto, sem consulta prévia (o Google não aceita a consulta)
      return fetch(C.envioUrl, { method: 'POST', body: JSON.stringify(corpo), redirect: 'follow', cache: 'no-store' });
    }).then(function (resp) {
      if (!resp.ok) throw new Error('o receptor respondeu ' + resp.status);
      return resp.text().then(function (t) {
        try { return JSON.parse(t); } catch (e) { throw new Error('resposta estranha do receptor'); }
      });
    }).then(function (j) {
      if (!j || !j.ok) throw new Error(j && j.erro ? j.erro : 'o receptor recusou');
      fila[id] = { estado: 'enviada', enviadaEm: new Date().toISOString(), link: j.link || '' };
      salvar(); A.avisar('envio-mudou');
      return true;
    }).catch(function (err) { // pega qualquer falha acima, inclusive a recusa do receptor
      var f = fila[id] || {}, semRede = !navigator.onLine;
      fila[id] = {
        estado: semRede ? 'pendente' : 'erro', tentativas: (f.tentativas || 0) + 1,
        erro: semRede ? '' : (err && err.name === 'TypeError' ? 'sem resposta do receptor' : String((err && err.message) || err).slice(0, 80))
      };
      salvar(); A.avisar('envio-mudou');
      return false;
    });
  }

  function enviarPendentes() {
    if (!ligado() || enviando || !navigator.onLine) return Promise.resolve(0);
    var ids = Object.keys(fila).filter(function (id) { return fila[id].estado !== 'enviada'; });
    if (!ids.length) return Promise.resolve(0);
    enviando = true;
    var enviadas = 0, seq = Promise.resolve();
    ids.forEach(function (id) { seq = seq.then(function () { return enviarUm(id).then(function (ok) { if (ok) enviadas++; }); }); });
    return seq.then(function () {
      enviando = false;
      if (enviadas) A.toast(enviadas === 1 ? 'Pesagem enviada para a Produção ✓' : enviadas + ' pesagens enviadas para a Produção ✓');
      return enviadas;
    }, function () { enviando = false; return enviadas; });
  }

  A.ouvir('pesagem-finalizada', function (d) {
    if (!ligado() || !d || !d.p) return;
    fila[d.p.id] = { estado: 'pendente', tentativas: 0 };
    salvar(); A.avisar('envio-mudou');
    if (!navigator.onLine) { A.toast('Sem internet agora: a pesagem vai para a Produção sozinha quando o celular tiver sinal.'); return; }
    enviarPendentes();
  });
  A.ouvir('iniciar', function () {
    if (!ligado()) return;
    window.addEventListener('online', function () { enviarPendentes(); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') enviarPendentes(); });
    setInterval(enviarPendentes, 5 * 60 * 1000);
    setTimeout(enviarPendentes, 3000);
  });

  A.Envio = { ligado: ligado, rotulo: rotulo, pendente: pendente, enviarPendentes: enviarPendentes, fila: function () { return fila; } };
})();
