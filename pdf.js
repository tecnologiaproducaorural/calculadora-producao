/* PDFs da pesagem e do leilão, feitos no próprio celular (funciona sem internet) com a biblioteca jsPDF.
   Logo: só a da Produção. Pesagem: mesmo conteúdo da planilha "Pesagem_Embarque" (dados, resumo geral, por lote ou por
   baia, por raça quando há mais de uma, e pesagem individual) e, no fim, "Pesado e revisado por <técnico>.".
   Com o resultado do abate lançado, entra também o quadro "RESULTADO DO ABATE" (rendimento real e valor da venda).
   Comparada com uma pesagem anterior, entra o quadro "GANHO DE PESO DESDE ..." (GMD por lote ou baia e pelo brinco).
   Leilão: lotes arrematados ou vendidos, com total. */
(function () {
  'use strict';
  var A = window.App;
  var carregando = null, logo = null;
  var VERDE = [90, 114, 36], ESCURO = [31, 42, 18], CINZA = [92, 99, 80], CREME = [246, 243, 236], LINHA = [199, 203, 193];

  function script(src) {
    return new Promise(function (ok, erro) {
      var s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = function () { ok(); }; s.onerror = function () { erro(new Error('não carregou ' + src)); };
      document.head.appendChild(s);
    });
  }
  function carregarLogo() {
    return fetch('img/logo-producao.png').then(function (r) { if (!r.ok) throw new Error('logo'); return r.blob(); }).then(function (b) {
      return new Promise(function (ok, erro) { var fr = new FileReader(); fr.onload = function () { ok(fr.result); }; fr.onerror = erro; fr.readAsDataURL(b); });
    });
  }
  function preparar() {
    if (!carregando) {
      carregando = (window.jspdf ? Promise.resolve() : script('lib/jspdf.umd.min.js'))
        .then(function () { return script('lib/jspdf.plugin.autotable.min.js'); })
        .then(function () {
          var J = window.jspdf && window.jspdf.jsPDF;
          if (!J) throw new Error('biblioteca do PDF não carregou');
          if (!J.API.autoTable && typeof window.applyPlugin === 'function') window.applyPlugin(J);
          return carregarLogo().then(function (d) { logo = d; }, function () { logo = null; });
        });
      carregando.catch(function () { carregando = null; });
    }
    return carregando;
  }

  /* números no PDF: sem espaço especial, para a fonte do PDF */
  function nf(x, d) { return A.nf(x, d); }
  function brl(x) { return isFinite(x) ? 'R$ ' + A.nf(x) : '-'; }
  function txt(v) { return v == null || v === '' ? '-' : String(v); }
  function semAcento(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function nomeArquivo(p) {
    var faz = semAcento(p.fazenda).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'Fazenda';
    var d = /^(\d{4})-(\d{2})-(\d{2})/.exec(p.data || ''), data = d ? d[3] + '-' + d[2] + '-' + d[1] : 'sem-data';
    return 'Pesagem_Embarque_' + faz + '_' + data + '.pdf';
  }

  function tabela(doc, op) {
    if (typeof doc.autoTable === 'function') doc.autoTable(op);
    else if (typeof window.autoTable === 'function') window.autoTable(doc, op);
    else throw new Error('tabela do PDF não carregou');
    return (doc.lastAutoTable && doc.lastAutoTable.finalY) || op.startY;
  }

  function gerar(p, r) {
    return preparar().then(function () {
      var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      var W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 14, y = 12;
      var temValor = isFinite(r.arroba), dataTxt = A.dataBR(p.data);
      doc.setProperties({ title: 'Pesagem de embarque - ' + (p.fazenda || '') + ' - ' + dataTxt, author: 'Produção Consultoria Rural', creator: 'Calculadora Produção ' + A.VERSAO });

      // cabeçalho: logo da Produção + título
      if (logo) doc.addImage(logo, 'PNG', M, y, 32, 32 * 96 / 178);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor.apply(doc, ESCURO);
      doc.text('EMBARQUE DE GADO - PESAGEM INDIVIDUAL', W - M, y + 7, { align: 'right' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor.apply(doc, CINZA);
      doc.text(txt(p.fazenda) + '  ·  ' + txt(dataTxt), W - M, y + 13, { align: 'right' });
      y += 22;
      doc.setDrawColor.apply(doc, VERDE); doc.setLineWidth(0.6); doc.line(M, y, W - M, y);
      y += 4;

      var base = {
        theme: 'grid', margin: { left: M, right: M, top: 20, bottom: 18 },
        styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.8, textColor: ESCURO, lineColor: LINHA, lineWidth: 0.2 },
        headStyles: { fillColor: VERDE, textColor: 255, fontStyle: 'bold' }
      };
      function titulo(t, yy) {
        if (yy > H - 40) { doc.addPage(); yy = 20; }
        doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor.apply(doc, VERDE); doc.text(t, M, yy + 4);
        return yy + 6;
      }

      // dados da pesagem
      var rendTxt = isFinite(r.rend) ? nf(r.rend, 1) + '%' : '-';
      y = tabela(doc, Object.assign({}, base, {
        startY: y, theme: 'plain', styles: Object.assign({}, base.styles, { fontSize: 9.5, cellPadding: 1.2 }),
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 26, textColor: CINZA }, 2: { fontStyle: 'bold', cellWidth: 26, textColor: CINZA } },
        body: [
          ['Fazenda:', txt(p.fazenda), 'Data:', txt(dataTxt)],
          ['Técnico:', txt(p.tecnico), 'Hora início:', txt(p.horaIni)],
          ['Destino:', txt(p.destino), 'Hora fim:', txt(p.horaFim)],
          ['Rendimento:', rendTxt, 'Balança:', txt(p.balanca)]
        ]
      })) + 5;

      // resumo geral
      y = titulo('RESUMO GERAL', y);
      var geral = [
        ['Cabeças pesadas', String(r.cab), 'Peso total (kg)', nf(r.kgTot, 1)],
        ['Média por cabeça (kg)', nf(r.mediaKg, 1), 'Peso total (@)', nf(r.arrTot)],
        ['Mais leve (kg)', nf(r.min, 1), 'Média por cabeça (@)', nf(r.mediaArr)],
        ['Mais pesado (kg)', nf(r.max, 1), 'Rendimento', rendTxt]
      ];
      if (temValor) {
        geral.push(['Preço da arroba (R$/@)', brl(r.arroba), 'Preço equivalente (R$/kg vivo)', brl(r.precoKg)]);
        geral.push(['Valor total (R$)', brl(r.valorTot), 'Valor médio por cabeça (R$)', brl(r.valorCab)]);
      }
      y = tabela(doc, Object.assign({}, base, {
        startY: y, body: geral,
        columnStyles: { 0: { fillColor: CREME, fontStyle: 'bold', cellWidth: 46 }, 1: { halign: 'right' }, 2: { fillColor: CREME, fontStyle: 'bold', cellWidth: 52 }, 3: { halign: 'right' } }
      })) + 6;

      // resultado do abate (lançado depois, com o romaneio do frigorífico)
      var ab = Contas.resultadoAbate(r, p.abate);
      if (ab.ok) {
        y = titulo('RESULTADO DO ABATE', y);
        var linhasAb = [
          ['Cabeças abatidas', String(ab.cab), 'Peso de carcaça (kg)', nf(ab.carcKg, 1)],
          ['Rendimento de carcaça', nf(ab.rend, 2) + '%', 'Peso de carcaça (@)', nf(ab.arr)],
          ['Rendimento na pesagem', isFinite(ab.rendPesagem) ? nf(ab.rendPesagem, 1) + '%' : '-', 'Média por cabeça (@)', nf(ab.arrCab)]
        ];
        if (isFinite(ab.total)) {
          linhasAb.push(['Valor da @ vendida (R$/@)', brl(ab.arroba), 'Venda (R$)', brl(ab.bruto)]);
          linhasAb.push(['Bonificação (R$)', ab.bonif ? brl(ab.bonif) : '-', 'Valor total (R$)', brl(ab.total)]);
          linhasAb.push(['Valor por cabeça (R$)', brl(ab.porCab), 'Valor por kg vivo (R$)', brl(ab.porKgVivo)]);
        }
        y = tabela(doc, Object.assign({}, base, {
          startY: y, body: linhasAb,
          columnStyles: { 0: { fillColor: CREME, fontStyle: 'bold', cellWidth: 46 }, 1: { halign: 'right' }, 2: { fillColor: CREME, fontStyle: 'bold', cellWidth: 52 }, 3: { halign: 'right' } }
        })) + 4;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor.apply(doc, CINZA);
        doc.text('Rendimento de carcaça = peso de carcaça ÷ peso vivo pesado na fazenda.', M, y + 1);
        y += 7;
      }

      // por lote (a pasto) ou por baia (confinamento); por raça quando há mais de uma
      var g = Contas.nomeGrupo(p.separar), comRaca = r.temRaca;
      function porGrupo(tit, cab1, grupos, nomeDe, racasDe) {
        y = titulo(tit, y);
        var nEsq = racasDe ? 2 : 1;
        var head = [cab1].concat(racasDe ? ['Raça'] : [], ['Cabeças', 'Peso total (kg)', 'Média (kg)', 'Média (@)'], temValor ? ['Valor (R$)'] : []);
        var corpo = grupos.map(function (l) {
          return [nomeDe(l)].concat(racasDe ? [racasDe(l)] : [], [String(l.cab), nf(l.kgTot, 1), nf(l.mediaKg, 1), nf(l.mediaArr)], temValor ? [brl(l.valor)] : []);
        });
        var pe = ['Total'].concat(racasDe ? [''] : [], [String(r.cab), nf(r.kgTot, 1), nf(r.mediaKg, 1), nf(r.mediaArr)], temValor ? [brl(r.valorTot)] : []);
        var cs = {}; for (var i = nEsq; i < head.length; i++) cs[i] = { halign: 'right' };
        y = tabela(doc, Object.assign({}, base, {
          startY: y, head: [head], body: corpo, foot: [pe], columnStyles: cs, showFoot: 'lastPage',
          footStyles: { fillColor: CREME, textColor: ESCURO, fontStyle: 'bold' },
          headStyles: Object.assign({}, base.headStyles, { halign: 'right' }),
          didParseCell: function (d) { d.cell.styles.halign = d.column.index < nEsq ? 'left' : 'right'; }
        })) + 6;
      }
      if (r.lotes.some(function (l) { return l.chave; })) {
        porGrupo('POR ' + g.Nome.toUpperCase(), g.Nome, r.lotes, function (l) { return l.chave ? l.lote : 'Sem ' + g.nome + ' ' + g.informado; },
          comRaca ? function (l) { return l.racas.join(', ') || '-'; } : null);
      }
      if (comRaca && r.racas.length > 1) {
        porGrupo('POR RAÇA', 'Raça', r.racas, function (x) { return x.chave ? x.raca : 'Sem raça informada'; }, null);
      }

      // ganho de peso desde a pesagem comparada (GMD), quando há uma (escolhida na tela ou a última da mesma fazenda)
      var cmp = A.Pesagem && A.Pesagem.comparacao ? A.Pesagem.comparacao(p) : null;
      if (cmp) {
        var gg = cmp.g;
        var sk = function (x, d) { return isFinite(x) ? (x > 0 ? '+' : (x < 0 ? '-' : '')) + nf(Math.abs(x), d) : '-'; };
        var mc = function (m) { return m ? nf(m.media, 1) + ' (' + m.cab + ')' : '-'; };
        y = titulo('GANHO DE PESO DESDE ' + A.dataBR(cmp.c.data) + ' (' + gg.dias + ' DIAS)', y);
        var corpoG = [];
        if (gg.lotes.length > 1 || (gg.lotes[0] && gg.lotes[0].chave)) {
          gg.lotes.forEach(function (l) { corpoG.push([l.chave ? g.Nome + ' ' + l.lote : 'Sem ' + g.nome, mc(l.antes), mc(l.agora), sk(l.ganho, 1), sk(l.gmd, 3)]); });
        }
        if (gg.pares.n) corpoG.push(['Mesmo brinco (' + gg.pares.n + (gg.pares.n === 1 ? ' animal)' : ' animais)'), '', '', sk(gg.pares.ganho, 1), sk(gg.pares.gmd, 3)]);
        y = tabela(doc, Object.assign({}, base, {
          startY: y, head: [['', 'Média antes, kg (cab.)', 'Média agora, kg (cab.)', 'Ganho (kg)', 'GMD (kg/dia)']], body: corpoG,
          foot: [['Total', mc(gg.antes), mc(gg.agora), sk(gg.ganho, 1), sk(gg.gmd, 3)]], showFoot: 'lastPage',
          footStyles: { fillColor: CREME, textColor: ESCURO, fontStyle: 'bold' },
          didParseCell: function (d) { d.cell.styles.halign = d.column.index === 0 ? 'left' : 'right'; }
        })) + 3;
        var perd = gg.pares.perderam;
        if (perd.length) {
          var tp = 'Perderam peso: ' + perd.slice(0, 30).map(function (q) { return 'brinco ' + q.brinco + ' (' + sk(q.ganho, 1) + ' kg)'; }).join(', ') +
            (perd.length > 30 ? ' e mais ' + (perd.length - 30) : '') + '.';
          var lp = doc.splitTextToSize(tp, W - 2 * M);
          doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor.apply(doc, CINZA);
          doc.text(lp, M, y + 2); y += lp.length * 3.8 + 2;
        }
        y += 4;
      }

      // pesagem individual (coluna Raça só quando alguma raça foi escrita)
      y = titulo('PESAGEM INDIVIDUAL', y);
      var rr = r.rend, iKg = comRaca ? 4 : 3;
      var linhas = p.animais.map(function (a) {
        return [String(a.n), txt(a.lote)].concat(comRaca ? [txt(a.raca)] : [], [txt(a.brinco), nf(a.peso, 1), isFinite(rr) ? nf(a.peso * rr / 100 / 15) : '-', a.obs || '']);
      });
      var colunas = { 0: { halign: 'right', cellWidth: 11 }, 1: { cellWidth: comRaca ? 18 : 20 } };
      if (comRaca) colunas[2] = { cellWidth: 30 };
      colunas[iKg - 1] = { cellWidth: comRaca ? 28 : 32 };
      colunas[iKg] = { halign: 'right', cellWidth: comRaca ? 22 : 24 };
      colunas[iKg + 1] = { halign: 'right', cellWidth: comRaca ? 20 : 22 };
      y = tabela(doc, Object.assign({}, base, {
        startY: y, head: [['Nº', g.Nome].concat(comRaca ? ['Raça'] : [], ['Brinco / ID', 'Peso (kg)', 'Peso (@)', 'Observação'])], body: linhas,
        foot: [['', '', { content: 'Total: ' + r.cab + ' cab.', colSpan: comRaca ? 2 : 1 }, nf(r.kgTot, 1), nf(r.arrTot), 'Média: ' + nf(r.mediaKg, 1) + ' kg · ' + nf(r.mediaArr) + ' @']],
        showFoot: 'lastPage', showHead: 'everyPage',
        styles: Object.assign({}, base.styles, { cellPadding: 1.3 }),
        alternateRowStyles: { fillColor: CREME },
        footStyles: { fillColor: [237, 243, 221], textColor: ESCURO, fontStyle: 'bold' },
        columnStyles: colunas,
        didParseCell: function (d) { if ((d.section === 'head' || d.section === 'foot') && (d.column.index === iKg || d.column.index === iKg + 1)) d.cell.styles.halign = 'right'; },
        didDrawPage: function (d) {
          if (d.pageNumber > 1) {
            doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor.apply(doc, CINZA);
            doc.text('Pesagem individual (continuação) · ' + txt(p.fazenda) + ' · ' + txt(dataTxt), M, 13);
          }
        }
      }));

      // responsável: uma linha só, com o nome do técnico preenchido nos dados (sem linhas de assinatura)
      var resp = String(p.tecnico || '').trim();
      if (resp) {
        y += 10;
        if (y > H - 22) { doc.addPage(); y = 24; }
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor.apply(doc, ESCURO);
        doc.text(doc.splitTextToSize('Pesado e revisado por ' + resp + '.', W - 2 * M), M, y);
      }

      // rodapé em todas as páginas
      var total = doc.getNumberOfPages(), agora = new Date();
      var gerado = 'Gerado em ' + agora.toLocaleDateString('pt-BR') + ' às ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      for (var pg = 1; pg <= total; pg++) {
        doc.setPage(pg);
        doc.setDrawColor.apply(doc, LINHA); doc.setLineWidth(0.2); doc.line(M, H - 12, W - M, H - 12);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor.apply(doc, CINZA);
        doc.text('Produção Consultoria Rural · Calculadora Produção (versão ' + A.VERSAO + ') · ' + gerado, M, H - 8);
        doc.text('Página ' + pg + ' de ' + total, W - M, H - 8, { align: 'right' });
      }
      return { blob: doc.output('blob'), nome: nomeArquivo(p), paginas: total };
    });
  }

  /* PDF do leilão: lotes arrematados (ou vendidos) com lance, custo ou líquido, referência e total. Página deitada. */
  function gerarLeilao(d) {
    return preparar().then(function () {
      var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape', compress: true });
      var W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 14, y = 12;
      var compra = d.papel !== 'venda', dataTxt = A.dataBR(d.data), t = d.totais;
      var titulo = compra ? 'LEILÃO - LOTES ARREMATADOS' : 'LEILÃO - LOTES VENDIDOS';
      doc.setProperties({ title: titulo + ' - ' + dataTxt, author: 'Produção Consultoria Rural', creator: 'Calculadora Produção ' + A.VERSAO });
      if (logo) doc.addImage(logo, 'PNG', M, y, 32, 32 * 96 / 178);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor.apply(doc, ESCURO);
      doc.text(titulo, W - M, y + 7, { align: 'right' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor.apply(doc, CINZA);
      doc.text('Data: ' + txt(dataTxt), W - M, y + 13, { align: 'right' });
      y += 22;
      doc.setDrawColor.apply(doc, VERDE); doc.setLineWidth(0.6); doc.line(M, y, W - M, y);
      y += 5;
      // como o lance vira valor por cabeça (a tela não tem mais comissão nem juros)
      var temParc = d.lotes.some(function (l) { return l.lanceUn === 'parc'; });
      doc.setFontSize(9.5); doc.setTextColor.apply(doc, ESCURO);
      var nota = 'Lance por cabeça, kg ou @: à vista.' + (temParc ? '  ·  Lance por parcela: valor por cabeça = parcela × nº de parcelas.' : '') + '  ·  @ = peso ÷ 30 (rendimento de 50%).';
      doc.text(doc.splitTextToSize(nota, W - 2 * M), M, y);
      y += 8;
      // peso médio dos lotes que têm peso (ponderado pelas cabeças)
      var pesoCab = 0, cabPeso = 0;
      d.lotes.forEach(function (l) { if (l.peso > 0) { pesoCab += l.peso * l.qtd; cabPeso += l.qtd; } });
      var base = {
        theme: 'grid', margin: { left: M, right: M, top: 18, bottom: 16 },
        styles: { font: 'helvetica', fontSize: 8.6, cellPadding: 1.5, textColor: ESCURO, lineColor: LINHA, lineWidth: 0.2 },
        headStyles: { fillColor: VERDE, textColor: 255, fontStyle: 'bold' }
      };
      var dif = t.efetivo - t.ref;
      y = tabela(doc, Object.assign({}, base, {
        startY: y,
        body: [
          ['Lotes', String(t.lotes), compra ? 'Total' : 'Total (líquido)', brl(t.efetivo)],
          ['Cabeças', nf(t.cab, 0), 'Média por cabeça', brl(t.efetivo / t.cab)],
          // listas antigas com comissão ou juros: o total dos lances difere do total
          Math.abs(t.nominal - t.efetivo) > 0.004 ? ['Total dos lances', brl(t.nominal), 'Média por @', t.temArr && t.arr > 0 ? brl(t.efetivo / t.arr) : '-']
            : ['Peso médio', cabPeso > 0 ? nf(pesoCab / cabPeso, 0) + ' kg' : '-', 'Média por @', t.temArr && t.arr > 0 ? brl(t.efetivo / t.arr) : '-'],
          ['Pelas referências', brl(t.ref), 'Diferença para as referências', (dif >= 0 ? '+' : '-') + brl(Math.abs(dif)) + ' (' + nf((t.efetivo / t.ref - 1) * 100) + '%)']
        ],
        columnStyles: { 0: { fillColor: CREME, fontStyle: 'bold', cellWidth: 40 }, 1: { halign: 'right' }, 2: { fillColor: CREME, fontStyle: 'bold', cellWidth: 58 }, 3: { halign: 'right' } }
      })) + 6;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor.apply(doc, VERDE);
      doc.text(compra ? 'LOTES ARREMATADOS' : 'LOTES VENDIDOS', M, y + 4); y += 6;
      var linhas = d.lotes.map(function (l) {
        return [txt(l.lote), d.nomesCat[l.cat] || l.cat, nf(l.qtd, 0), l.peso > 0 ? nf(l.peso, 0) : '-',
          brl(l.lance) + ' ' + (d.unidades[l.lanceUn] || '') + (l.lanceUn === 'parc' && l.n ? ' (' + l.n + 'x)' : ''),
          brl(l.efetivoCab), l.arr > 0 ? brl(l.efetivoCab / l.arr) : '-', brl(l.refCab) + (l.refFonte && l.refFonte !== 'categoria' ? ' *' : ''),
          (l.pct >= 0 ? '+' : '-') + nf(Math.abs(l.pct)) + '%', brl(l.totalEfetivo)];
      });
      y = tabela(doc, Object.assign({}, base, {
        startY: y,
        head: [['Lote', 'Categoria', 'Cab.', 'Peso (kg)', 'Lance', compra ? 'Valor/cab.' : 'Líquido/cab.', 'R$/@', 'Referência/cab.', 'Dif.', 'Total do lote']],
        body: linhas,
        foot: [['', 'Total', nf(t.cab, 0), cabPeso > 0 ? nf(pesoCab / cabPeso, 0) + ' méd.' : '', '', brl(t.efetivo / t.cab) + ' méd.', t.temArr && t.arr > 0 ? brl(t.efetivo / t.arr) : '-', brl(t.ref / t.cab) + ' méd.', (dif >= 0 ? '+' : '-') + nf(Math.abs((t.efetivo / t.ref - 1) * 100)) + '%', brl(t.efetivo)]],
        showHead: 'everyPage', showFoot: 'lastPage',
        alternateRowStyles: { fillColor: CREME },
        footStyles: { fillColor: [237, 243, 221], textColor: ESCURO, fontStyle: 'bold' },
        columnStyles: { 0: { cellWidth: 16 }, 1: { cellWidth: 22 }, 2: { cellWidth: 13 }, 3: { cellWidth: 20 }, 4: { cellWidth: 48 }, 8: { cellWidth: 17 } },
        didParseCell: function (dd) { dd.cell.styles.halign = dd.column.index <= 1 ? 'left' : 'right'; }
      }));
      var semRef = d.lotes.filter(function (l) { return l.refFonte && l.refFonte !== 'categoria'; });
      if (semRef.length) {
        var pelaArroba = semRef.some(function (l) { return l.refFonte === 'arroba do dia'; }), peloAnimal = semRef.some(function (l) { return l.refFonte === 'valor do animal'; });
        if (y > H - 24) { doc.addPage(); y = 18; }
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor.apply(doc, CINZA);
        doc.text('* Lote sem referência da categoria: comparado com ' + (pelaArroba && peloAnimal ? 'a arroba do dia ou com o valor do animal' : (peloAnimal ? 'o valor do animal' : 'a arroba do dia')) + '.', M, y + 5);
      }
      var total = doc.getNumberOfPages(), agora = new Date();
      var gerado = 'Gerado em ' + agora.toLocaleDateString('pt-BR') + ' às ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      for (var pg = 1; pg <= total; pg++) {
        doc.setPage(pg);
        doc.setDrawColor.apply(doc, LINHA); doc.setLineWidth(0.2); doc.line(M, H - 11, W - M, H - 11);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor.apply(doc, CINZA);
        doc.text('Produção Consultoria Rural · Calculadora Produção (versão ' + A.VERSAO + ') · ' + gerado + ' · Referências e limites são estimativas para apoiar a decisão.', M, H - 7);
        doc.text('Página ' + pg + ' de ' + total, W - M, H - 7, { align: 'right' });
      }
      var dm = /^(\d{4})-(\d{2})-(\d{2})/.exec(d.data || '');
      return { blob: doc.output('blob'), nome: 'Leilao_' + (dm ? dm[3] + '-' + dm[2] + '-' + dm[1] : 'sem-data') + '.pdf', paginas: total };
    });
  }

  A.PDF = { preparar: preparar, gerar: gerar, gerarLeilao: gerarLeilao, nomeArquivo: nomeArquivo };
})();
