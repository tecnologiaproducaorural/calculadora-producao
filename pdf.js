/* PDF da pesagem, feito no próprio celular (funciona sem internet) com a biblioteca jsPDF.
   Logo: só a da Produção. Mesmo conteúdo da planilha "Pesagem_Embarque": dados, resumo geral, por lote e pesagem individual. */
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

      // por lote
      var temLote = r.lotes.some(function (l) { return l.chave; });
      if (temLote) {
        y = titulo('POR LOTE', y);
        var head = ['Lote', 'Cabeças', 'Peso total (kg)', 'Média (kg)', 'Média (@)'].concat(temValor ? ['Valor (R$)'] : []);
        var corpo = r.lotes.map(function (l) {
          return [l.chave ? l.lote : 'Sem lote informado', String(l.cab), nf(l.kgTot, 1), nf(l.mediaKg, 1), nf(l.mediaArr)].concat(temValor ? [brl(l.valor)] : []);
        });
        var pe = ['Total', String(r.cab), nf(r.kgTot, 1), nf(r.mediaKg, 1), nf(r.mediaArr)].concat(temValor ? [brl(r.valorTot)] : []);
        var cs = {}; for (var i = 1; i < head.length; i++) cs[i] = { halign: 'right' };
        y = tabela(doc, Object.assign({}, base, {
          startY: y, head: [head], body: corpo, foot: [pe], columnStyles: cs, showFoot: 'lastPage',
          footStyles: { fillColor: CREME, textColor: ESCURO, fontStyle: 'bold' },
          headStyles: Object.assign({}, base.headStyles, { halign: 'right' }),
          didParseCell: function (d) { d.cell.styles.halign = d.column.index === 0 ? 'left' : 'right'; }
        })) + 6;
      }

      // pesagem individual
      y = titulo('PESAGEM INDIVIDUAL', y);
      var rr = r.rend;
      var linhas = p.animais.map(function (a) {
        return [String(a.n), txt(a.lote), txt(a.brinco), nf(a.peso, 1), isFinite(rr) ? nf(a.peso * rr / 100 / 15) : '-', a.obs || ''];
      });
      y = tabela(doc, Object.assign({}, base, {
        startY: y, head: [['Nº', 'Lote', 'Brinco / ID', 'Peso (kg)', 'Peso (@)', 'Observação']], body: linhas,
        foot: [['', '', 'Total: ' + r.cab + ' cab.', nf(r.kgTot, 1), nf(r.arrTot), 'Média: ' + nf(r.mediaKg, 1) + ' kg · ' + nf(r.mediaArr) + ' @']],
        showFoot: 'lastPage', showHead: 'everyPage',
        styles: Object.assign({}, base.styles, { cellPadding: 1.3 }),
        alternateRowStyles: { fillColor: CREME },
        footStyles: { fillColor: [237, 243, 221], textColor: ESCURO, fontStyle: 'bold' },
        columnStyles: { 0: { halign: 'right', cellWidth: 11 }, 1: { cellWidth: 20 }, 2: { cellWidth: 32 }, 3: { halign: 'right', cellWidth: 24 }, 4: { halign: 'right', cellWidth: 22 } },
        didParseCell: function (d) { if ((d.section === 'head' || d.section === 'foot') && (d.column.index === 3 || d.column.index === 4)) d.cell.styles.halign = 'right'; },
        didDrawPage: function (d) {
          if (d.pageNumber > 1) {
            doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor.apply(doc, CINZA);
            doc.text('Pesagem individual (continuação) · ' + txt(p.fazenda) + ' · ' + txt(dataTxt), M, 13);
          }
        }
      }));

      // assinaturas
      y += 22;
      if (y > H - 30) { doc.addPage(); y = 40; }
      doc.setDrawColor.apply(doc, CINZA); doc.setLineWidth(0.3);
      var meio = W / 2;
      doc.line(M, y, meio - 8, y); doc.line(meio + 8, y, W - M, y);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor.apply(doc, CINZA);
      doc.text('Técnico responsável' + (p.tecnico ? ': ' + p.tecnico : ''), M, y + 4.5);
      doc.text('Conferido por (motorista / comprador)', meio + 8, y + 4.5);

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

  A.PDF = { preparar: preparar, gerar: gerar, nomeArquivo: nomeArquivo };
})();
