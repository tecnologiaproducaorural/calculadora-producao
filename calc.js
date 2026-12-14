/* Tela de ÁGIO (Geraldo e Gustavo, 09/12/2026; melhorias do Gustavo, 14/12/2026). Uma tela só para compra e venda,
   porque a conta é a mesma. O preço vai por kg vivo, por @ ou por cabeça (o app reconhece pelo valor, como nas referências
   do Leilão; Contas.precoReposicao) e a arroba do dia fica no alto: valor da @ = preço do kg × 30 (rendimento de 50%, como
   na reposição e nas referências de mercado); ágio = valor da @ ÷ arroba do dia (1,3125 = 31,25% de ágio).
   Semáforo pela referência do mercado (Contas.semaforoAgio): comprando, até a referência verde, até 5 pontos acima
   amarelo, mais que isso vermelho; vendendo, ao contrário. A referência fica salva para cada categoria (est.agioRefs),
   com o dia em que foi digitada (est.agioRefsData); com mais de 30 dias, o app avisa para conferir.
   Com o peso médio: valor e ágio por cabeça e a relação de troca. Comprando, o quadro "Até a venda" mostra a diluição do
   ágio (Contas.diluicaoAgio) e quanto pode pagar (Contas.compra com a projeção). */
(function () {
  'use strict';
  var A = window.App, $ = A.$, nf = A.nf, nfx = A.nfx, brl = A.brl, lin = A.lin;
  var texto = null; // o que o "Compartilhar" manda
  var CATS = { bezerro: 'Bezerro', garrote: 'Garrote', boi: 'Boi magro', bezerra: 'Bezerra', novilha: 'Novilha', vaca: 'Vaca magra' };
  var DE = { bezerro: 'do bezerro', garrote: 'do garrote', boi: 'do boi magro', bezerra: 'da bezerra', novilha: 'da novilha', vaca: 'da vaca magra' };
  var PLURAL = { bezerro: 'bezerros', garrote: 'garrotes', boi: 'bois magros', bezerra: 'bezerras', novilha: 'novilhas', vaca: 'vacas magras' };
  var TIPO = { verde: 'ganha', amarelo: 'atencao', vermelho: 'perde' };
  var UN_TXT = { kg: 'por kg', arr: 'por @', cab: 'por cabeça' };
  var REF_DIAS = 30; // referência com mais de 30 dias: o app avisa para conferir no boletim
  var RESUMO_VENDA = 'quanto pagar e diluição do ágio';
  var catVista; // categoria que está na tela: a referência do campo é dela

  function semEspacoDuro(t) { return t.split(String.fromCharCode(160)).join(' '); } // tira o espaço especial de R$ (160)
  // valor principal e, embaixo, o detalhe em letra menor
  function duas(principal, detalhe) { return principal + '<small>' + detalhe + '</small>'; }
  function pctTxt(x) { return (x < 0 ? '−' : '') + nfx(Math.abs(x), 2) + '%'; }
  function mesesTxt(m) { return nfx(m, 1) + (m === 1 ? ' mês' : ' meses'); }
  function categoria() { var c = A.est.un['ag-cat']; return CATS[c] ? c : ''; }
  function unPreco() { var u = A.est.un['ag-kgUn']; return u === 'arr' || u === 'cab' ? u : 'kg'; }

  /* ---------- dia em que a referência de cada categoria foi digitada ---------- */
  function datas() { return A.est.agioRefsData || (A.est.agioRefsData = {}); }
  function chaveData(cat) { return cat || '_'; } // '_' = referência digitada antes de escolher a categoria
  function dataTxt(ms) { return new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }); }
  function diasDesde(ms) { var a = new Date(ms), b = new Date(); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); return Math.round((b - a) / 86400000); }
  function marcarDataRef() { datas()[chaveData(categoria())] = Date.now(); A.salvar(); }
  function mostrarDataRef() {
    var el = $('ag-ref-quando'), cat = categoria(), ms = datas()[chaveData(cat)];
    if (!$('ag-ref').value.trim() || !ms) { el.hidden = true; return; }
    var d = diasDesde(ms), quem = 'Referência' + (cat ? ' ' + DE[cat] : '');
    el.hidden = false;
    if (d > REF_DIAS) {
      el.className = 'dica alerta';
      el.textContent = quem + ' digitada em ' + dataTxt(ms) + ' (' + d + ' dias). Confira no boletim e digite de novo.';
    } else {
      el.className = 'dica';
      el.textContent = quem + ' digitada ' + (d <= 0 ? 'hoje' : (d === 1 ? 'ontem' : 'em ' + dataTxt(ms))) + '.';
    }
  }
  // referências de antes desta versão (sem data): contam a partir de hoje
  function datarAntigas() {
    var refs = A.est.agioRefs || {}, ds = datas(), mudou = false, agora = Date.now();
    Object.keys(refs).forEach(function (k) { if (String(refs[k] || '').trim() && !ds[k]) { ds[k] = agora; mudou = true; } });
    if (!categoria() && $('ag-ref').value.trim() && !ds._) { ds._ = agora; mudou = true; }
    if (mudou) A.salvar();
  }

  /* Referência por categoria: ao trocar a categoria, guarda a do campo e mostra a da nova (vazia, se nunca foi digitada).
     Na primeira escolha, a referência que já estava no campo (de antes das categorias) fica com a categoria escolhida,
     com a data dela. Devolve true quando trocou o campo (aí calcular roda de novo, pelo aviso de 'campos'). */
  function trocarRef() {
    var cat = categoria(), refs = A.est.agioRefs || (A.est.agioRefs = {}), campo = $('ag-ref');
    if (catVista === undefined) catVista = cat;
    if (cat === catVista) {
      if (cat && refs[cat] !== campo.value) { refs[cat] = campo.value; A.salvar(); }
      return false;
    }
    var primeira = !Object.keys(refs).length, ds = datas();
    if (catVista) refs[catVista] = campo.value;
    var v = refs[cat] != null ? refs[cat] : (primeira ? campo.value : '');
    if (primeira && refs[cat] == null && ds._ && !ds[cat]) ds[cat] = ds._;
    catVista = cat;
    refs[cat] = v; A.salvar();
    if (v === campo.value) return false;
    A.definir('ag-ref', v);
    return true;
  }

  function calcular() {
    if (trocarRef()) return;
    var el = $('agio-res'), v = A.num('ag-kg'), un = unPreco(), refPct = A.num('ag-ref'), peso = A.num('ag-peso'), b = A.base();
    var compra = A.est.un['ag-papel'] !== 'venda', cat = categoria(), nomeCat = cat ? CATS[cat] : '';
    texto = null;
    mostrarDataRef();
    $('d-ag-venda').hidden = !compra; // até a venda: só para quem compra
    if (!(v > 0)) { el.innerHTML = ''; mostrarVenda(null); return; }
    if (b.un === 'cab' || !(b.valor > 0)) {
      el.innerHTML = '<p class="nota">' + (b.un === 'cab' ? 'No alto está o valor do animal (por cabeça). Para o ágio, digite lá a arroba do dia (R$ por @).'
        : 'Preencha a arroba do dia, no alto, para ver o ágio.') + '</p>';
      mostrarVenda(null);
      return;
    }
    var pr = Contas.precoReposicao(v, un, peso);
    if (!pr.ok) {
      el.innerHTML = '<p class="nota">Preço por cabeça: preencha o peso médio para o app achar o preço do kg e o ágio.</p>';
      mostrarVenda(null);
      return;
    }
    var kg = pr.kg, g = Contas.agioPreco({ A: b.valor, preco: pr.arr, precoUn: 'arr', rend: 50 }), pct = g.agio;
    var titulo = Math.abs(pct) < 0.005 ? 'Sem ágio' : (pct > 0 ? 'Ágio de ' : 'Deságio de ') + nf(Math.abs(pct)) + '%';
    var conta = brl(g.precoArr) + ' ÷ ' + brl(b.valor) + ' = ' + nfx(g.precoArr / b.valor, 4);
    var tipo = 'empate', chip = nomeCat || 'Ágio sobre a arroba do dia', sub = conta, linhas = '', notas = [], txt = [];

    // semáforo pela referência do mercado; a referência também vira preço: arroba × (1 + ágio) por @, e isso ÷ 30 por kg
    var ref = null, s = null;
    if (isFinite(refPct) && refPct > -100) {
      ref = { arr: b.valor * (1 + refPct / 100), nome: 'referência de ' + pctTxt(refPct) };
      ref.kg = ref.arr / 30;
      s = Contas.semaforoAgio(pct, refPct, compra);
      var difKg = kg - ref.kg, pts = Math.abs(s.pontos);
      var rotulo = s.pontos === 0 ? 'Na referência' : (s.cor === 'verde' ? 'Bom para ' + (compra ? 'comprar' : 'vender')
        : (s.cor === 'amarelo' ? 'Atenção' : (compra ? 'Caro para comprar' : 'Barato para vender')));
      tipo = TIPO[s.cor];
      chip = (nomeCat ? nomeCat + ' · ' : '') + rotulo;
      sub = s.pontos === 0 ? 'Igual à ' + ref.nome
        : brl(Math.abs(difKg)) + ' por kg ' + (difKg > 0 ? 'acima' : 'abaixo') + ' da ' + ref.nome + ' (' + nfx(pts, 2) + (pts === 1 ? ' ponto)' : ' pontos)');
      var lim = compra ? refPct + s.banda : refPct - s.banda;
      notas.push('Semáforo: ' + (compra ? 'verde até ' + pctTxt(refPct) + ', amarelo até ' + pctTxt(lim) + ', vermelho acima.'
        : 'verde de ' + pctTxt(refPct) + ' para cima, amarelo até ' + pctTxt(lim) + ', vermelho abaixo.'));
      ref.rotulo = rotulo;
    } else {
      notas.push('Digite o ágio de referência' + (cat ? ' ' + DE[cat] : '') + ' para ver o semáforo (verde, amarelo ou vermelho).');
    }

    // o preço como foi digitado e como vira @ (e kg)
    if (un === 'cab') linhas += lin('Preço do kg', duas(brl(kg), brl(v) + ' ÷ ' + nfx(peso, 1) + ' kg'));
    linhas += lin('Valor da @', duas(brl(g.precoArr), un === 'arr' ? brl(kg) + ' por kg (÷ 30)' : brl(kg) + ' por kg × 30'));
    linhas += lin('Arroba do dia', sub !== conta ? duas(brl(b.valor), conta) : brl(b.valor));
    // peso médio (opcional): valor por cabeça, quanto dele é ágio e a relação de troca
    var porCab = null, troca = null;
    if (peso > 0) {
      var arr = peso / 30, difArr = g.precoArr - b.valor;
      porCab = { valor: pr.cab, agio: difArr * arr };
      linhas += lin('Valor por cabeça', duas(brl(porCab.valor), un === 'cab' ? 'o preço digitado' : (un === 'arr' ? nfx(arr, 2) + ' @ × ' + brl(v) : nfx(peso, 1) + ' kg × ' + brl(kg))), 'forte');
      linhas += lin(porCab.agio < 0 ? 'Deságio por cabeça' : 'Ágio por cabeça', duas(brl(Math.abs(porCab.agio)), brl(Math.abs(difArr)) + ' por @ × ' + nfx(arr, 2) + ' @'));
      troca = Contas.relacaoTroca(porCab.valor, b.valor);
      if (troca) {
        linhas += lin('Relação de troca', duas(nf(troca.arrPorCab) + ' @ de boi gordo', 'por cabeça'));
        linhas += lin('Um boi de ' + troca.boi + ' @ compra', nf(troca.cabPorBoi) + ' ' + (cat ? PLURAL[cat] : 'cabeças'));
      }
    }
    if (ref) linhas += lin('Referência', duas('ágio de ' + pctTxt(refPct), brl(ref.arr) + ' por @ · ' + brl(ref.kg) + ' por kg'));
    var avisos = [];
    if (kg >= 60 || kg < 3) {
      avisos.push(un === 'kg' ? 'R$ ' + nf(kg) + ' por kg vivo está fora do comum. Confira: aqui vai o preço do kg vivo (ex.: 14,00).'
        : 'Dá R$ ' + nf(kg) + ' por kg vivo, o que está fora do comum. Confira o preço' + (un === 'cab' ? ', a unidade e o peso médio.' : ' e a unidade.'));
    } else avisos = avisos.concat(g.avisos || []);
    if (peso > 0 && (peso < 30 || peso > 1300)) avisos.push('Peso médio de ' + nfx(peso, 1) + ' kg está fora do comum. Confira.');
    el.innerHTML = A.ver(tipo, chip, titulo, sub) + '<div class="linhas">' + linhas + '</div>' +
      notas.map(function (n) { return '<p class="nota">' + n + '</p>'; }).join('') + A.avisos(avisos);

    txt = ['Calculadora Produção · Ágio' + (nomeCat ? ' · ' + nomeCat : ''),
      un === 'kg' ? 'Preço do kg vivo: ' + brl(kg) : 'Preço: ' + brl(v) + ' ' + UN_TXT[un] + ' (' + brl(kg) + ' por kg vivo)',
      'Valor da @: ' + (un === 'kg' ? brl(kg) + ' × 30 = ' : '') + brl(g.precoArr), 'Arroba do dia: ' + brl(b.valor), 'Ágio: ' + conta + ' (' + titulo.toLowerCase() + ')'];
    if (porCab) txt.push('Peso médio: ' + nfx(peso, 1) + ' kg · valor por cabeça ' + brl(porCab.valor) + ' · ' + (porCab.agio < 0 ? 'deságio' : 'ágio') + ' por cabeça ' + brl(Math.abs(porCab.agio)));
    if (troca) txt.push('Relação de troca: ' + nf(troca.arrPorCab) + ' @ de boi gordo por cabeça (um boi de ' + troca.boi + ' @ compra ' + nf(troca.cabPorBoi) + ' ' + (cat ? PLURAL[cat] : 'cabeças') + ')');
    if (ref) {
      txt.push('Referência: ágio de ' + pctTxt(refPct) + ' = ' + brl(ref.arr) + ' por @ = ' + brl(ref.kg) + ' por kg');
      txt.push('Semáforo: ' + s.cor + ' (' + ref.rotulo.toLowerCase() + ')' + (s.pontos === 0 ? '' : ': ' + sub));
    }
    var tv = mostrarVenda(compra ? { A: b.valor, peso: peso, kg: kg, agioCab: porCab ? porCab.agio : NaN } : null);
    if (tv.length) txt = txt.concat([''], tv);
    texto = semEspacoDuro(txt.join('\n'));
  }

  /* ---------- até a venda (comprando): diluição do ágio e quanto pode pagar ---------- */
  function mostrarVenda(x) {
    var el = $('ag-venda-res'), h = '', tx = [], resumo = RESUMO_VENDA;
    function fim() { el.innerHTML = h; $('ag-venda-resumo').textContent = semEspacoDuro(resumo); return tx; }
    if (!x) { h = '<p class="nota">Preencha o preço e a arroba do dia (acima) para ver até a venda.</p>'; return fim(); }
    if (!(x.peso > 0)) { h = '<p class="nota">Preencha o peso médio (acima) para ver até a venda.</p>'; return fim(); }
    var meses = A.num('ag-tempo'), vp = A.num('ag-vpeso'), vun = A.est.un['ag-vpesoUn'] === 'kg' ? 'kg' : 'arr';
    var vr = A.num('ag-vrend'), vrend = vr > 0 && vr < 100 ? vr : Contas.REND_VENDA;
    var custo = A.num('ag-custo'), varr = A.num('ag-varroba'), Av = varr > 0 ? varr : x.A, avTxt = brl(Av) + (varr > 0 ? '' : ' (a do dia)');

    // 1) diluição do ágio: quantas @ a mais (e quantos gramas por dia) pagam o ágio
    if (x.agioCab > 0.005) {
      var d = Contas.diluicaoAgio(x.agioCab, Av, meses, vrend);
      h += '<h3 class="sub">Diluição do ágio</h3><div class="linhas">';
      h += lin('Ágio pago por cabeça', brl(x.agioCab));
      h += lin('Para pagar o ágio', duas(nf(d.arr) + ' @ a mais', nf(d.kg, 1) + ' kg vivos (' + nfx(d.rend, 1) + '%)'), 'forte');
      if (isFinite(d.gDia)) h += lin('Em ' + mesesTxt(meses), duas(nf(d.gDia, 0) + ' g por dia', 'a mais de ganho'), 'forte');
      h += '</div><p class="nota">' + (isFinite(d.gDia) ? '' : 'Preencha o tempo até a venda para ver quanto é por dia. ') +
        'Conta: ' + brl(x.agioCab) + ' ÷ ' + avTxt + ' = ' + nf(d.arr) + '&nbsp;@; em kg vivo, com ' + nfx(d.rend, 1) + '% de rendimento na venda. ' +
        'Isso só paga o ágio: ainda não conta o custo de produzir essas arrobas (veja abaixo).</p>';
      tx.push('Diluição do ágio: ' + brl(x.agioCab) + ' ÷ ' + brl(Av) + ' = ' + nf(d.arr) + ' @ a mais (' + nf(d.kg, 1) + ' kg vivos com ' + nfx(d.rend, 1) + '% de rendimento' +
        (isFinite(d.gDia) ? '; ' + nf(d.gDia, 0) + ' g por dia em ' + mesesTxt(meses) : '') + ')');
      resumo = 'ágio pago com ' + nf(d.arr) + ' @' + (isFinite(d.gDia) ? ' (' + nf(d.gDia, 0) + ' g/dia)' : '');
    } else if (x.agioCab < -0.005) {
      h += '<p class="nota">Deságio: o animal já entra ' + brl(-x.agioCab) + ' por cabeça abaixo do valor pela arroba do dia. Não há ágio para diluir.</p>';
    }

    // 2) quanto posso pagar: a venda prevista menos o custo até lá (Contas.compra com a projeção)
    h += '<h3 class="sub">Quanto posso pagar</h3>';
    var falta = [];
    if (!(meses > 0)) falta.push('o tempo até a venda');
    if (!(vp > 0)) falta.push('o peso na venda');
    if (falta.length) {
      h += '<p class="vazio">Para saber, preencha ' + A.lista(falta) + '. O custo por cabeça por mês também entra na conta.</p>';
      return fim();
    }
    var c = Contas.compra({ A: x.A, peso: x.peso, pesoUn: 'kg', rend: 50, preco: x.kg, precoUn: 'kg',
      proj: { peso: vp, pesoUn: vun, rend: vrend, arroba: varr, tempo: meses, tempoUn: 'mes', custo: custo, desc: 0, mort: 0 } });
    var p = c.ok ? c.proj : null;
    if (!p || !p.ok) { h += A.vazio(p ? p.falta : ['o preço e o peso médio'], 'Para saber, preencha '); return fim(); }
    var tp = p.lucro > 0.004 ? 'ganha' : (p.lucro < -0.004 ? 'perde' : 'empate');
    var tt = tp === 'ganha' ? 'Lucro de ' + brl(p.lucro) + ' por cabeça' : (tp === 'perde' ? 'Prejuízo de ' + brl(-p.lucro) + ' por cabeça' : 'Empata: sem lucro nem prejuízo');
    h += A.ver(tp, 'Neste preço · ' + mesesTxt(meses), tt, tp === 'empate' ? '' : A.brlS(p.lucroMes) + ' por cabeça por mês');
    var pmaxKg = p.pmax / x.peso;
    if (p.pmax > 0) {
      h += '<div class="lim"><div class="t">Pode pagar até ' + brl(pmaxKg) + ' por kg</div><div class="s">' + brl(p.pmax) + ' por cabeça · ' + brl(p.pmaxArr) +
        ' por @ · ágio de ' + pctTxt(p.agioMax) + '. Nesse preço, o lucro fica zero.</div></div>';
      resumo = 'pode pagar até ' + brl(pmaxKg) + ' por kg';
    } else {
      h += '<div class="lim"><div class="t">A venda não cobre o custo até lá</div><div class="s">Nem de graça a compra fecha a conta. Confira o custo, o peso e a arroba na venda.</div></div>';
      resumo = 'a venda não cobre o custo';
    }
    var pesoVendaTxt = vun === 'arr' ? nfx(vp, 2) + ' @' : nfx(vp, 1) + ' kg vivos';
    h += '<div class="linhas">';
    h += lin('Venda prevista', duas(brl(p.bruto), nf(p.arr) + ' @ × ' + avTxt + (vun === 'kg' ? ' (' + nfx(vrend, 1) + '% de ' + nfx(vp, 1) + ' kg)' : '')));
    h += lin('Compra', '−' + brl(p.custoCompra));
    h += lin('Custo até a venda', duas('−' + brl(p.manut), p.custo > 0 ? brl(p.custo) + ' × ' + mesesTxt(meses) : 'custo por mês em branco'));
    h += lin('Lucro por cabeça', A.brlS(p.lucro), 'forte' + (tp === 'ganha' ? ' pos' : (tp === 'perde' ? ' neg' : '')));
    h += lin('@ produzidas', duas(nf(p.arrProd) + ' @', nf(p.arrProd / meses) + ' @ por mês · ' + nf(x.peso / 30) + ' → ' + nf(p.arr) + ' @'));
    if (isFinite(p.gmd)) h += lin('Ganho de peso', duas(nf(p.gmd, 3) + ' kg/dia', nfx(x.peso, 1) + ' → ' + nf(p.kg, 0) + ' kg'));
    if (isFinite(p.custoArrProd)) h += lin('Custo da @ produzida', brl(p.custoArrProd));
    h += '</div>' + A.avisos(p.avisos);
    tx.push('Até a venda: ' + mesesTxt(meses) + ', vende com ' + pesoVendaTxt + ' a ' + avTxt + (p.custo > 0 ? ', custo de ' + brl(p.custo) + ' por cabeça por mês' : ', sem custo por mês'));
    tx.push('Neste preço: ' + tt.charAt(0).toLowerCase() + tt.slice(1) + (tp === 'empate' ? '' : ' (' + A.brlS(p.lucroMes) + ' por mês)'));
    if (p.pmax > 0) tx.push('Pode pagar até ' + brl(pmaxKg) + ' por kg (' + brl(p.pmax) + ' por cabeça; ágio de ' + pctTxt(p.agioMax) + ')');
    return fim();
  }

  // ± troca o sinal da referência (deságio): o teclado de números do iPhone não tem o sinal de menos
  function trocarSinal() {
    var v = $('ag-ref').value.trim();
    marcarDataRef();
    A.definir('ag-ref', /^[-−]/.test(v) ? v.replace(/^[-−]\s*/, '') : '-' + v);
  }

  A.ouvir('iniciar', function () {
    $('ag-compartilhar').addEventListener('click', function () {
      if (!texto) { A.toast('Digite o preço para ter um resultado.'); return; }
      A.compartilharTexto(texto);
    });
    $('ag-ref-sinal').addEventListener('click', trocarSinal);
    $('ag-ref').addEventListener('input', marcarDataRef); // roda antes do aviso de 'campos' (o campo vem antes do documento)
    datarAntigas();
    calcular();
  });
  A.ouvir('campos', calcular);
  A.Calc = { calcular: calcular, texto: function () { return texto; } };
})();
