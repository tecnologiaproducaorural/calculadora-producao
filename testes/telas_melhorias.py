"""Testes de tela das melhorias de 14/12/2026 (Gustavo): no Ágio, preço por kg, @ ou cabeça, data da referência,
relação de troca e o quadro "Até a venda" (diluição do ágio e quanto pagar); a aba Pasto (lotação e suplementação); e o
ganho de peso entre pesagens (GMD), com o PDF. Chamados por testes/telas_test.py, na mesma página do navegador."""
import os
import subprocess


def agio_novidades(page, ok, texto, SAIDA):
    """Continua do caso: bezerro, R$ 14 por kg, arroba R$ 320, referência de 40%, peso médio de 200 kg, comprando."""
    # relação de troca (com o peso médio): R$ 2.800 ÷ R$ 320 = 8,75 @ de boi gordo; um boi de 20 @ compra 2,29
    a = texto(page, '#agio-res')
    ok('Relação de troca\n8,75 @ de boi gordo\npor cabeça' in a and 'Um boi de 20 @ compra\n2,29 bezerros' in a, 'relação de troca', a)
    ok('Relação de troca: 8,75 @ de boi gordo por cabeça (um boi de 20 @ compra 2,29 bezerros)' in page.evaluate('App.Calc.texto()'), 'relação de troca no Compartilhar')
    # data da referência: digitada hoje; com mais de 30 dias, avisa para conferir
    ok(texto(page, '#ag-ref-quando') == 'Referência do bezerro digitada hoje.' and page.get_attribute('#ag-ref-quando', 'class') == 'dica', 'data da referência',
       texto(page, '#ag-ref-quando'))
    page.evaluate('App.est.agioRefsData.bezerro = Date.now() - 40 * 86400000; App.Calc.calcular()')
    q = texto(page, '#ag-ref-quando')
    ok('Referência do bezerro digitada em ' in q and '(40 dias). Confira no boletim e digite de novo.' in q and page.get_attribute('#ag-ref-quando', 'class') == 'dica alerta',
       'referência com mais de 30 dias: avisa', q)
    page.fill('#ag-ref', '41')
    page.fill('#ag-ref', '40')
    ok(texto(page, '#ag-ref-quando') == 'Referência do bezerro digitada hoje.', 'digitar de novo renova a data', texto(page, '#ag-ref-quando'))
    page.click('[data-un="ag-cat"] button[data-v="boi"]')
    ok(texto(page, '#ag-ref-quando') == 'Referência do boi magro digitada hoje.', 'cada categoria tem a sua data', texto(page, '#ag-ref-quando'))
    page.click('[data-un="ag-cat"] button[data-v="bezerro"]')
    # preço por @ e por cabeça: o app reconhece pelo valor (como nas referências do leilão)
    ok(page.get_attribute('[data-un="ag-kgUn"] button[data-v="kg"]', 'aria-pressed') == 'true' and texto(page, '[data-suf="ag-kgUn"]') == 'por kg', 'R$ 14: por kg')
    page.fill('#ag-kg', '500')
    a = texto(page, '#agio-res')
    ok(page.get_attribute('[data-un="ag-kgUn"] button[data-v="arr"]', 'aria-pressed') == 'true' and texto(page, '[data-suf="ag-kgUn"]') == 'por @' and 'Ágio de 56,25%' in a
       and 'Valor da @\nR$ 500,00\nR$ 16,67 por kg (÷ 30)' in a and 'Valor por cabeça\nR$ 3.333,33\n6,67 @ × R$ 500,00' in a, 'R$ 500: por @ (ágio de 56,25%)', a)
    page.fill('#ag-kg', '3.500')
    a = texto(page, '#agio-res')
    ok(page.get_attribute('[data-un="ag-kgUn"] button[data-v="cab"]', 'aria-pressed') == 'true' and 'Preço do kg\nR$ 17,50\nR$ 3.500,00 ÷ 200 kg' in a and 'Ágio de 64,06%' in a
       and 'Valor por cabeça\nR$ 3.500,00\no preço digitado' in a, 'R$ 3.500: por cabeça (÷ 200 kg = R$ 17,50 por kg)', a)
    ok('Preço: R$ 3.500,00 por cabeça (R$ 17,50 por kg vivo)' in page.evaluate('App.Calc.texto()'), 'preço por cabeça no Compartilhar')
    page.fill('#ag-peso', '')
    ok('Preço por cabeça: preencha o peso médio' in texto(page, '#agio-res'), 'por cabeça sem peso: pede o peso médio', texto(page, '#agio-res'))
    page.fill('#ag-peso', '200')
    page.click('[data-un="ag-kgUn"] button[data-v="arr"]')
    ok('Ágio de 0,00%' not in texto(page, '#agio-res') and 'R$ 3.500,00 por @' in page.evaluate('App.Calc.texto()'), 'tocar na unidade vale a escolha (R$ 3.500 por @)')
    page.fill('#ag-kg', '')
    page.fill('#ag-kg', '14')
    ok(page.get_attribute('[data-un="ag-kgUn"] button[data-v="kg"]', 'aria-pressed') == 'true' and 'Ágio de 31,25%' in texto(page, '#agio-res'), 'apagou o campo: volta a reconhecer (R$ 14 por kg)')
    # até a venda (comprando): diluição do ágio e quanto pode pagar. O exemplo do vídeo: R$ 3.500 por 210 kg, arroba R$ 350, 12 meses
    ok(page.is_visible('#d-ag-venda'), 'comprando: aparece o quadro Até a venda')
    page.fill('#arrobaDia', '350')
    page.fill('#ag-peso', '210')
    page.fill('#ag-kg', '3.500')
    page.click('#d-ag-venda > summary')
    v = texto(page, '#ag-venda-res')
    ok('Ágio pago por cabeça\nR$ 1.050,00' in v and 'Para pagar o ágio\n3,00 @ a mais\n86,5 kg vivos (52%)' in v
       and 'Conta: R$ 1.050,00 ÷ R$ 350,00 (a do dia) = 3,00 @; em kg vivo, com 52% de rendimento na venda.' in v
       and 'Preencha o tempo até a venda para ver quanto é por dia.' in v, 'diluição: R$ 1.050 ÷ R$ 350 = 3 @ = 86,5 kg', v)
    page.fill('#ag-tempo', '12')
    v = texto(page, '#ag-venda-res')
    ok('Em 12 meses\n237 g por dia' in v and 'Para saber, preencha o peso na venda.' in v, 'diluição: 237 g por dia em 12 meses', v)
    ok(texto(page, '#ag-venda-resumo') == 'ágio pago com 3,00 @ (237 g/dia)', 'resumo do quadro até a venda', texto(page, '#ag-venda-resumo'))
    page.fill('#ag-vpeso', '20')
    v = texto(page, '#ag-venda-res')
    ok(page.get_attribute('[data-un="ag-vpesoUn"] button[data-v="arr"]', 'aria-pressed') == 'true' and 'Lucro de R$ 3.500,00 por cabeça' in v and 'Sem o custo por cabeça' in v,
       'peso na venda em @; sem o custo, avisa', v)
    page.fill('#ag-custo', '120')
    v = texto(page, '#ag-venda-res')
    ok('Lucro de R$ 2.060,00 por cabeça' in v and 'Pode pagar até R$ 26,48 por kg' in v and 'R$ 5.560,00 por cabeça · R$ 794,29 por @ · ágio de 126,94%' in v,
       'quanto posso pagar: R$ 7.000 − R$ 1.440 = R$ 5.560 por cabeça', v)
    ok('Venda prevista\nR$ 7.000,00\n20,00 @ × R$ 350,00 (a do dia)' in v and '@ produzidas\n13,00 @' in v and 'Custo da @ produzida\nR$ 110,77' in v
       and 'Ganho de peso\n1,005 kg/dia' in v, 'até a venda: venda, @ produzidas, custo da @ e GMD', v)
    ok(texto(page, '#ag-venda-resumo') == 'pode pagar até R$ 26,48 por kg', 'resumo: quanto pode pagar', texto(page, '#ag-venda-resumo'))
    page.fill('#ag-vpeso', '540')
    v = texto(page, '#ag-venda-res')
    ok(page.get_attribute('[data-un="ag-vpesoUn"] button[data-v="kg"]', 'aria-pressed') == 'true' and 'R$ 6.552,00' in v, 'peso na venda em kg vivo (540 kg com 52% = 18,72 @)', v)
    page.fill('#ag-vpeso', '20')
    tx = page.evaluate('App.Calc.texto()')
    ok('Diluição do ágio: R$ 1.050,00 ÷ R$ 350,00 = 3,00 @ a mais (86,5 kg vivos com 52% de rendimento; 237 g por dia em 12 meses)' in tx
       and 'Pode pagar até R$ 26,48 por kg (R$ 5.560,00 por cabeça; ágio de 126,94%)' in tx, 'até a venda no Compartilhar', tx)
    ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'até a venda: sem rolagem para o lado')
    page.screenshot(path=os.path.join(SAIDA, 'agio-venda.png'), full_page=True)
    page.click('[data-un="ag-papel"] button[data-v="venda"]')
    ok(page.is_hidden('#d-ag-venda'), 'vendendo: o quadro Até a venda some')
    page.click('[data-un="ag-papel"] button[data-v="compra"]')
    page.fill('#arrobaDia', '320')
    page.fill('#ag-peso', '200')
    page.fill('#ag-kg', '14')
    ok('BEZERRO · BOM PARA COMPRAR' in texto(page, '#agio-res'), 'volta ao caso de antes')


def pasto(page, ok, texto, SAIDA):
    # ---------------- PASTO: lotação (UA = 450 kg) e suplementação ----------------
    page.click('#aba-pasto')
    ok(page.is_visible('#painel-pasto') and 'Preencha o número de cabeças e o peso médio' in texto(page, '#pa-lot-res'), 'pasto: pede cabeças e peso', texto(page, '#pa-lot-res'))
    page.fill('#pa-cab', '100')
    page.fill('#pa-peso', '360')
    lo = texto(page, '#pa-lot-res')
    ok('Unidades animais\n80,0 UA\n100 cab. × 360 kg ÷ 450' in lo and 'Preencha a área' in lo, 'lotação: 80 UA', lo)
    page.fill('#pa-area', '50')
    lo = texto(page, '#pa-lot-res')
    ok('Lotação\n1,60 UA/ha\n2,00 cab./ha · 720 kg/ha em 50 ha' in lo, 'lotação: 1,6 UA/ha', lo)
    page.fill('#pa-alvo', '2')
    lo = texto(page, '#pa-lot-res')
    ok('Cabem com 2 UA/ha\n125 cabeças\ncabem mais 25' in lo and 'Área para o lote\n40,0 ha\ncom 2 UA/ha' in lo, 'lotação desejada: cabem 125; o lote pede 40 ha', lo)
    page.fill('#pa-alvo', '1,2')
    ok('Cabem com 1,2 UA/ha\n75 cabeças\n25 a mais no lote' in texto(page, '#pa-lot-res'), 'lotação acima da desejada', texto(page, '#pa-lot-res'))
    ok(page.get_attribute('[data-un="pa-consUn"] button[data-v="pct"]', 'aria-pressed') == 'true', 'consumo em % do peso vivo')
    page.fill('#pa-cons', '0,1')
    su = texto(page, '#pa-sup-res')
    ok('Por cabeça por dia\n360 g\n0,1% do peso vivo' in su and 'Lote por dia\n36,0 kg' in su and 'Em 30 dias\n1.080 kg' in su and 'Período em branco: a conta usa 30 dias.' in su,
       'suplementação: 0,1% do peso vivo', su)
    page.fill('#pa-saco', '30')
    page.fill('#pa-preco', '90')
    su = texto(page, '#pa-sup-res')
    ok('36 sacos de 30 kg' in su and 'Custo em 30 dias\nR$ 3.240,00\nR$ 108,00 por dia' in su and 'Custo por cabeça\nR$ 1,08 por dia\nR$ 32,87 por mês' in su and 'Preço do kg\nR$ 3,00' in su,
       'suplementação: sacos e custo', su)
    page.click('[data-un="pa-consUn"] button[data-v="g"]')
    page.fill('#pa-cons', '80')
    su = texto(page, '#pa-sup-res')
    ok('Por cabeça por dia\n80 g' in su and 'Lote por dia\n8,0 kg' in su and '240 kg' in su and '8 sacos de 30 kg' in su, 'suplementação em gramas por cabeça', su)
    page.fill('#pa-dias', '45')
    ok('Em 45 dias\n360 kg' in texto(page, '#pa-sup-res'), 'período de 45 dias', texto(page, '#pa-sup-res'))
    tx = page.evaluate('App.Pasto.texto()')
    ok('Calculadora Produção · Pasto' in tx and 'Lotação: 80,0 UA em 50 ha = 1,60 UA/ha (2,00 cab./ha)' in tx and 'Suplementação: 80 g por cabeça por dia' in tx
       and '\xa0' not in tx, 'texto do Compartilhar do pasto', tx)
    ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'pasto: sem rolagem para o lado')
    page.evaluate('window.scrollTo(0,0)')
    page.screenshot(path=os.path.join(SAIDA, 'pasto.png'), full_page=True)
    page.click('#aba-agio')


def ganho_de_peso(page, ok, texto, SAIDA):
    """Pesagem anterior da mesma fazenda (15/09/2026) e a atual (14/12/2026), com brincos; termina com o PDF."""
    # ---------------- ganho de peso entre pesagens (GMD) ----------------
    page.evaluate("""() => {
      const an = (l) => l.map((x, i) => ({n: i + 1, lote: x[0], brinco: x[1], peso: x[2], obs: '', t: i}));
      const antes = {id: 'pzgmd0', fazenda: 'Fazenda GMD', data: '2026-09-15', rend: '50', tecnico: 'T', balanca: '', destino: '', separar: 'lote', horaIni: '', horaFim: '',
        animais: an([['1', 'A1', 300], ['1', 'A2', 310], ['2', 'B1', 250], ['2', 'B2', 260]]), finalizada: true, finalizadaEm: '2026-09-15T10:00:00Z', arroba: null};
      const outra = Object.assign({}, antes, {id: 'pzgmdX', fazenda: 'Outra Fazenda', data: '2026-10-01', animais: an([['', 'A1', 320]])});
      localStorage.setItem('calcProducao.historico.v1', JSON.stringify([outra, antes]));
      localStorage.setItem('calcProducao.envios.v1', JSON.stringify({pzgmd0: {estado: 'enviada'}, pzgmdX: {estado: 'enviada'}}));
      localStorage.setItem('calcProducao.pesagem.v1', JSON.stringify({id: 'pzgmd1', fazenda: 'fazenda gmd ', data: '2026-12-14', rend: '50', tecnico: 'Técnico GMD',
        balanca: '', destino: '', separar: 'lote', horaIni: '07:00', horaFim: '', animais: an([['1', 'A1', 354], ['1', 'a2', 300], ['2', 'B1', 295]]),
        finalizada: false, rascunho: {lote: '2', raca: '', brinco: '', peso: '', obs: ''}}));
    }""")
    page.reload()
    page.wait_for_load_state('networkidle')
    page.click('#aba-pesagem')
    ok(page.is_visible('#d-pz-gmd') and page.input_value('#pz-comparar') == 'pzgmd0', 'ganho de peso: sugere a última pesagem da mesma fazenda (maiúscula e espaço não importam)',
       page.input_value('#pz-comparar'))
    gmd_geral = ((354 + 300 + 295) / 3 - 280) / 90
    ok(texto(page, '#pz-gmd-resumo') == 'GMD +' + f'{gmd_geral:.3f}'.replace('.', ',') + ' kg/dia', 'resumo do ganho de peso', texto(page, '#pz-gmd-resumo'))
    page.click('#d-pz-gmd > summary')
    gm = texto(page, '#pz-gmd-res')
    ok('Desde 15/09/2026\n90 dias' in gm and 'Média\n280,0 → 316,3 kg' in gm and '305,0' in gm and '327,0' in gm and '+0,244' in gm and '+0,444' in gm,
       'ganho de peso: média e por lote', gm)
    ok('Animais comparados\n3' in gm and 'GMD médio\n+0,330 kg/dia' in gm and 'Maior · menor\n+0,600 · −0,111' in gm and 'Perderam peso\n1 animal' in gm and 'Brinco a2: −10,0 kg' in gm and 'brinco A1 · brinco a2' in gm,
       'ganho de peso animal por animal, pelo brinco', gm)
    page.fill('#pz-brinco', 'b2')
    page.fill('#pz-peso', '300')
    page.click('#pz-add')
    ok('Ganhou 40,0 kg em 90 dias (+0,444 kg/dia).' in texto(page, '#pz-msg'), 'ao pesar: mostra o ganho do animal pelo brinco', texto(page, '#pz-msg'))
    page.fill('#pz-brinco', 'A9')
    page.fill('#pz-peso', '280')
    page.click('#pz-add')
    ok('kg/dia' not in texto(page, '#pz-msg') and 'Nº 5 adicionado' in texto(page, '#pz-msg'), 'brinco que não estava na anterior: sem ganho', texto(page, '#pz-msg'))
    ok('Animais comparados\n4' in texto(page, '#pz-gmd-res'), 'o ganho de peso acompanha a pesagem')
    page.select_option('#pz-comparar', 'nenhuma')
    ok('Escolha uma pesagem anterior' in texto(page, '#pz-gmd-res') and texto(page, '#pz-gmd-resumo') == '', 'não comparar')
    page.select_option('#pz-comparar', 'pzgmdX')
    ok('Desde 01/10/2026\n74 dias' in texto(page, '#pz-gmd-res'), 'compara com a pesagem escolhida', texto(page, '#pz-gmd-res'))
    page.select_option('#pz-comparar', 'pzgmd0')
    page.evaluate('window.scrollTo(0,0)')
    page.screenshot(path=os.path.join(SAIDA, 'pesagem-gmd.png'), full_page=True)
    page.click('#aba-pasto')
    ok('Pesagem aberta: 5 cab., média de 305,8 kg.' in texto(page, '#pa-da-pesagem'), 'pasto: oferece os números da pesagem aberta', texto(page, '#pa-da-pesagem'))
    page.click('#pa-usar')
    ok(page.input_value('#pa-cab') == '5' and page.input_value('#pa-peso') == '305,8', 'pasto: usa cabeças e peso médio da pesagem', page.input_value('#pa-peso'))
    page.click('#aba-pesagem')
    page.click('#pz-finalizar')
    page.wait_for_selector('#pz-pdf:not([hidden])', timeout=20000)
    ok(page.evaluate("App.Pesagem.historico()[0].comparar") == 'pzgmd0', 'a comparação fica gravada na pesagem finalizada')
    with page.expect_download() as d:
        page.click('#pz-baixar')
    pdfg = os.path.join(SAIDA, 'pesagem-gmd.pdf')
    d.value.save_as(pdfg)
    tg = subprocess.run(['pdftotext', '-layout', pdfg, '-'], capture_output=True, text=True).stdout
    for trecho in ['GANHO DE PESO DESDE 15/09/2026 (90 DIAS)', 'Média antes, kg (cab.)', 'Mesmo brinco (4 animais)', 'Perderam peso: brinco a2 (-10,0 kg).', '280,0 (4)']:
        ok(trecho in tg, 'PDF do ganho de peso tem: ' + trecho, trecho)
