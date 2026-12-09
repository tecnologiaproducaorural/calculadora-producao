/* Tela de ÁGIO (Geraldo e Gustavo, 09/12/2026): no lugar das telas de Compra e Venda, uma tela só, porque a conta é a
   mesma. Bastam o preço do kg vivo e a arroba do dia (no alto): valor da @ = preço do kg × 30 (rendimento de 50%, como
   na reposição); ágio = valor da @ ÷ arroba do dia (1,3125 = 31,25% de ágio). Com o ágio de referência (o do mercado para
   a categoria), diz se é bom ou ruim: comprando, abaixo da referência é bom; vendendo, acima é bom. */
(function () {
  'use strict';
  var A = window.App, $ = A.$, nf = A.nf, brl = A.brl, lin = A.lin;
  var texto = null; // o que o "Compartilhar" manda

  function semEspacoDuro(t) { return t.split(String.fromCharCode(160)).join(' '); } // tira o espaço especial de R$ (160)
  // valor principal e, embaixo, o detalhe em letra menor
  function duas(principal, detalhe) { return principal + '<small>' + detalhe + '</small>'; }

  function calcular() {
    var el = $('agio-res'), kg = A.num('ag-kg'), refPct = A.num('ag-ref'), compra = A.est.un['ag-papel'] !== 'venda', b = A.base();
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
    var temRef = isFinite(refPct) && refPct > -100, tipo = 'empate', chip = 'Ágio sobre a arroba do dia', sub = conta, refLin = '', refTxt = [];
    if (temRef) {
      // a referência vira preço: arroba do dia × (1 + ágio) = R$ por @; ÷ 30 = R$ por kg vivo
      var refArr = b.valor * (1 + refPct / 100), refKg = refArr / 30, dif = kg - refKg, nomeRef = 'referência de ' + A.nfx(refPct, 2) + '%';
      if (Math.abs(dif) < 0.005) { chip = 'Na referência'; sub = 'Igual à ' + nomeRef; }
      else {
        var acima = dif > 0, bom = compra ? !acima : acima;
        tipo = bom ? 'ganha' : 'perde';
        chip = (bom ? 'Bom' : 'Ruim') + ' para ' + (compra ? 'comprar' : 'vender');
        sub = brl(Math.abs(dif)) + ' por kg ' + (acima ? 'acima' : 'abaixo') + ' da ' + nomeRef;
      }
      refLin = lin('Referência', duas('ágio de ' + A.nfx(refPct, 2) + '%', brl(refArr) + ' por @ · ' + brl(refKg) + ' por kg'));
      refTxt = ['Referência: ágio de ' + A.nfx(refPct, 2) + '% = ' + brl(refArr) + ' por @ = ' + brl(refKg) + ' por kg', chip + (chip === 'Na referência' ? '' : ': ' + sub)];
    }
    var avisos = kg >= 60 || kg < 3 ? ['R$ ' + nf(kg) + ' por kg vivo está fora do comum. Confira: aqui vai o preço do kg vivo (ex.: 14,00).'] : [];
    el.innerHTML = A.ver(tipo, chip, titulo, sub) + '<div class="linhas">' +
      lin('Valor da @', duas(brl(g.precoArr), brl(kg) + ' por kg × 30')) +
      lin('Arroba do dia', temRef ? duas(brl(b.valor), conta) : brl(b.valor)) + refLin + '</div>' + A.avisos(avisos);
    texto = semEspacoDuro(['Calculadora Produção · Ágio', 'Preço do kg vivo: ' + brl(kg), 'Valor da @: ' + brl(kg) + ' × 30 = ' + brl(g.precoArr),
      'Arroba do dia: ' + brl(b.valor), 'Ágio: ' + conta + ' (' + titulo.toLowerCase() + ')'].concat(refTxt).join('\n'));
  }

  A.ouvir('iniciar', function () {
    $('ag-compartilhar').addEventListener('click', function () {
      if (!texto) { A.toast('Digite o preço do kg vivo para ter um resultado.'); return; }
      A.compartilharTexto(texto);
    });
    calcular();
  });
  A.ouvir('campos', calcular);
  A.Calc = { calcular: calcular };
})();
