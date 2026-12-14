/* Base do aplicativo: dados salvos no celular, abas, arroba do dia, instalação, atualização automática e avisos.
   As telas ficam em calc.js (ágio), leilao.js e pesagem.js; as contas em contas.js. */
(function () {
  'use strict';

  var VERSAO = '__VERSAO__';       // trocado na montagem (ferramentas/montar.js) pela versão e pelo commit
  var COMPILADO = '__COMPILADO__'; // data e hora da montagem
  var CHAVE = 'calcProducao.v1';
  var PADRAO = {
    aba: 'agio',
    campos: {},
    un: {
      'ag-papel': 'compra', 'ag-kgUn': 'kg', 'ag-vpesoUn': 'arr', 'pa-consUn': 'pct',
      'l-cat': 'bezerro', 'l-lanceUn': 'cab',
      'lr-bezerroUn': 'arr', 'lr-bezerraUn': 'arr', 'lr-garroteUn': 'arr', 'lr-novilhaUn': 'arr',
      'lr-boiUn': 'arr', 'lr-vacaUn': 'arr', 'lr-touroUn': 'cab', 'lr-matrizUn': 'cab'
    }
  };
  var ABAS = ['agio', 'leilao', 'pesagem', 'pasto'];
  var SUF = {
    lance: { cab: 'por cab.', parc: 'por parcela', kg: 'por kg', arr: 'por @' },
    preco: { kg: 'por kg', arr: 'por @', cab: 'por cabeça' },
    peso: { arr: '@', kg: 'kg' },
    consumo: { pct: '% do PV', g: 'g' }
  };

  function $(id) { return document.getElementById(id); }
  function ler(k, padrao) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; } }
  function gravar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  var est = ler(CHAVE, null);
  if (!est || typeof est !== 'object') est = {};
  est.campos = Object.assign({}, PADRAO.campos, est.campos || {});
  est.un = Object.assign({}, PADRAO.un, est.un || {});
  est.abertos = est.abertos || {};
  est.unManual = est.unManual || {}; // unidades escolhidas à mão (aí o app não troca sozinho)
  // telas que saíram em dez/2026: Compra e Venda (viraram a aba Ágio) e as condições do leilão (comissão, juros, prazo...)
  [est.campos, est.un, est.unManual, est.abertos].forEach(function (o) {
    Object.keys(o).forEach(function (k) {
      if (/^(c|v|p|d-c|d-v)-/.test(k) || ['l-rend', 'l-nparc', 'l-dia1', 'l-interv', 'l-juros', 'l-com', 'l-nome', 'l-papel', 'l-pag', 'd-l-cond'].indexOf(k) >= 0) delete o[k];
    });
  });
  if (ABAS.indexOf(est.aba) < 0) est.aba = PADRAO.aba;
  var avisouFalhaGravar = false;
  function salvar() {
    if (!gravar(CHAVE, est) && !avisouFalhaGravar) { avisouFalhaGravar = true; toast('Não deu para salvar neste aparelho (memória cheia ou modo anônimo).'); }
  }

  /* ---------- formatação ---------- */
  function nf(x, d) { if (typeof x !== 'number' || !isFinite(x)) return '—'; d = d == null ? 2 : d; return x.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  // número só com as casas que precisa: 5 → "5"; 2,5 → "2,5"; 2,25 → "2,25"
  function nfx(x, max) {
    if (typeof x !== 'number' || !isFinite(x)) return '—';
    max = max == null ? 2 : max;
    for (var d = 0; d < max; d++) { var m = Math.pow(10, d); if (Math.abs(x * m - Math.round(x * m)) < 1e-9) return nf(x, d); }
    return nf(x, max);
  }
  function sinal(x) { return x >= 0.005 ? '+' : (x <= -0.005 ? '−' : ''); }
  function brl(x) { return isFinite(x) ? 'R$ ' + nf(x) : '—'; }
  function brlS(x) { return isFinite(x) ? sinal(x) + 'R$ ' + nf(Math.abs(x)) : '—'; }
  function pctS(x) { return isFinite(x) ? sinal(x) + nf(Math.abs(x)) + '%' : '—'; }
  function cabTxt(q) { var inteiro = Math.round(q) === q; return nf(q, inteiro ? 0 : 1) + (q === 1 ? ' cabeça' : ' cabeças'); }
  function num(id) { var el = $(id); return el ? Contas.lerNumero(el.value) : NaN; }
  // campo do alto: a arroba do dia (R$/@ do boi gordo) ou, a partir de R$ 1.000, o valor do animal (R$ por cabeça)
  function base() { var v = num('arrobaDia'); return { valor: v, un: Contas.unidadeBase(v) }; }
  function lista(a) { return a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1]; }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function lin(rotulo, valor, cls) { return '<div class="lin' + (cls ? ' ' + cls : '') + '"><span>' + rotulo + '</span><b>' + valor + '</b></div>'; }
  function ver(tipo, chip, titulo, sub) { return '<div class="ver ' + tipo + '"><div class="chip">' + chip + '</div><div class="t">' + titulo + '</div>' + (sub ? '<div class="s">' + sub + '</div>' : '') + '</div>'; }
  function avisos(l) { return (l || []).map(function (a) { return '<div class="aviso">' + esc(a) + '</div>'; }).join(''); }
  function vazio(falta, inicio) { return '<p class="vazio">' + (inicio || 'Preencha ') + lista(falta) + ' para ver o resultado.</p>'; }
  function hoje() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function hora() { var d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function dataBR(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }

  /* ---------- avisos rápidos e confirmação com dois toques ---------- */
  var tt;
  function toast(m) { var t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('on'); }, 2800); }
  var confirmando = {};
  function doisToques(chave, botao, textoConfirma, acao) {
    var c = confirmando[chave];
    if (c) { clearTimeout(c.t); botao.textContent = c.orig; botao.classList.remove('perigo'); delete confirmando[chave]; acao(); return; }
    var orig = botao.textContent;
    botao.textContent = textoConfirma; botao.classList.add('perigo');
    confirmando[chave] = { orig: orig, t: setTimeout(function () { botao.textContent = orig; botao.classList.remove('perigo'); delete confirmando[chave]; }, 4000) };
  }

  /* ---------- eventos entre as telas ---------- */
  var ouvintes = {};
  function ouvir(ev, fn) { (ouvintes[ev] = ouvintes[ev] || []).push(fn); }
  function avisar(ev, dado) { (ouvintes[ev] || []).forEach(function (fn) { try { fn(dado); } catch (e) { console.error(e); } }); }

  /* ---------- compartilhar texto (WhatsApp etc.) ---------- */
  function copiar(texto) {
    function velho() {
      var ta = document.createElement('textarea'); ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta); toast(ok ? 'Resultado copiado. É só colar no WhatsApp.' : 'Não deu para copiar neste aparelho.');
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(texto).then(function () { toast('Resultado copiado. É só colar no WhatsApp.'); }, velho);
    else velho();
  }
  function compartilharTexto(texto) {
    if (navigator.share) { navigator.share({ title: 'Calculadora Produção', text: texto }).catch(function (e) { if (e && e.name !== 'AbortError') copiar(texto); }); return; }
    copiar(texto);
  }

  /* ---------- campos ---------- */
  function marcarSeg(seg) {
    var k = seg.getAttribute('data-un'), v = est.un[k];
    seg.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === v)); });
    document.querySelectorAll('[data-suf="' + k + '"]').forEach(function (sp) { var m = SUF[sp.getAttribute('data-mapa')]; sp.textContent = m ? (m[v] || '') : ''; });
    document.querySelectorAll('input[data-un="' + k + '"]').forEach(function (inp) { var ph = inp.getAttribute('data-ph-' + v); if (ph) inp.placeholder = ph; });
  }
  function ehCampoGeral(el) { return el && el.tagName === 'INPUT' && el.id && !el.hasAttribute('data-pz') && !el.hasAttribute('data-pzr'); }
  /* Unidade automática (campos com data-auto): pelo valor digitado, o app marca por kg, por @ ou por cabeça (preço) ou,
     com data-auto-regra="peso", @ ou kg vivo (peso na venda: abaixo de 60, @).
     Enquanto digita, só sobe (kg → @ → cabeça), para não ficar trocando a cada número; ao sair do campo, acerta de vez.
     Valor novo (o campo estava vazio ou foi trocado inteiro): a primeira tecla já escolhe, para cima ou para baixo
     ("14" vira por kg na hora, mesmo que antes estivesse por @). Se a pessoa toca na unidade, vale a escolha dela até
     apagar o campo. */
  var ORDEM_UN = { kg: 0, arr: 1, cab: 2 }, ORDEM_PESO = { arr: 0, kg: 1 };
  function unidadeAuto(inp, final) {
    var k = inp.getAttribute('data-auto');
    if (!k || est.unManual[k]) return false;
    var peso = inp.getAttribute('data-auto-regra') === 'peso', ordem = peso ? ORDEM_PESO : ORDEM_UN;
    var u = peso ? Contas.unidadePeso(num(inp.id)) : Contas.unidadeProvavel(num(inp.id)), atual = est.un[k];
    if (!u || u === atual || (!final && ordem[u] < ordem[atual])) return false;
    est.un[k] = u;
    var seg = document.querySelector('.seg[data-un="' + k + '"]'); if (seg) marcarSeg(seg);
    return true;
  }
  function aplicarCampos() {
    document.querySelectorAll('input[id]').forEach(function (inp) { if (ehCampoGeral(inp) && est.campos[inp.id] != null) inp.value = est.campos[inp.id]; });
    document.querySelectorAll('input[data-auto]').forEach(function (inp) { unidadeAuto(inp, true); }); // acerta valores já salvos na unidade errada
    document.querySelectorAll('.seg[data-un]').forEach(marcarSeg);
    document.querySelectorAll('details[id]').forEach(function (d) { if (est.abertos[d.id] != null) d.open = !!est.abertos[d.id]; });
  }
  function definir(id, valor) { var el = $(id); if (el) el.value = valor; est.campos[id] = valor; salvar(); avisar('campos'); }
  function definirUn(k, v) {
    est.un[k] = v;
    var seg = document.querySelector('.seg[data-un="' + k + '"]'); if (seg) marcarSeg(seg);
    salvar(); avisar('campos');
  }
  function limparCampos(prefixos) {
    document.querySelectorAll('input[id]').forEach(function (inp) {
      if (!ehCampoGeral(inp)) return;
      if (prefixos.some(function (p) { return inp.id.indexOf(p) === 0; })) {
        inp.value = PADRAO.campos[inp.id] || ''; est.campos[inp.id] = inp.value;
        if (inp.hasAttribute('data-auto')) delete est.unManual[inp.getAttribute('data-auto')];
      }
    });
    salvar(); avisar('campos');
  }

  function mostrarQuando() {
    var el = $('arroba-quando'), b = base(), cab = b.un === 'cab';
    $('arroba-rot').textContent = cab ? 'Valor do animal' : 'Arroba do dia';
    $('arroba-suf').textContent = cab ? 'por cabeça' : 'por @';
    el.className = 'dica';
    if (!(b.valor > 0) || !est.arrobaQuando) { el.textContent = 'Boi gordo (R$ por @) ou valor do animal (R$ por cabeça).'; return; }
    var d = new Date(est.arrobaQuando), agora = new Date(), antes = cab ? 'O leilão compara por cabeça. ' : '';
    if (d.toDateString() === agora.toDateString()) {
      el.textContent = antes + (cab ? 'Preenchido' : 'Atualizada') + ' hoje às ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + '.';
    } else {
      el.textContent = antes + (cab ? 'Preenchido' : 'Preenchida') + ' em ' + d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + '. Confira ' + (cab ? 'o valor' : 'a cotação') + ' de hoje.';
      el.className = 'dica alerta';
    }
  }

  /* ---------- abas ---------- */
  function trocarAba(aba, inicio) {
    est.aba = ABAS.indexOf(aba) >= 0 ? aba : 'agio';
    ABAS.forEach(function (a) {
      var on = a === est.aba, b = $('aba-' + a), pn = $('painel-' + a);
      if (!b || !pn) return;
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      pn.hidden = !on;
    });
    if (!inicio) { salvar(); window.scrollTo({ top: 0 }); }
    avisar('aba');
  }

  /* ---------- instalar na tela inicial ---------- */
  var pedidoInstalar = null;
  function emApp() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
  function dentroDeOutraPagina() { try { return window.self !== window.top; } catch (e) { return true; } }
  function mostrarInstalar() {
    var c = $('instalar');
    if (emApp() || est.instalarFechado || dentroDeOutraPagina()) { c.hidden = true; return; }
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    c.hidden = false; $('inst-ios').hidden = !ios; $('inst-android').hidden = ios; $('inst-botao').hidden = !pedidoInstalar;
  }
  window.addEventListener('beforeinstallprompt', function (ev) { ev.preventDefault(); pedidoInstalar = ev; mostrarInstalar(); });
  window.addEventListener('appinstalled', function () { $('instalar').hidden = true; toast('Aplicativo instalado na tela inicial.'); });

  /* ---------- faixa no topo (atualização ou erro) ---------- */
  function mostrarFaixa(texto, botao, acao, erro) {
    var f = $('faixa'); $('faixa-txt').textContent = texto; $('faixa-btn').textContent = botao;
    f.className = 'faixa' + (erro ? ' erro' : ''); f.hidden = false; $('faixa-btn').onclick = acao;
  }
  var mostrouErro = false;
  function erroGeral(msg, arquivo) {
    if (mostrouErro) return;
    if (arquivo && arquivo.indexOf(location.origin) !== 0) return; // erro de fora do aplicativo
    mostrouErro = true;
    mostrarFaixa('Algo deu errado no aplicativo (' + String(msg || '').slice(0, 80) + '). Seus dados estão salvos.', 'Recarregar', function () { location.reload(); }, true);
  }
  window.addEventListener('error', function (ev) { erroGeral(ev.message, ev.filename || location.href); });
  window.addEventListener('unhandledrejection', function (ev) { erroGeral(ev.reason && ev.reason.message ? ev.reason.message : String(ev.reason), location.href); });

  /* ---------- funcionar sem internet e se atualizar sozinho ---------- */
  function podeRecarregar() { var a = document.activeElement; return !(a && a.tagName === 'INPUT'); }
  function registrarSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
    if (dentroDeOutraPagina()) return;
    var tinhaControle = !!navigator.serviceWorker.controller, recarregando = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!tinhaControle) { tinhaControle = true; return; } // primeira instalação: já está na versão certa
      if (recarregando) return;
      function recarregar() { recarregando = true; location.reload(); }
      if (podeRecarregar()) recarregar();
      else mostrarFaixa('Versão nova do aplicativo pronta.', 'Atualizar agora', recarregar);
    });
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      function checar() { reg.update().catch(function () {}); }
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') checar(); });
      setInterval(checar, 30 * 60 * 1000);
    }).catch(function () {});
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  }

  function rodape() {
    var d = new Date(COMPILADO), quando = isNaN(d) ? '' : ' de ' + d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    $('rodape').textContent = 'Produção Consultoria Rural · versão ' + VERSAO + quando + ' · funciona sem internet';
    if (est.versaoVista && est.versaoVista !== VERSAO) setTimeout(function () { toast('Aplicativo atualizado para a versão ' + VERSAO + '.'); }, 600);
    if (est.versaoVista !== VERSAO) { est.versaoVista = VERSAO; salvar(); }
  }

  /* ---------- ligações ---------- */
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!ehCampoGeral(t)) return;
    var antes = String(est.campos[t.id] == null ? '' : est.campos[t.id]).trim(), agora = t.value.trim();
    est.campos[t.id] = t.value;
    if (t.id === 'arrobaDia') { est.arrobaQuando = Date.now(); mostrarQuando(); salvar(); avisar('arroba'); avisar('campos'); return; }
    if (t.hasAttribute('data-auto')) {
      if (!agora) delete est.unManual[t.getAttribute('data-auto')];
      else unidadeAuto(t, !antes || (agora.indexOf(antes) !== 0 && antes.indexOf(agora) !== 0)); // valor novo: escolhe de novo
    }
    salvar(); avisar('campos');
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest ? ev.target.closest('button') : null;
    if (!b) return;
    var seg = b.closest('.seg[data-un]');
    if (seg) {
      var k = seg.getAttribute('data-un');
      est.un[k] = b.getAttribute('data-v');
      if (document.querySelector('input[data-auto="' + k + '"]')) est.unManual[k] = true; // escolheu à mão: o app não troca mais
      marcarSeg(seg); salvar(); avisar('campos'); return;
    }
    if (b.hasAttribute('data-aba')) { trocarAba(b.getAttribute('data-aba')); return; }
    if (b.id === 'inst-fechar') { est.instalarFechado = true; salvar(); $('instalar').hidden = true; return; }
    if (b.id === 'inst-botao' && pedidoInstalar) { pedidoInstalar.prompt(); pedidoInstalar.userChoice.finally(function () { pedidoInstalar = null; mostrarInstalar(); }); }
  });
  // ao sair do campo, a unidade automática acerta de vez (também para baixo: cabeça → @ → kg).
  // focusout, e não change: se a pessoa volta ao valor de antes, o change não dispara e a unidade ficaria errada
  document.addEventListener('focusout', function (ev) {
    var t = ev.target;
    if (!ehCampoGeral(t) || !t.hasAttribute('data-auto')) return;
    if (unidadeAuto(t, true)) { salvar(); avisar('campos'); }
  });
  // Enter passa para o próximo campo visível (no celular, o botão "próximo" do teclado)
  document.addEventListener('keydown', function (ev) {
    var t = ev.target;
    if (ev.key !== 'Enter' || !t || t.tagName !== 'INPUT' || t.hasAttribute('data-enter-proprio')) return;
    ev.preventDefault();
    var todos = [].slice.call(document.querySelectorAll('input')).filter(function (i) { return i.offsetParent !== null && !i.disabled; });
    var k = todos.indexOf(t);
    if (k >= 0 && k < todos.length - 1) todos[k + 1].focus(); else t.blur();
  });
  document.querySelectorAll('details[id]').forEach(function (d) {
    d.addEventListener('toggle', function () { est.abertos[d.id] = d.open; salvar(); });
  });

  window.App = {
    VERSAO: VERSAO, est: est, salvar: salvar, ler: ler, gravar: gravar, $: $,
    nf: nf, nfx: nfx, brl: brl, brlS: brlS, pctS: pctS, cabTxt: cabTxt, num: num, lista: lista, esc: esc,
    lin: lin, ver: ver, avisos: avisos, vazio: vazio, hoje: hoje, hora: hora, dataBR: dataBR,
    toast: toast, doisToques: doisToques, ouvir: ouvir, avisar: avisar, compartilharTexto: compartilharTexto,
    limparCampos: limparCampos, trocarAba: trocarAba, definir: definir, definirUn: definirUn, padraoCampo: function (id) { return PADRAO.campos[id] || ''; },
    base: base, arroba: function () { var b = base(); return b.un === 'arr' ? b.valor : NaN; } // só a arroba do dia (R$/@)
  };

  // Começo: as telas (calc.js, leilao.js, pesagem.js) se ligam em App antes do DOMContentLoaded e recebem 'iniciar'.
  document.addEventListener('DOMContentLoaded', function () {
    aplicarCampos();
    mostrarQuando();
    rodape();
    avisar('iniciar');
    trocarAba(est.aba, true);
    mostrarInstalar();
    registrarSW();
  });
})();
