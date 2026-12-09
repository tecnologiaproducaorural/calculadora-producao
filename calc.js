/* Tela de ÁGIO (Geraldo e Gustavo, 09/12/2026): no lugar das telas de Compra e Venda, uma tela só, porque a conta é a
   mesma. Bastam o preço do kg vivo e a arroba do dia (no alto): valor da @ = preço do kg × 30 (rendimento de 50%, como
   na reposição e nas referências de mercado); ágio = valor da @ ÷ arroba do dia (1,3125 = 31,25% de ágio).
   Semáforo pela referência do mercado (Contas.semaforoAgio): comprando, até a referência verde, até 5 pontos acima
   amarelo, mais que isso vermelho; vendendo, ao contrário. A referência fica salva para cada categoria (est.agioRefs).
   Com o peso médio (opcional): valor por cabeça e ágio em R$ por cabeça. */
(function () {
  'use strict';
  var A = window.App, $ = A.$, nf = A.nf, brl = A.brl, lin = A.lin;
  var texto = null; // o que o "Compartilhar" manda
  var CATS = { bezerro: 'Bezerro', garrote: 'Garrote', boi: 'Boi magro', bezerra: 'Bezerra', novilha: 'Novilha', vaca: 'Vaca magra' };
  var DE = { bezerro: 'do bezerro', garrote: 'do garrote', boi: 'do boi magro', bezerra: 'da bezerra', novilha: 'da novilha', vaca: 'da vaca magra' };
  var TIPO = { verde: 'ganha', amarelo: 'atencao', vermelho: 'perde' };
  var catVista; // categoria que está na tela: a referência do campo é dela

  function semEspacoDuro(t) { return t.split(String.fromCharCode(160)).join(' '); } // tira o espaço especial de R$ (160)
  // valor principal e, embaixo, o detalhe em letra menor
  function duas(principal, detalhe) { return principal + '<small>' + detalhe + '</small>'; }
  function pctTxt(x) { return (x < 0 ? '−' : '') + A.nfx(Math.abs(x), 2) + '%'; }
  function categoria() { var c = A.est.un['ag-cat']; return CATS[c] ? c : ''; }

  /* Referência por categoria: ao trocar a categoria, guarda a do campo e mostra a da nova (vazia, se nunca foi digitada).
     Na primeira escolha, a referência que já estava no campo (de antes das categorias) fica com a categoria escolhida.
     Devolve true quando trocou o campo (aí calcular roda de novo, pelo aviso de 'campos'). */
  function trocarRef() {
    var cat = categoria(), refs = A.est.agioRefs || (A.est.agioRefs = {}), campo = $('ag-ref');
    if (catVista === undefined) catVista = cat;
    if (cat === catVista) {
      if (cat && refs[cat] !== campo.value) { refs[cat] = campo.value; A.salvar(); }
      return false;
    }
    var primeira = !Object.keys(refs).length;
    if (catVista) refs[catVista] = campo.value;
    catVista = cat;
    var v = refs[cat] != null ? refs[cat] : (primeira ? campo.value : '');
    refs[cat] = v; A.salvar();
    if (v === campo.value) return false;
    A.definir('ag-ref', v);
    return true;
  }

  function calcular() {
    if (trocarRef()) return;
    var el = $('agio-res'), kg = A.num('ag-kg'), refPct = A.num('ag-ref'), peso = A.num('ag-peso'), b = A.base();
    var compra = A.est.un['ag-papel'] !== 'venda', cat = categoria(), nomeCat = cat ? CATS[cat] : '';
    texto = null;
    if (!(kg > 0)) { el.innerHTML = ''; return; }
    if (b.un === 'cab' || !(b.valor > 0)) {
      el.innerHTML = '<p class="nota">' + (b.un === 'cab' ? 'No alto está o valor do animal (por cabeça). Para o ágio, digite lá a arroba do dia (R$ por @).'
        : 'Preencha a arroba do dia, no alto, para ver o ágio.') + '</p>';
      return;
    }
    var g = Contas.agioPreco({ A: b.valor, preco: kg, precoUn: 'kg', rend: 50 }), pct = g.agio;
    var titulo = Math.abs(pct) < 0.005 ? 'Sem ágio' : (pct > 0 ? 'Ágio de ' : 'Deságio de ') + nf(Math.abs(pct)) + '%';
    var conta = brl(g.precoArr) + ' ÷ ' + brl(b.valor) + ' = ' + A.nfx(g.precoArr / b.valor, 4);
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
        : brl(Math.abs(difKg)) + ' por kg ' + (difKg > 0 ? 'acima' : 'abaixo') + ' da ' + ref.nome + ' (' + A.nfx(pts, 2) + (pts === 1 ? ' ponto)' : ' pontos)');
      var lim = compra ? refPct + s.banda : refPct - s.banda;
      notas.push('Semáforo: ' + (compra ? 'verde até ' + pctTxt(refPct) + ', amarelo até ' + pctTxt(lim) + ', vermelho acima.'
        : 'verde de ' + pctTxt(refPct) + ' para cima, amarelo até ' + pctTxt(lim) + ', vermelho abaixo.'));
      ref.rotulo = rotulo;
    } else {
      notas.push('Digite o ágio de referência' + (cat ? ' ' + DE[cat] : '') + ' para ver o semáforo (verde, amarelo ou vermelho).');
    }

    linhas += lin('Valor da @', duas(brl(g.precoArr), brl(kg) + ' por kg × 30'));
    linhas += lin('Arroba do dia', sub !== conta ? duas(brl(b.valor), conta) : brl(b.valor));
    // peso médio (opcional): valor por cabeça e quanto dele é ágio
    var porCab = null;
    if (peso > 0) {
      var arr = peso / 30, difArr = g.precoArr - b.valor;
      porCab = { valor: peso * kg, agio: difArr * arr };
      linhas += lin('Valor por cabeça', duas(brl(porCab.valor), A.nfx(peso, 1) + ' kg × ' + brl(kg)), 'forte');
      linhas += lin(porCab.agio < 0 ? 'Deságio por cabeça' : 'Ágio por cabeça', duas(brl(Math.abs(porCab.agio)), brl(Math.abs(difArr)) + ' por @ × ' + A.nfx(arr, 2) + ' @'));
    }
    if (ref) linhas += lin('Referência', duas('ágio de ' + pctTxt(refPct), brl(ref.arr) + ' por @ · ' + brl(ref.kg) + ' por kg'));
    var avisos = [];
    if (kg >= 60 || kg < 3) avisos.push('R$ ' + nf(kg) + ' por kg vivo está fora do comum. Confira: aqui vai o preço do kg vivo (ex.: 14,00).');
    if (peso > 0 && (peso < 30 || peso > 1300)) avisos.push('Peso médio de ' + A.nfx(peso, 1) + ' kg está fora do comum. Confira.');
    el.innerHTML = A.ver(tipo, chip, titulo, sub) + '<div class="linhas">' + linhas + '</div>' +
      notas.map(function (n) { return '<p class="nota">' + n + '</p>'; }).join('') + A.avisos(avisos);

    txt = ['Calculadora Produção · Ágio' + (nomeCat ? ' · ' + nomeCat : ''), 'Preço do kg vivo: ' + brl(kg),
      'Valor da @: ' + brl(kg) + ' × 30 = ' + brl(g.precoArr), 'Arroba do dia: ' + brl(b.valor), 'Ágio: ' + conta + ' (' + titulo.toLowerCase() + ')'];
    if (porCab) txt.push('Peso médio: ' + A.nfx(peso, 1) + ' kg · valor por cabeça ' + brl(porCab.valor) + ' · ' + (porCab.agio < 0 ? 'deságio' : 'ágio') + ' por cabeça ' + brl(Math.abs(porCab.agio)));
    if (ref) {
      txt.push('Referência: ágio de ' + pctTxt(refPct) + ' = ' + brl(ref.arr) + ' por @ = ' + brl(ref.kg) + ' por kg');
      txt.push('Semáforo: ' + s.cor + ' (' + ref.rotulo.toLowerCase() + ')' + (s.pontos === 0 ? '' : ': ' + sub));
    }
    texto = semEspacoDuro(txt.join('\n'));
  }

  // ± troca o sinal da referência (deságio): o teclado de números do iPhone não tem o sinal de menos
  function trocarSinal() {
    var v = $('ag-ref').value.trim();
    A.definir('ag-ref', /^[-−]/.test(v) ? v.replace(/^[-−]\s*/, '') : '-' + v);
  }

  A.ouvir('iniciar', function () {
    $('ag-compartilhar').addEventListener('click', function () {
      if (!texto) { A.toast('Digite o preço do kg vivo para ter um resultado.'); return; }
      A.compartilharTexto(texto);
    });
    $('ag-ref-sinal').addEventListener('click', trocarSinal);
    calcular();
  });
  A.ouvir('campos', calcular);
  A.Calc = { calcular: calcular, texto: function () { return texto; } };
})();
