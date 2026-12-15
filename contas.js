/* Contas da Pesagem Produção (antes Calculadora Produção).
   Este arquivo não mexe na tela: as mesmas funções rodam no celular e nos testes (node testes/contas.test.js).
   Arroba (@) = 15 kg de carcaça. Arrobas por cabeça = peso vivo (kg) x rendimento de carcaça / 15. */
(function (raiz) {
  'use strict';

  var DIAS_MES = 365.25 / 12; // para converter meses em dias no ganho de peso

  function pos(x) { return typeof x === 'number' && isFinite(x) && x > 0; }
  function z(x) { return pos(x) ? x : 0; }
  function rendOk(r) { return pos(r) && r < 100; }
  function nf(x, d) { return Number(x).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }); }

  /* Lê número digitado do jeito brasileiro: "1.234,5", "452,5", "320.50", "1.200" (milhar). Texto inválido = NaN. */
  function lerNumero(txt) {
    var s = String(txt == null ? '' : txt).replace(/[R$%@\s]/g, '').replace(/−/g, '-'); // o sinal de menos do teclado vira hífen
    if (!s) return NaN;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    if (!/^-?\d*\.?\d+$/.test(s)) return NaN;
    return Number(s);
  }

  /* Pagamento a prazo trazido para à vista: valor x 1 / (1 + juros ao mês) ^ (dias / 30). Sem prazo ou sem juros = 1. */
  function fatorPrazo(prazo, juros) {
    return (pos(prazo) && pos(juros)) ? 1 / Math.pow(1 + juros / 100, prazo / 30) : 1;
  }

  /* Peso de um animal nas duas unidades. un = 'kg' (kg vivo) ou 'arr' (@ por cabeça). */
  function animal(peso, un, rend) {
    if (un === 'arr') return { arr: peso, kg: rendOk(rend) ? peso * 15 / (rend / 100) : NaN };
    return { arr: rendOk(rend) ? peso * (rend / 100) / 15 : NaN, kg: peso };
  }

  /* Preço por cabeça a partir do preço digitado. un = 'arr' (R$/@), 'cab' (R$/cabeça) ou 'kg' (R$/kg vivo). */
  function porCabeca(preco, un, a) {
    if (un === 'arr') return preco * a.arr;
    if (un === 'cab') return preco;
    return preco * a.kg;
  }

  /* Unidade de um valor em R$ digitado: abaixo de R$ 100 só pode ser por kg vivo; de R$ 100 a R$ 999, por @;
     de R$ 1.000 para cima, por cabeça. Vazio = ''. */
  function unidadeProvavel(v) { if (!pos(v)) return ''; return v < 100 ? 'kg' : (v < 1000 ? 'arr' : 'cab'); }
  /* Campo do alto: a arroba do dia (R$/@ do boi gordo) ou, a partir de R$ 1.000, o valor do animal (R$ por cabeça). */
  function unidadeBase(v) { return pos(v) && v >= 1000 ? 'cab' : 'arr'; }

  /* Faixas de peso por categoria, em kg vivo (@ = kg ÷ 30, como na reposição). Base: categorias da Scot Consultoria
     (bezerro de desmama 6 a 6,5 @ e de ano 8 @; garrote 10 @; boi magro 12,5 @; bezerra de desmama 6 @ e de ano 7 @;
     novilha 9 @; vaca magra 11 @). O corte fica entre uma categoria e a seguinte. Touro e matriz não têm faixa. */
  var FAIXAS = {
    bezerro: { sexo: 'm', min: 0, max: 270 }, garrote: { sexo: 'm', min: 270, max: 330 }, boi: { sexo: 'm', min: 330, max: Infinity },
    bezerra: { sexo: 'f', min: 0, max: 240 }, novilha: { sexo: 'f', min: 240, max: 330 }, vaca: { sexo: 'f', min: 330, max: Infinity }
  };
  var FOLGA_FAIXA = 30; // 1 @: só avisa quando o peso sai da faixa com folga
  function faixaPeso(cat) { return FAIXAS[cat] || null; }
  /* Confere o peso médio (kg) com a categoria: { ok: true } ou { ok: false, sugestao: a categoria do mesmo sexo pelo peso }. */
  function conferirFaixa(cat, kg) {
    var f = FAIXAS[cat];
    if (!f || !pos(kg) || (kg >= f.min - FOLGA_FAIXA && kg <= f.max + FOLGA_FAIXA)) return { ok: true };
    var sug = '';
    Object.keys(FAIXAS).forEach(function (k) { var g = FAIXAS[k]; if (g.sexo === f.sexo && kg >= g.min && kg < g.max) sug = k; });
    return { ok: false, sugestao: sug };
  }

  /* SEMÁFORO DO ÁGIO pela referência do mercado (Gustavo, 09/12/2026). Faixas fixas por categoria (ex.: bezerro verde
     abaixo de 28%) não servem: o ágio anda com o ciclo (o do bezerro de desmama chegou a 46,1% em SP em out/2026, na Scot,
     e a 41,3% no Cepea em ago/2026). Comprando: até a referência, verde; até BANDA_AGIO pontos acima, amarelo; mais que
     isso, vermelho. Vendendo, ao contrário. Compara em 2 casas, como na tela. pontos = ágio − referência. */
  var BANDA_AGIO = 5;
  function semaforoAgio(agio, ref, compra) {
    if (typeof agio !== 'number' || typeof ref !== 'number' || !isFinite(agio) || !isFinite(ref)) return null;
    function r2(x) { return (x < 0 ? -1 : 1) * Math.round(Math.abs(x) * 100) / 100; }
    var pontos = r2(r2(agio) - r2(ref)), pior = compra === false ? -pontos : pontos;
    return { cor: pior <= 0 ? 'verde' : (pior <= BANDA_AGIO ? 'amarelo' : 'vermelho'), pontos: pontos, banda: BANDA_AGIO };
  }

  /* Referência por cabeça (na Compra e na Venda, o valor do animal digitado no alto, no lugar da arroba do dia).
     ref = { valor, un: 'arr' (R$/@) | 'cab' (R$/cabeça) | 'kg' (R$/kg vivo) }. Sem valor = NaN (aí a comparação é com a arroba do dia). */
  function temRef(ref) { return !!ref && pos(ref.valor); }
  function refPorCabeca(ref, a) {
    if (!temRef(ref)) return NaN;
    if (ref.un === 'cab') return ref.valor;
    if (ref.un === 'kg') return ref.valor * a.kg;
    return ref.valor * a.arr;
  }

  function faltaBase(e, nomePreco) {
    var falta = [], usaRef = temRef(e.ref), refUn = usaRef ? e.ref.un : '';
    if (!usaRef && !pos(e.A)) falta.push('a arroba do dia');
    if (!pos(e.peso)) falta.push('o peso');
    if (!pos(e.preco)) falta.push(nomePreco);
    // o rendimento converte kg em @ (e @ em kg): só é preciso quando alguma conta usa a outra unidade
    var precisaArr = !usaRef || e.precoUn === 'arr' || refUn === 'arr', precisaKg = e.precoUn === 'kg' || refUn === 'kg';
    if (((e.pesoUn === 'kg' && precisaArr) || (e.pesoUn === 'arr' && precisaKg)) && !rendOk(e.rend)) falta.push('o rendimento de carcaça');
    return falta;
  }
  /* Comparação com a referência da categoria. valorCab: o que se paga (compra) ou recebe (venda) por cabeça, à vista. */
  function compararRef(o, e, a, valorCab) {
    var refCab = refPorCabeca(e.ref, a);
    o.usaRef = isFinite(refCab) && refCab > 0;
    if (!o.usaRef) return;
    o.refCab = refCab; o.refArr = refCab / a.arr; o.refUn = e.ref.un;
    o.difRef = valorCab - refCab; o.pctRef = (valorCab / refCab - 1) * 100;
    if (o.pctRef > 100 || o.pctRef < -50) o.avisos.push('A diferença para o valor do animal está muito grande (' + nf(o.pctRef, 1) + '%). Confira o preço e o valor do animal (por cabeça).');
  }

  function avisosAnimal(avisos, peso, un, rend, onde) {
    var sufixo = onde ? ' ' + onde : '';
    if (un === 'kg' && (peso < 30 || peso > 1300)) avisos.push('Peso de ' + nf(peso, 0) + ' kg' + sufixo + ' está fora do comum. Confira.');
    if (un === 'arr' && peso > 40) avisos.push(nf(peso, 1) + ' @ por cabeça' + sufixo + ' é muito. O peso não está em kg? Se estiver, troque para "kg vivo".');
    if (rendOk(rend) && (rend < 40 || rend > 65)) avisos.push('Rendimento de ' + nf(rend, 1) + '%' + sufixo + ' está fora do comum (em geral fica entre 48% e 56%; na reposição se usa 50%).');
  }

  function avisoAgio(avisos, agio, semPeso) {
    if (agio > 100 || agio < -50) avisos.push('A diferença para a arroba do dia está muito grande (' + nf(agio, 1) + '%). Confira se o preço está na unidade certa (por @, por cabeça ou por kg)' + (semPeso ? '.' : ' e se o peso está em kg ou em @.'));
  }

  function avisoPrazo(avisos, e) {
    if (pos(e.prazo) && !pos(e.juros)) avisos.push('Você pôs prazo sem juros: o valor a prazo foi comparado como se fosse à vista. Preencha os juros ao mês.');
  }

  /* COMPRA: preço pedido x valor do animal pela arroba do dia. dif > 0 = pagando acima (perdendo).
     Com e.ref (o valor do animal, por cabeça, digitado no lugar da arroba do dia), o veredito usa difRef e pctRef. */
  function compra(e) {
    var falta = faltaBase(e, 'o preço pedido');
    if (falta.length) return { ok: false, falta: falta };
    var q = pos(e.qtd) ? e.qtd : 1;
    var a = animal(e.peso, e.pesoUn, e.rend);
    var f = fatorPrazo(e.prazo, e.juros);
    var precoCab = porCabeca(e.preco, e.precoUn, a);
    var vistaCab = precoCab * f;
    var mercCab = a.arr * e.A;
    var freteCab = z(e.frete) / q;
    var comCab = precoCab * z(e.com) / 100;
    var custoCab = vistaCab + comCab + freteCab;
    var o = {
      ok: true, avisos: [], q: q, arr: a.arr, kg: a.kg, f: f,
      precoCab: precoCab, precoArr: precoCab / a.arr, vistaCab: vistaCab, mercCab: mercCab,
      dif: vistaCab - mercCab, agio: (vistaCab / mercCab - 1) * 100,
      freteCab: freteCab, comCab: comCab, extras: freteCab > 0 || comCab > 0,
      custoCab: custoCab, custoArr: custoCab / a.arr, agioFinal: (custoCab / mercCab - 1) * 100
    };
    avisosAnimal(o.avisos, e.peso, e.pesoUn, e.rend, '');
    compararRef(o, e, a, vistaCab);
    if (!o.usaRef) avisoAgio(o.avisos, o.agio);
    avisoPrazo(o.avisos, e);
    if (e.proj && pos(e.proj.peso)) o.proj = projecao(e, o);
    return o;
  }

  /* Preço por kg vivo -> preço por @: preço do kg × 15 ÷ rendimento (com 50%, como na reposição, × 30). */
  function fatorKgArroba(rend) { return rendOk(rend) ? 15 / (rend / 100) : NaN; }

  /* ÁGIO SÓ PELO PREÇO, sem o peso (pedido do Gustavo, 09/12/2026): na Compra e na Venda, o preço por kg (ou por @) e a
     arroba do dia já dão o ágio. Por kg: preço por @ = preço do kg × 30 (rendimento de 50%). Ágio = preço por @ à vista
     ÷ arroba do dia − 1. A conta é a mesma na compra e na venda; muda só quem ganha. Preço por cabeça, sem arroba do dia
     ou com o valor do animal no alto: precisa do peso (ok = false). */
  function agioPreco(e) {
    if (temRef(e.ref) || !pos(e.A) || !pos(e.preco) || (e.precoUn !== 'kg' && e.precoUn !== 'arr')) return { ok: false };
    var fator = e.precoUn === 'kg' ? fatorKgArroba(e.rend) : 1;
    if (!isFinite(fator)) return { ok: false };
    var f = fatorPrazo(e.prazo, e.juros), precoArr = e.preco * fator;
    var o = { ok: true, avisos: [], un: e.precoUn, preco: e.preco, fator: fator, rend: e.rend, f: f, precoArr: precoArr, vistaArr: precoArr * f, A: e.A };
    o.agio = (o.vistaArr / e.A - 1) * 100;
    if (e.precoUn === 'kg') avisosAnimal(o.avisos, NaN, 'kg', e.rend, '');
    avisoAgio(o.avisos, o.agio, true);
    avisoPrazo(o.avisos, e);
    return o;
  }

  /* PROJEÇÃO da compra até a venda: dá lucro? */
  function projecao(e, c) {
    var p = e.proj, falta = [];
    if (!pos(p.tempo)) falta.push('o tempo até a venda');
    if (!pos(p.arroba) && !pos(e.A)) falta.push('a arroba na venda');
    if (p.pesoUn === 'kg' && !rendOk(p.rend)) falta.push('o rendimento na venda');
    if (falta.length) return { ok: false, falta: falta };
    var Av = pos(p.arroba) ? p.arroba : e.A;
    var v = animal(p.peso, p.pesoUn, p.rend);
    var meses = p.tempoUn === 'dia' ? p.tempo / DIAS_MES : p.tempo;
    var dias = p.tempoUn === 'dia' ? p.tempo : p.tempo * DIAS_MES;
    var manut = z(p.custo) * p.tempo;             // custo por cabeça (por mês ou por dia) x tempo
    var bruto = v.arr * Av;
    var desc = bruto * z(p.desc) / 100;
    var liq = bruto - desc;
    var mort = liq * z(p.mort) / 100;
    var receita = liq - mort;
    var custoTot = c.custoCab + manut;
    var lucro = receita - custoTot;
    var arrProd = v.arr - c.arr;
    var gmd = (isFinite(v.kg) && isFinite(c.kg)) ? (v.kg - c.kg) / dias : NaN;
    // Preço máximo de compra (por cabeça, nas mesmas condições de prazo e comissão) para o lucro ser zero
    var pmax = (receita - c.freteCab - manut) / (c.f + z(e.com) / 100);
    var o = {
      ok: true, avisos: [], Av: Av, arrobaPropria: pos(p.arroba), arr: v.arr, kg: v.kg,
      tempo: p.tempo, tempoUn: p.tempoUn, custo: z(p.custo), meses: meses, dias: dias, manut: manut,
      bruto: bruto, desc: desc, mort: mort, receita: receita, custoCompra: c.custoCab, custoTot: custoTot,
      lucro: lucro, lucroMes: lucro / meses, rentMes: custoTot > 0 ? lucro / custoTot / meses * 100 : NaN,
      arrProd: arrProd, custoArrProd: (arrProd > 0 && manut > 0) ? manut / arrProd : NaN, gmd: gmd,
      pmax: pmax, pmaxArr: pmax / c.arr, agioMax: (pmax * c.f / c.mercCab - 1) * 100
    };
    avisosAnimal(o.avisos, p.peso, p.pesoUn, p.rend, 'na venda');
    if (!pos(p.custo)) o.avisos.push('Sem o custo por cabeça, o lucro aparece maior do que o real. Preencha pasto, sal, ração, vacinas e mão de obra.');
    if (isFinite(gmd) && gmd <= 0) o.avisos.push('O peso na venda está igual ou menor que o da compra. Confira.');
    else if (isFinite(gmd) && gmd > 1.8) o.avisos.push('Para chegar nesse peso, o gado teria de ganhar ' + nf(gmd, 2) + ' kg por dia, o que é muito. Confira o peso e o tempo.');
    return o;
  }

  /* VENDA: preço oferecido x valor pela arroba do dia. dif > 0 = recebendo acima (ganhando).
     Com e.ref (o valor do animal), o veredito usa difRef e pctRef (difRef > 0 = acima do valor do animal, ganhando). */
  function venda(e) {
    var falta = faltaBase(e, 'o preço oferecido');
    if (falta.length) return { ok: false, falta: falta };
    var q = pos(e.qtd) ? e.qtd : 1;
    var a = animal(e.peso, e.pesoUn, e.rend);
    var f = fatorPrazo(e.prazo, e.juros);
    var bruto = porCabeca(e.preco, e.precoUn, a);
    var vista = bruto * f;
    var merc = a.arr * e.A;
    var desc = bruto * z(e.desc) / 100;
    var com = bruto * z(e.com) / 100;
    var frete = z(e.frete) / q;
    var liq = bruto - desc - com - frete;
    var liqVista = (bruto - desc - com) * f - frete;
    var o = {
      ok: true, avisos: [], q: q, arr: a.arr, kg: a.kg, f: f,
      bruto: bruto, precoArr: bruto / a.arr, vista: vista, merc: merc,
      dif: vista - merc, agio: (vista / merc - 1) * 100,
      desc: desc, com: com, frete: frete, extras: desc > 0 || com > 0 || frete > 0,
      liq: liq, liqVista: liqVista, liqArr: liqVista / a.arr
    };
    avisosAnimal(o.avisos, e.peso, e.pesoUn, e.rend, '');
    compararRef(o, e, a, vista);
    if (!o.usaRef) avisoAgio(o.avisos, o.agio);
    avisoPrazo(o.avisos, e);
    if (z(e.desc) + z(e.com) >= 100) o.avisos.push('Descontos e comissão somam 100% ou mais. Confira.');
    if (pos(e.pago)) {
      var custo = e.pago + z(e.gastos);
      var k = a.arr * f * (1 - z(e.desc) / 100 - z(e.com) / 100);
      var pminArr = k > 0 ? (custo + frete) / k : NaN; // preço por @, nas mesmas condições da proposta, para empatar
      o.lucro = {
        pago: e.pago, gastos: z(e.gastos), custo: custo, lucro: liqVista - custo,
        margem: (liqVista - custo) / custo * 100, pminArr: pminArr, pminCab: pminArr * a.arr
      };
    }
    return o;
  }

  /* LEILÃO: parcelas iguais pagas no dia `dia1` e depois a cada `interv` dias, trazidas para à vista com juros ao mês.
     Devolve a média dos descontos (1 = sem desconto). */
  function fatorParcelas(n, dia1, interv, juros) {
    n = Math.round(n);
    if (!(n >= 1) || !pos(juros)) return 1;
    var s = 0;
    for (var k = 0; k < n; k++) s += 1 / Math.pow(1 + juros / 100, (z(dia1) + k * z(interv)) / 30);
    return s / n;
  }

  /* LEILÃO: lance cantado x referência da categoria (ou o campo do alto, se a categoria não tiver referência: a arroba do dia
     ou, com e.Aun = 'cab', o valor do animal por cabeça).
     Compra: custo = lance à vista + comissão; compensa se ficar até a referência. Venda: líquido = lance à vista − comissão;
     compensa se ficar acima da referência. O limite é o lance (na unidade cantada) que deixa custo ou líquido igual à referência.
     e = { A, Aun: 'arr'|'cab', papel: 'compra'|'venda', qtd, peso, rend, lance, lanceUn: 'cab'|'parc'|'kg'|'arr', nParc,
           pag: 'vista'|'parc', dia1, interv, juros, com, ref: { valor, un: 'arr'|'cab'|'kg' } } */
  function leilao(e) {
    var falta = [], avisos = [];
    var ref = e.ref || {}, usaRefCat = pos(ref.valor), baseCab = e.Aun === 'cab';
    var refUn = usaRefCat ? ref.un : (baseCab ? 'cab' : 'arr');
    var n = pos(e.nParc) ? Math.round(e.nParc) : NaN;
    var precisaPeso = e.lanceUn === 'kg' || e.lanceUn === 'arr' || refUn === 'kg' || refUn === 'arr';
    if (!usaRefCat && !pos(e.A)) return { ok: false, falta: ['a referência da categoria (ou a arroba do dia)'] };
    if (precisaPeso && !pos(e.peso)) falta.push('o peso médio');
    if (precisaPeso && (e.lanceUn === 'arr' || refUn === 'arr') && !rendOk(e.rend)) falta.push('o rendimento');
    if ((e.lanceUn === 'parc' || e.pag === 'parc') && !pos(n)) falta.push('o número de parcelas');
    if (falta.length) return { ok: false, falta: falta };
    var q = pos(e.qtd) ? e.qtd : 1;
    var arr = pos(e.peso) && rendOk(e.rend) ? e.peso * e.rend / 100 / 15 : NaN;
    var refCab = !usaRefCat ? (baseCab ? e.A : e.A * arr) : (refUn === 'arr' ? ref.valor * arr : (refUn === 'kg' ? ref.valor * e.peso : ref.valor));
    var f = e.pag === 'parc' ? fatorParcelas(n, e.dia1, e.interv, e.juros) : 1;
    var c = z(e.com) / 100, compra = e.papel !== 'venda';
    var den = compra ? f + c : f - c;
    var limCab = den > 0 ? refCab / den : NaN;
    function naUnidade(vCab) {
      if (e.lanceUn === 'parc') return vCab / n;
      if (e.lanceUn === 'kg') return vCab / e.peso;
      if (e.lanceUn === 'arr') return vCab / arr;
      return vCab;
    }
    var o = {
      ok: true, avisos: avisos, q: q, arr: arr, kg: e.peso, f: f, n: n, refCab: refCab, refFonte: usaRefCat ? 'categoria' : (baseCab ? 'valor do animal' : 'arroba do dia'),
      refArr: refCab / arr, limCab: limCab, lim: naUnidade(limCab), compra: compra, temLance: pos(e.lance)
    };
    if (pos(e.peso) && (e.peso < 30 || e.peso > 1300)) avisos.push('Peso médio de ' + nf(e.peso, 0) + ' kg está fora do comum. Confira.');
    if (pos(e.juros) && e.pag !== 'parc') avisos.push('Os juros só entram na conta com o pagamento parcelado.');
    if (!o.temLance) return o;
    var cab = e.lanceUn === 'parc' ? e.lance * n : (e.lanceUn === 'kg' ? e.lance * e.peso : (e.lanceUn === 'arr' ? e.lance * arr : e.lance));
    var vista = cab * f, comCab = cab * c;
    var efetivo = compra ? vista + comCab : vista - comCab;
    o.cabNominal = cab; o.vistaCab = vista; o.comCab = comCab; o.efetivoCab = efetivo;
    o.efetivoKg = pos(e.peso) ? efetivo / e.peso : NaN; o.efetivoArr = efetivo / arr;
    o.dif = efetivo - refCab; o.pct = (efetivo / refCab - 1) * 100;
    o.compensa = compra ? efetivo <= refCab + 1e-9 : efetivo >= refCab - 1e-9;
    o.agioBoi = pos(e.A) && !baseCab && isFinite(arr) ? ((efetivo / arr) / e.A - 1) * 100 : NaN;
    o.totalNominal = cab * q; o.totalEfetivo = efetivo * q; o.totalRef = refCab * q;
    if (o.pct > 100 || o.pct < -60) avisos.push('Diferença muito grande para a referência (' + nf(o.pct, 1) + '%). Confira a unidade do lance (por cabeça, parcela, kg ou @) e o peso.');
    return o;
  }

  /* PESAGEM: mesmas contas da planilha "Pesagem_Embarque" (aba Resumo). rend em %, arroba em R$/@ (opcional). */
  function chaveLote(l) { return String(l == null ? '' : l).trim().toUpperCase(); }
  function ordemLote(a, b) {
    if (a.chave === '' && b.chave !== '') return 1;
    if (b.chave === '' && a.chave !== '') return -1;
    return a.chave.localeCompare(b.chave, 'pt-BR', { numeric: true, sensitivity: 'base' });
  }
  /* Pesagem a pasto separa os animais por lote; no confinamento, por baia. */
  function nomeGrupo(sep) {
    var b = sep === 'baia';
    return { chave: b ? 'baia' : 'lote', Nome: b ? 'Baia' : 'Lote', nome: b ? 'baia' : 'lote', informado: b ? 'informada' : 'informado' };
  }
  /* Raça: "Nelore", "nelore " e "NELORE" contam juntas; "Tabapuã" e "Tabapua" também (sem acento, sem espaço sobrando). */
  function chaveRaca(s) {
    var t = String(s == null ? '' : s).trim().replace(/\s+/g, ' ').toUpperCase();
    var semAcento = typeof t.normalize === 'function' ? t.normalize('NFD').replace(/[^ -~]/g, '') : t;
    return semAcento || t;
  }
  function nomeRaca(s) {
    var t = String(s == null ? '' : s).trim().replace(/\s+/g, ' ');
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function ordemRaca(a, b) {
    if (a.chave === '' && b.chave !== '') return 1;
    if (b.chave === '' && a.chave !== '') return -1;
    return b.cab - a.cab || a.raca.localeCompare(b.raca, 'pt-BR', { sensitivity: 'base' });
  }
  function resumoPesagem(animais, rend, arroba) {
    var r = rendOk(rend) ? rend : NaN;
    var A = pos(arroba) ? arroba : NaN;
    var o = { cab: 0, kgTot: 0, arrTot: 0, min: NaN, max: NaN, rend: r, arroba: A, lotes: [], racas: [] };
    var mapa = {}, mapaR = {}, racasDoLote = {};
    (animais || []).forEach(function (an) {
      if (!pos(an.peso)) return;
      var arr = isFinite(r) ? an.peso * r / 100 / 15 : NaN;
      o.cab++; o.kgTot += an.peso; o.arrTot += arr;
      o.min = isFinite(o.min) ? Math.min(o.min, an.peso) : an.peso;
      o.max = isFinite(o.max) ? Math.max(o.max, an.peso) : an.peso;
      var k = chaveLote(an.lote);
      if (!mapa.hasOwnProperty(k)) {
        mapa[k] = { chave: k, lote: String(an.lote == null ? '' : an.lote).trim(), cab: 0, kgTot: 0, arrTot: 0, min: an.peso, max: an.peso, racas: [] };
        o.lotes.push(mapa[k]); racasDoLote[k] = {};
      }
      var l = mapa[k];
      l.cab++; l.kgTot += an.peso; l.arrTot += arr; l.min = Math.min(l.min, an.peso); l.max = Math.max(l.max, an.peso);
      var kr = chaveRaca(an.raca);
      if (!mapaR.hasOwnProperty(kr)) { mapaR[kr] = { chave: kr, raca: kr ? nomeRaca(an.raca) : '', cab: 0, kgTot: 0, arrTot: 0 }; o.racas.push(mapaR[kr]); }
      var g = mapaR[kr];
      g.cab++; g.kgTot += an.peso; g.arrTot += arr;
      if (kr && !racasDoLote[k].hasOwnProperty(kr)) { racasDoLote[k][kr] = true; l.racas.push(g.raca); }
    });
    o.mediaKg = o.cab ? o.kgTot / o.cab : NaN;
    o.mediaArr = o.cab ? o.arrTot / o.cab : NaN;
    o.precoKg = (isFinite(A) && isFinite(r)) ? A * r / 100 / 15 : NaN;
    o.valorTot = isFinite(A) ? o.arrTot * A : NaN;
    o.valorCab = o.cab ? o.valorTot / o.cab : NaN;
    o.lotes.concat(o.racas).forEach(function (l) {
      l.mediaKg = l.kgTot / l.cab; l.mediaArr = l.arrTot / l.cab; l.valor = isFinite(A) ? l.arrTot * A : NaN;
    });
    o.lotes.sort(ordemLote);
    o.racas.sort(ordemRaca);
    o.temRaca = o.racas.some(function (g) { return g.chave !== ''; });
    return o;
  }

  /* ABATE: o que o frigorífico devolve depois da pesagem de embarque. res = resumoPesagem(...); ab = { carcaca (peso de
     carcaça TOTAL do lote), un: 'kg' | 'arr', cab (abatidas; vazio = as pesadas), arroba (R$/@ vendida), bonif (R$, total),
     desc (R$, total: descontos do romaneio, como Funrural e taxas; 15/12/2026) }, com números ou textos digitados.
     Rendimento real = carcaça ÷ peso vivo pesado na fazenda (das cabeças abatidas).
     Valor total = venda + bonificação − descontos. Desconto digitado com sinal de menos conta igual.
     Valor da venda (15/12/2026, para fechar os centavos com a nota do frigorífico): o campo `arroba` (o nome ficou, para
     não perder dados salvos) é por @, por kg de carcaça ou o total da nota, conforme `valorUn` ('arr' | 'kg' | 'total';
     sem valorUn = por @, como antes). Venda = @ × valor, kg de carcaça × valor ou o próprio total. */
  function numOuTexto(v) { return typeof v === 'number' ? v : lerNumero(v); }
  function resultadoAbate(res, ab) {
    ab = ab || {};
    var carc = numOuTexto(ab.carcaca);
    if (!pos(carc) || !res || !(res.cab > 0)) return { ok: false };
    var un = ab.un === 'arr' ? 'arr' : 'kg';
    var cabDig = numOuTexto(ab.cab), cab = pos(cabDig) ? Math.round(cabDig) : res.cab;
    var kgVivo = cab === res.cab ? res.kgTot : res.mediaKg * cab;
    var carcKg = un === 'arr' ? carc * 15 : carc;
    var V = numOuTexto(ab.arroba), B = numOuTexto(ab.bonif), D = numOuTexto(ab.desc);
    var vun = ab.valorUn === 'kg' || ab.valorUn === 'total' ? ab.valorUn : 'arr';
    var o = { ok: true, avisos: [], cab: cab, un: un, kgVivo: kgVivo, carcKg: carcKg, arr: carcKg / 15, rend: carcKg / kgVivo * 100,
      rendPesagem: res.rend, valorUn: vun, valorDig: pos(V) ? V : NaN, bonif: isFinite(B) ? B : 0, desc: isFinite(D) ? Math.abs(D) : 0 };
    o.arrCab = o.arr / cab; o.kgCab = carcKg / cab;
    o.bruto = !pos(V) ? NaN : (vun === 'total' ? V : (vun === 'kg' ? V * carcKg : V * o.arr));
    o.arroba = !pos(V) ? NaN : (vun === 'arr' ? V : o.bruto / o.arr); // R$ por @: digitado ou calculado
    o.kgCarc = !pos(V) ? NaN : (vun === 'kg' ? V : o.arroba / 15);   // R$ por kg de carcaça
    o.total = isFinite(o.bruto) ? o.bruto + o.bonif - o.desc : NaN;
    o.porCab = o.total / cab; o.porKgVivo = o.total / kgVivo; o.porArr = o.total / o.arr;
    if (o.rend < 40 || o.rend > 68) o.avisos.push('Rendimento de ' + nf(o.rend, 1) + '% está fora do comum. Confira se o peso de carcaça é o total do lote e se está em ' + (un === 'arr' ? '@' : 'kg') + '.');
    if (cab > res.cab) o.avisos.push('Mais cabeças abatidas (' + cab + ') do que pesadas (' + res.cab + '). Confira.');
    if (isFinite(o.bruto) && o.desc > o.bruto) o.avisos.push('Os descontos (R$ ' + nf(o.desc, 2) + ') passam do valor da venda (R$ ' + nf(o.bruto, 2) + '). Confira.');
    if (isFinite(o.arroba) && (o.arroba < 100 || o.arroba > 1000)) {
      o.avisos.push('Dá R$ ' + nf(o.arroba, 2) + ' por @, fora do comum. Confira o valor da venda e se ele é por @, por kg de carcaça ou o total da nota.');
    }
    return o;
  }
  /* Valor da venda do abate pelo valor digitado (como no resto do app): abaixo de R$ 100 é por kg de carcaça (o valor
     unitário da nota); de R$ 100 a R$ 999 é por @; de R$ 1.000 para cima é o total da nota. '' = nada digitado. */
  function unidadeValorAbate(v) { if (!pos(v)) return ''; return v < 100 ? 'kg' : (v < 1000 ? 'arr' : 'total'); }
  /* Peso de carcaça total: em kg ou em @? Os dois diferem 15 vezes, e o rendimento fica entre 30% e 85%: só um serve. '' = nenhum. */
  function unidadeCarcaca(v, kgVivo) {
    if (!pos(v) || !pos(kgVivo)) return '';
    if (v / kgVivo >= 0.3 && v / kgVivo <= 0.85) return 'kg';
    if (v * 15 / kgVivo >= 0.3 && v * 15 / kgVivo <= 0.85) return 'arr';
    return '';
  }

  /* ================= Melhorias de 14/12/2026 (pedido do Gustavo) ================= */

  /* PREÇO DA REPOSIÇÃO na tela de Ágio: por kg vivo, por @ (50%: @ = kg × 30) ou por cabeça (preço do kg = valor ÷ peso
     médio). Devolve o preço por kg, por @ e por cabeça (por cabeça só com o peso). Por cabeça sem o peso: ok = false. */
  function precoReposicao(v, un, peso) {
    if (!pos(v)) return { ok: false };
    if (un === 'cab') {
      if (!pos(peso)) return { ok: false, falta: 'o peso médio' };
      return { ok: true, un: 'cab', kg: v / peso, arr: v / peso * 30, cab: v };
    }
    if (un === 'arr') return { ok: true, un: 'arr', kg: v / 30, arr: v, cab: pos(peso) ? v * peso / 30 : NaN };
    return { ok: true, un: 'kg', kg: v, arr: v * 30, cab: pos(peso) ? v * peso : NaN };
  }

  /* Peso na venda: em @ por cabeça (carcaça) ou em kg vivo, pelo valor digitado: abaixo de 60, @; de 60 para cima, kg. */
  function unidadePeso(v) { if (!pos(v)) return ''; return v < 60 ? 'arr' : 'kg'; }

  /* RELAÇÃO DE TROCA: quantas @ de boi gordo pagam uma cabeça de reposição (valor por cabeça ÷ arroba do boi, como nas
     tabelas da Scot) e quantas cabeças um boi gordo de 20 @ compra (como no Cepea/Farmnews). */
  var BOI_TROCA = 20;
  function relacaoTroca(valorCab, A) {
    if (!pos(valorCab) || !pos(A)) return null;
    var arr = valorCab / A;
    return { arrPorCab: arr, boi: BOI_TROCA, cabPorBoi: BOI_TROCA / arr };
  }

  /* DILUIÇÃO DO ÁGIO: o ágio pago por cabeça (R$) só volta em arrobas a mais na venda. @ a mais = ágio ÷ arroba da venda;
     em kg vivo, com o rendimento na venda (@ × 15 ÷ rendimento); por dia, no tempo até a venda (meses × 30,44 dias).
     Não conta o custo de produzir essas arrobas (a projeção conta). Ex.: R$ 1.050 ÷ R$ 350 = 3 @ = 86,5 kg vivos com 52%
     = 237 g por dia em 12 meses. (Conta errada que circula: dividir o ágio pelo preço do kg PAGO, que já tem o ágio.) */
  var REND_VENDA = 52; // rendimento de carcaça na venda quando o campo fica em branco
  function diluicaoAgio(agioCab, Av, meses, rendVenda) {
    if (!pos(agioCab) || !pos(Av)) return null;
    var r = rendOk(rendVenda) ? rendVenda : REND_VENDA, arr = agioCab / Av, kg = arr * 15 / (r / 100);
    var m = pos(meses) ? meses : NaN, dias = m * DIAS_MES;
    return { arr: arr, kg: kg, rend: r, meses: m, dias: dias, arrMes: arr / m, gDia: kg / dias * 1000 };
  }

  /* GANHO DE PESO ENTRE DUAS PESAGENS: GMD = (peso agora − peso antes) ÷ dias entre as datas. Pela média do total e de cada
     lote (ou baia) e, animal por animal, pelo brinco (o mesmo brinco nas duas; brinco repetido numa delas fica de fora,
     porque não dá para saber qual é qual). Sem o brinco nas duas, pela anca (número marcado a fogo, campo à parte desde
     15/12/2026), com a mesma regra. antes e agora = { data: 'aaaa-mm-dd', animais: [{ lote, brinco, anca, peso }] }. */
  function diasEntre(d1, d2) {
    var a = /^(\d{4})-(\d{2})-(\d{2})/.exec(d1 || ''), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(d2 || '');
    if (!a || !b) return NaN;
    return Math.round((Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 86400000);
  }
  function juntarPesagem(p) {
    var o = { cab: 0, kgTot: 0, lotes: {}, ordem: [], brincos: {}, repetidos: {}, ancas: {}, repetidasAnca: {}, bichos: [] };
    ((p && p.animais) || []).forEach(function (an) {
      if (!an || !pos(an.peso)) return;
      o.cab++; o.kgTot += an.peso;
      var k = chaveLote(an.lote);
      if (!o.lotes.hasOwnProperty(k)) { o.lotes[k] = { chave: k, lote: String(an.lote == null ? '' : an.lote).trim(), cab: 0, kgTot: 0 }; o.ordem.push(k); }
      o.lotes[k].cab++; o.lotes[k].kgTot += an.peso;
      var bi = { i: o.bichos.length, brinco: String(an.brinco == null ? '' : an.brinco).trim(), anca: String(an.anca == null ? '' : an.anca).trim(),
        lote: String(an.lote == null ? '' : an.lote).trim(), peso: an.peso };
      o.bichos.push(bi);
      var b = chaveLote(bi.brinco), a = chaveLote(bi.anca);
      if (b) { if (o.brincos.hasOwnProperty(b)) o.repetidos[b] = true; else o.brincos[b] = bi; }
      if (a) { if (o.ancas.hasOwnProperty(a)) o.repetidasAnca[a] = true; else o.ancas[a] = bi; }
    });
    o.media = o.cab ? o.kgTot / o.cab : NaN;
    return o;
  }
  function ganhoPeso(antes, agora) {
    var dias = diasEntre(antes && antes.data, agora && agora.data);
    if (!(dias > 0)) return { ok: false, dias: dias };
    var x = juntarPesagem(antes), y = juntarPesagem(agora);
    if (!x.cab || !y.cab) return { ok: false, dias: dias, vazio: true };
    var o = { ok: true, dias: dias, antes: { cab: x.cab, media: x.media }, agora: { cab: y.cab, media: y.media } };
    o.ganho = y.media - x.media; o.gmd = o.ganho / dias;
    function med(l) { return l ? { cab: l.cab, media: l.kgTot / l.cab } : null; }
    var chaves = y.ordem.concat(x.ordem.filter(function (k) { return !y.lotes.hasOwnProperty(k); }));
    o.lotes = chaves.map(function (k) {
      var a = med(x.lotes[k]), b = med(y.lotes[k]);
      var l = { chave: k, lote: (y.lotes[k] || x.lotes[k]).lote, antes: a, agora: b, ganho: NaN, gmd: NaN };
      if (a && b) { l.ganho = b.media - a.media; l.gmd = l.ganho / dias; }
      return l;
    }).sort(ordemLote);
    var pares = [], usadoX = {}, usadoY = {};
    function parear(a, c, pelaAnca) {
      var g = c.peso - a.peso;
      usadoX[a.i] = usadoY[c.i] = true;
      pares.push({ brinco: c.brinco, anca: c.anca, porAnca: pelaAnca, lote: c.lote, antes: a.peso, agora: c.peso, ganho: g, gmd: g / dias });
    }
    Object.keys(y.brincos).forEach(function (b) {
      if (y.repetidos[b] || x.repetidos[b] || !x.brincos.hasOwnProperty(b)) return;
      parear(x.brincos[b], y.brincos[b], false);
    });
    // sem o mesmo brinco nas duas: pela anca (só quem ainda não foi comparado)
    Object.keys(y.ancas).forEach(function (a) {
      if (y.repetidasAnca[a] || x.repetidasAnca[a] || !x.ancas.hasOwnProperty(a)) return;
      var ant = x.ancas[a], ago = y.ancas[a];
      if (usadoX[ant.i] || usadoY[ago.i]) return;
      parear(ant, ago, true);
    });
    function ident(p) { return p.porAnca ? p.anca : p.brinco; }
    pares.sort(function (p, q) { return p.gmd - q.gmd || ident(p).localeCompare(ident(q), 'pt-BR', { numeric: true }); });
    var rep = Object.keys(x.repetidos), repA = Object.keys(x.repetidasAnca);
    Object.keys(y.repetidos).forEach(function (b) { if (rep.indexOf(b) < 0) rep.push(b); });
    Object.keys(y.repetidasAnca).forEach(function (a) { if (repA.indexOf(a) < 0) repA.push(a); });
    o.pares = { n: pares.length, lista: pares, repetidos: rep.length, repetidasAnca: repA.length,
      porAnca: pares.filter(function (p) { return p.porAnca; }).length, perderam: pares.filter(function (p) { return p.ganho < 0; }) };
    if (pares.length) {
      o.pares.gmd = pares.reduce(function (s, p) { return s + p.gmd; }, 0) / pares.length;
      o.pares.ganho = o.pares.gmd * dias;
      o.pares.min = pares[0]; o.pares.max = pares[pares.length - 1];
    }
    return o;
  }
  /* O mesmo animal numa pesagem anterior, pelo brinco ou, sem ele lá, pela anca: { peso, ganho, dias, gmd, porAnca } ou null
     (sem número, número repetido ou datas fora de ordem). Para mostrar o ganho na hora de pesar. */
  function ganhoAnimal(antes, dataAgora, brinco, pesoAgora, anca) {
    var dias = diasEntre(antes && antes.data, dataAgora);
    if (!(dias > 0) || !pos(pesoAgora)) return null;
    var lista = ((antes && antes.animais) || []).filter(function (an) { return an && pos(an.peso); });
    function achar(campo, valor) {
      var k = chaveLote(valor);
      if (!k) return null;
      var ach = lista.filter(function (an) { return chaveLote(an[campo]) === k; });
      return ach.length === 1 ? ach[0] : (ach.length > 1 ? false : null);
    }
    var porAnca = false, a = achar('brinco', brinco);
    if (a === null) { a = achar('anca', anca); porAnca = !!a; }
    if (!a) return null;
    var g = pesoAgora - a.peso;
    return { peso: a.peso, ganho: g, dias: dias, gmd: g / dias, porAnca: porAnca };
  }

  /* LOTAÇÃO: unidade animal (UA) = 450 kg de peso vivo. UA = cabeças × peso médio ÷ 450; UA/ha = UA ÷ área.
     Com a lotação desejada (UA/ha): quantas cabeças desse peso cabem na área e quanta área o lote pede. */
  var UA_KG = 450;
  function lotacao(e) {
    var falta = [];
    if (!pos(e.cab)) falta.push('o número de cabeças');
    if (!pos(e.peso)) falta.push('o peso médio');
    if (falta.length) return { ok: false, falta: falta };
    var ua = e.cab * e.peso / UA_KG;
    var o = { ok: true, avisos: [], ua: ua, uaCab: e.peso / UA_KG, kgTot: e.cab * e.peso };
    if (pos(e.area)) { o.area = e.area; o.uaHa = ua / e.area; o.cabHa = e.cab / e.area; o.kgHa = o.kgTot / e.area; }
    if (pos(e.alvo)) {
      o.alvo = e.alvo; o.areaPrecisa = ua / e.alvo;
      if (pos(e.area)) { o.cabem = Math.floor(e.alvo * e.area / o.uaCab + 1e-9); o.sobra = e.cab - o.cabem; }
    }
    if (e.peso < 30 || e.peso > 1300) o.avisos.push('Peso médio de ' + nf(e.peso, 0) + ' kg está fora do comum. Confira.');
    if (pos(o.uaHa) && o.uaHa > 20) o.avisos.push(nf(o.uaHa, 1) + ' UA por hectare é muito. Confira a área (em hectares).');
    return o;
  }

  /* SUPLEMENTAÇÃO: consumo por cabeça por dia em % do peso vivo ou em gramas; o lote por dia e no período (30 dias se em
     branco); sacos e custo. e = { cab, peso, cons, consUn: 'pct' | 'g', dias, saco (kg), precoSaco (R$) } */
  function suplementacao(e) {
    var falta = [], pct = e.consUn !== 'g';
    if (!pos(e.cab)) falta.push('o número de cabeças');
    if (pct && !pos(e.peso)) falta.push('o peso médio');
    if (!pos(e.cons)) falta.push('o consumo');
    if (falta.length) return { ok: false, falta: falta };
    var gCab = pct ? e.peso * e.cons / 100 * 1000 : e.cons, dias = pos(e.dias) ? e.dias : 30;
    var o = { ok: true, avisos: [], gCab: gCab, kgDia: e.cab * gCab / 1000, dias: dias, diasPadrao: !pos(e.dias),
      pctPv: pos(e.peso) ? gCab / 1000 / e.peso * 100 : NaN };
    o.kgPeriodo = o.kgDia * dias;
    if (pos(e.saco)) { o.saco = e.saco; o.sacosDia = o.kgDia / e.saco; o.sacos = o.kgPeriodo / e.saco; o.sacosCheios = Math.ceil(o.sacos - 1e-9); }
    if (pos(e.saco) && pos(e.precoSaco)) {
      o.precoKg = e.precoSaco / e.saco; o.custoDia = o.kgDia * o.precoKg; o.custoPeriodo = o.kgPeriodo * o.precoKg;
      o.custoCabDia = gCab / 1000 * o.precoKg; o.custoCabMes = o.custoCabDia * DIAS_MES;
    }
    if (pct && e.cons > 5) o.avisos.push('Consumo de ' + nf(e.cons, 1) + '% do peso vivo por dia é muito. Confira: não é em gramas por cabeça?');
    if (!pct && e.cons < 10) o.avisos.push(nf(e.cons, 1) + ' g por cabeça por dia é muito pouco. Confira: não é em % do peso vivo?');
    return o;
  }

  var Contas = {
    precoReposicao: precoReposicao, unidadePeso: unidadePeso, BOI_TROCA: BOI_TROCA, relacaoTroca: relacaoTroca,
    REND_VENDA: REND_VENDA, diluicaoAgio: diluicaoAgio, diasEntre: diasEntre, ganhoPeso: ganhoPeso, ganhoAnimal: ganhoAnimal,
    UA_KG: UA_KG, lotacao: lotacao, suplementacao: suplementacao,
    lerNumero: lerNumero, fatorPrazo: fatorPrazo, animal: animal, compra: compra, venda: venda, agioPreco: agioPreco, fatorKgArroba: fatorKgArroba,
    resumoPesagem: resumoPesagem, chaveLote: chaveLote, chaveRaca: chaveRaca, nomeGrupo: nomeGrupo, DIAS_MES: DIAS_MES,
    resultadoAbate: resultadoAbate, unidadeCarcaca: unidadeCarcaca, unidadeValorAbate: unidadeValorAbate,
    leilao: leilao, fatorParcelas: fatorParcelas, refPorCabeca: refPorCabeca,
    unidadeProvavel: unidadeProvavel, unidadeBase: unidadeBase, FAIXAS: FAIXAS, faixaPeso: faixaPeso, conferirFaixa: conferirFaixa,
    BANDA_AGIO: BANDA_AGIO, semaforoAgio: semaforoAgio
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Contas;
  else raiz.Contas = Contas;
})(this);
