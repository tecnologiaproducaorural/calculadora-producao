"""Teste das telas num navegador do tamanho de um celular (Playwright + Chrome).
Uso: node ferramentas/montar.js site && python3 testes/telas_test.py site testes/saida
Confere: contas na tela (ágio e leilão), pesagem com os pesos da planilha da Palmeiras
(e com 1.000 animais), PDFs, envio ao Drive (receptor de mentira), dados salvos depois de fechar, funcionamento sem
internet e atualização automática. Sai com erro se algo falhar."""
import json
import os
import re
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright
from telas_melhorias import agio_novidades, ganho_de_peso, pasto  # melhorias de 14/12/2026

SITE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'site')
SAIDA = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else 'testes/saida')
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORTA = 8765
URL = f'http://localhost:{PORTA}/index.html'
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
os.makedirs(SAIDA, exist_ok=True)

falhas, total = [], [0]


def ok(cond, nome, extra=''):
    total[0] += 1
    if not cond:
        falhas.append(f'{nome} {extra}'.strip())
        print('FALHOU:', nome, extra[:300])


def texto(page, sel):
    return page.inner_text(sel).replace('\xa0', ' ')


def montar(sha=None):
    env = dict(os.environ)
    if sha:
        env['GITHUB_SHA'] = sha
    subprocess.run(['node', os.path.join(RAIZ, 'ferramentas', 'montar.js'), SITE], check=True, env=env, stdout=subprocess.DEVNULL)


# Receptor de mentira, que se comporta como o Apps Script do Google: POST -> 302 -> GET com a resposta (CORS liberado).
PORTA_RECEPTOR = 8767
RECEBIDOS, CONSULTAS_PREVIAS, FALHAR = [], [], [False]


class Receptor(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_OPTIONS(self):  # o Google não aceita a consulta prévia: o app não pode depender dela
        CONSULTAS_PREVIAS.append(self.path)
        self.send_response(405)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()

    def do_POST(self):
        corpo = self.rfile.read(int(self.headers.get('Content-Length') or 0))
        RECEBIDOS.append({'tipo': self.headers.get('Content-Type'), 'corpo': json.loads(corpo)})
        self.send_response(302)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Location', f'http://localhost:{PORTA_RECEPTOR}/echo?k={len(RECEBIDOS)}')
        self.end_headers()

    def do_GET(self):
        resp = {'ok': False, 'erro': 'teste de falha'} if FALHAR[0] else {'ok': True, 'link': 'https://drive.google.com/file/d/teste'}
        b = json.dumps(resp).encode()
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)


receptor = ThreadingHTTPServer(('127.0.0.1', PORTA_RECEPTOR), Receptor)
threading.Thread(target=receptor.serve_forever, daemon=True).start()


def ligar_envio():  # nos testes, o envio vai para o receptor de mentira, nunca para o Drive de verdade
    cfg = os.path.join(SITE, 'config.js')
    t = open(cfg, encoding='utf-8').read()
    novo = re.sub(r"envioUrl: '[^']*'", f"envioUrl: 'http://localhost:{PORTA_RECEPTOR}/exec'", t)
    if 'localhost' not in novo:
        sys.exit('ERRO: não achei envioUrl em config.js para trocar pelo receptor de teste')
    open(cfg, 'w', encoding='utf-8').write(novo)


def tocar_enviar_agora(page):
    # depois de recarregar, o app tenta enviar sozinho e pode terminar antes do toque: se o aviso já sumiu, está certo
    try:
        if page.is_visible('#pendentes'):
            page.click('#pend-btn', timeout=8000)
    except Exception:
        pass


def esperar(cond, segundos=15):
    fim = time.time() + segundos
    while time.time() < fim:
        if cond():
            return True
        time.sleep(0.2)
    return False


ligar_envio()
servidor = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORTA), '--bind', '127.0.0.1', '--directory', SITE],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
erros_console, falhas_rede = [], []
try:
    with sync_playwright() as p:
        nav = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--host-resolver-rules=MAP localhost 127.0.0.1'])
        ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                              locale='pt-BR', timezone_id='America/Cuiaba', accept_downloads=True)
        ctx.route('https://script.google.com/**', lambda rota: rota.abort())  # segurança: teste nunca grava no Drive de verdade
        page = ctx.new_page()
        page.on('console', lambda m: erros_console.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: erros_console.append('pageerror: ' + str(e)))
        page.on('requestfailed', lambda rq: falhas_rede.append(f"{time.strftime('%H:%M:%S')} {rq.method} {rq.url[:90]} {rq.failure}"))
        page.goto(URL)
        page.wait_for_load_state('networkidle')
        ok('Calculadora Pecuária' in page.inner_text('h1'), 'título')
        ok('versão 1.0.0-' in texto(page, '#rodape'), 'versão no rodapé', texto(page, '#rodape'))
        ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'sem rolagem para o lado')

        # ---------------- ÁGIO: só o preço do kg vivo e a arroba do dia (Geraldo e Gustavo, 09/12/2026) ----------------
        abas = [x.strip() for x in page.locator('nav.abas button').all_inner_texts()]
        ok(abas == ['Ágio', 'Leilão', 'Pesagem', 'Pasto'], 'abas: Ágio, Leilão, Pesagem e Pasto', str(abas))
        ok(page.is_visible('#painel-agio') and texto(page, '#agio-res') == '', 'abre no Ágio, sem resultado enquanto o kg vivo está vazio')
        page.fill('#ag-kg', '14')
        ok('Preencha a arroba do dia' in texto(page, '#agio-res'), 'sem a arroba do dia: pede a arroba', texto(page, '#agio-res'))
        page.fill('#arrobaDia', '320')
        ok('Atualizada hoje' in texto(page, '#arroba-quando'), 'data da arroba')
        a = texto(page, '#agio-res')
        ok('Ágio de 31,25%' in a and 'R$ 420,00 ÷ R$ 320,00 = 1,3125' in a and 'Valor da @\nR$ 420,00\nR$ 14,00 por kg × 30' in a and 'Arroba do dia\nR$ 320,00' in a,
           'ágio: R$ 14,00 × 30 = R$ 420,00; ÷ R$ 320,00 = 31,25%', a)
        ok(page.get_attribute('#agio-res .ver', 'class') == 'ver empate' and 'BOM' not in a and 'CARO' not in a, 'sem referência: não diz se é bom ou ruim')
        ok('Digite o ágio de referência para ver o semáforo' in a, 'sem referência: pede a referência para o semáforo', a)
        page.fill('#ag-ref', '40')
        a = texto(page, '#agio-res')
        ok('BOM PARA COMPRAR' in a and 'R$ 0,93 por kg abaixo da referência de 40%' in a and page.get_attribute('#agio-res .ver', 'class') == 'ver ganha',
           'referência de 40%: comprando a R$ 14,00 é bom (referência = R$ 14,93 por kg)', a)
        ok('Referência\nágio de 40%\nR$ 448,00 por @ · R$ 14,93 por kg' in a, 'a referência vira preço por @ e por kg', a)
        page.click('[data-un="ag-papel"] button[data-v="venda"]')
        a = texto(page, '#agio-res')
        ok('BARATO PARA VENDER' in a and page.get_attribute('#agio-res .ver', 'class') == 'ver perde' and '(8,75 pontos)' in a,
           'vendendo 8,75 pontos abaixo da referência: vermelho', a)
        page.fill('#ag-kg', '16')
        a = texto(page, '#agio-res')
        ok('BOM PARA VENDER' in a and 'Ágio de 50,00%' in a and 'R$ 1,07 por kg acima da referência de 40%' in a, 'vendendo acima da referência: bom', a)
        page.click('[data-un="ag-papel"] button[data-v="compra"]')
        ok('CARO PARA COMPRAR' in texto(page, '#agio-res') and page.get_attribute('#agio-res .ver', 'class') == 'ver perde',
           'comprando 10 pontos acima da referência: vermelho', texto(page, '#agio-res'))
        # semáforo: até 5 pontos acima da referência é amarelo (comprando); até 5 abaixo, vendendo
        page.fill('#ag-kg', '15')
        a = texto(page, '#agio-res')
        ok('ATENÇÃO' in a and page.get_attribute('#agio-res .ver', 'class') == 'ver atencao' and 'R$ 0,07 por kg acima da referência de 40% (0,63 pontos)' in a
           and 'Semáforo: verde até 40%, amarelo até 45%, vermelho acima.' in a, 'comprando 0,63 ponto acima: amarelo', a)
        page.fill('#ag-kg', '15,50')
        ok('CARO PARA COMPRAR' in texto(page, '#agio-res') and '(5,31 pontos)' in texto(page, '#agio-res'), 'comprando 5,31 pontos acima: vermelho', texto(page, '#agio-res'))
        page.click('[data-un="ag-papel"] button[data-v="venda"]')
        page.fill('#ag-kg', '14,80')
        a = texto(page, '#agio-res')
        ok('ATENÇÃO' in a and page.get_attribute('#agio-res .ver', 'class') == 'ver atencao' and 'Semáforo: verde de 40% para cima, amarelo até 35%, vermelho abaixo.' in a,
           'vendendo 1,25 ponto abaixo: amarelo', a)
        page.click('[data-un="ag-papel"] button[data-v="compra"]')
        page.fill('#ag-kg', '14')
        page.fill('#ag-ref', '31,25')
        ok('NA REFERÊNCIA' in texto(page, '#agio-res'), 'na referência', texto(page, '#agio-res'))
        page.fill('#ag-ref', '40')
        page.fill('#ag-kg', '10')
        ok('Deságio de 6,25%' in texto(page, '#agio-res'), 'deságio: R$ 10,00 × 30 = R$ 300,00', texto(page, '#agio-res'))
        page.fill('#ag-kg', '300')
        ok(page.get_attribute('[data-un="ag-kgUn"] button[data-v="arr"]', 'aria-pressed') == 'true' and 'Deságio de 6,25%' in texto(page, '#agio-res'),
           'R$ 300 é reconhecido como preço por @ (deságio de 6,25%)', texto(page, '#agio-res'))
        page.fill('#ag-kg', '70')
        ok('fora do comum' in texto(page, '#agio-res'), 'kg vivo de R$ 70: avisa que está fora do comum', texto(page, '#agio-res'))
        page.fill('#ag-kg', '14')
        page.fill('#arrobaDia', '3.840')
        ok(texto(page, '#arroba-rot') == 'Valor do animal' and 'digite lá a arroba do dia' in texto(page, '#agio-res'), 'valor do animal no alto: o ágio pede a arroba do dia',
           texto(page, '#agio-res'))
        page.fill('#arrobaDia', '320')
        ok('BOM PARA COMPRAR' in texto(page, '#agio-res'), 'volta para a arroba do dia')
        # categorias: a referência fica salva para cada uma (a primeira escolha leva a que já estava digitada)
        page.click('[data-un="ag-cat"] button[data-v="bezerro"]')
        ok(page.input_value('#ag-ref') == '40' and 'BEZERRO · BOM PARA COMPRAR' in texto(page, '#agio-res'), 'bezerro fica com a referência já digitada', texto(page, '#agio-res'))
        page.click('[data-un="ag-cat"] button[data-v="boi"]')
        a = texto(page, '#agio-res')
        ok(page.input_value('#ag-ref') == '' and 'Digite o ágio de referência do boi magro' in a and page.get_attribute('#agio-res .ver', 'class') == 'ver empate'
           and 'BOI MAGRO' in a, 'boi magro sem referência: pede a dele', a)
        page.fill('#ag-ref', '20')
        ok('BOI MAGRO · CARO PARA COMPRAR' in texto(page, '#agio-res'), 'boi magro com referência de 20%: 31,25% é vermelho', texto(page, '#agio-res'))
        page.click('[data-un="ag-cat"] button[data-v="bezerro"]')
        ok(page.input_value('#ag-ref') == '40' and 'BEZERRO · BOM PARA COMPRAR' in texto(page, '#agio-res'), 'volta para o bezerro com a referência dele')
        page.click('[data-un="ag-cat"] button[data-v="boi"]')
        ok(page.input_value('#ag-ref') == '20', 'boi magro guardou a referência dele')
        # vaca magra com deságio: o ± troca o sinal (o teclado do iPhone não tem o menos)
        page.click('[data-un="ag-cat"] button[data-v="vaca"]')
        page.fill('#ag-ref', '6,25')
        page.click('#ag-ref-sinal')
        ok(page.input_value('#ag-ref') == '-6,25', 'botão ± deixa a referência negativa', page.input_value('#ag-ref'))
        page.fill('#ag-kg', '10')
        a = texto(page, '#agio-res')
        ok('VACA MAGRA · NA REFERÊNCIA' in a and 'Deságio de 6,25%' in a and 'Referência\nágio de −6,25%\nR$ 300,00 por @ · R$ 10,00 por kg' in a, 'vaca magra no deságio da referência', a)
        page.fill('#ag-kg', '11')
        ok('VACA MAGRA · CARO PARA COMPRAR' in texto(page, '#agio-res'), 'vaca magra com ágio de 3,13%: vermelho', texto(page, '#agio-res'))
        page.click('#ag-ref-sinal')
        ok(page.input_value('#ag-ref') == '6,25', 'botão ± tira o sinal de novo')
        page.click('#ag-ref-sinal')
        # peso médio (opcional): valor por cabeça e ágio por cabeça
        page.click('[data-un="ag-cat"] button[data-v="bezerro"]')
        page.fill('#ag-kg', '14')
        page.fill('#ag-peso', '200')
        a = texto(page, '#agio-res')
        ok('Valor por cabeça\nR$ 2.800,00\n200 kg × R$ 14,00' in a and 'Ágio por cabeça\nR$ 666,67\nR$ 100,00 por @ × 6,67 @' in a, 'peso médio: valor e ágio por cabeça', a)
        page.fill('#ag-kg', '10')
        ok('Deságio por cabeça\nR$ 133,33\nR$ 20,00 por @ × 6,67 @' in texto(page, '#agio-res'), 'peso médio com deságio', texto(page, '#agio-res'))
        page.fill('#ag-kg', '14')
        tx = page.evaluate('App.Calc.texto()')
        ok('Calculadora Produção · Ágio · Bezerro' in tx and 'Peso médio: 200 kg · valor por cabeça R$ 2.800,00 · ágio por cabeça R$ 666,67' in tx
           and 'Semáforo: verde (bom para comprar): R$ 0,93 por kg abaixo da referência de 40% (8,75 pontos)' in tx and '\xa0' not in tx, 'texto do Compartilhar', tx)
        agio_novidades(page, ok, texto, SAIDA)  # testes/telas_melhorias.py
        ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'ágio: sem rolagem para o lado')
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=os.path.join(SAIDA, 'agio.png'))

        # ---------------- LEILÃO (contas conferidas à parte, em Python; @ = peso ÷ 30) ----------------
        page.click('#aba-leilao')
        ok(page.is_visible('#d-l-ref') and not page.is_visible('#d-l-ref[open]'), 'referências do leilão: quadro fechado')
        ok(page.locator('#d-l-cond').count() == 0 and page.locator('#l-com, #l-nome, [data-un="l-papel"], [data-un="l-pag"]').count() == 0,
           'leilão sem o quadro de condições (comissão, pagamento, comprando ou vendendo)')
        page.click('#d-l-ref > summary')
        page.fill('#lr-bezerro', '400')
        ok('1 de 8 preenchidas' in texto(page, '#l-ref-resumo'), 'resumo das referências', texto(page, '#l-ref-resumo'))
        botoes = [x.strip() for x in page.locator('#l-passos button').all_inner_texts()]
        ok(botoes == ['−10', '+10', '+20', '+50', '+100'], 'botões do lance por cabeça: 10, 20, 50 e 100', str(botoes))
        page.fill('#l-lote', '12')
        page.fill('#l-qtd', '20')
        page.fill('#l-peso', '200')
        r = texto(page, '#res-leilao')
        ok('Pode ir até R$ 2.666,67 por cabeça' in r and '= R$ 13,33 por kg · R$ 400,00 por @ · pela referência bezerro' in r, 'leilão: limite por cabeça (à vista)', r)
        ok(page.is_hidden('#l-parcelas') and page.is_visible('text=Cabeça, kg ou @: à vista.'), 'lance por cabeça: à vista, sem perguntar parcelas')
        # lance por parcela: pergunta quantas são
        page.click('[data-un="l-lanceUn"] button[data-v="parc"]')
        ok(page.is_visible('#l-parcelas') and page.is_hidden('text=Cabeça, kg ou @: à vista.'), 'lance por parcela: aparece "Quantas parcelas?"')
        r = texto(page, '#res-leilao')
        ok('Preencha o número de parcelas' in r, 'lance por parcela: pede o número de parcelas', r)
        page.fill('#l-parcelas', '30')
        r = texto(page, '#res-leilao')
        ok('Pode ir até R$ 88,89 por parcela (30x)' in r, 'leilão: limite por parcela', r)
        ok('= R$ 2.666,67 por cabeça · R$ 13,33 por kg · R$ 400,00 por @ · pela referência bezerro' in r, 'leilão: limite por cabeça, kg e @', r)
        ok('Aguardando o lance' in r, 'leilão: espera o lance', r)
        botoes = [x.strip() for x in page.locator('#l-passos button').all_inner_texts()]
        ok(botoes == ['−1', '+1', '+2', '+5', '+10'], 'botões do lance por parcela: 1, 2, 5 e 10', str(botoes))
        page.fill('#l-lance', '86')
        r = texto(page, '#res-leilao')
        ok('Compensa' in r and 'R$ 86,67 por cabeça abaixo da referência bezerro (3,25%) · R$ 1.733,33 no lote' in r, 'leilão: compensa', r)
        d_ = texto(page, '#res-leilao-det')
        for trecho in ['Lance\nR$ 86,00 por parcela (30x)', 'Valor por cabeça\nR$ 2.580,00', 'Por kg\nR$ 12,90', 'Por @\nR$ 387,00',
                       'Referência por cabeça\nR$ 2.666,67', 'Ágio sobre a arroba do dia\n+20,94%', 'Valor do lote (20 cabeças)\nR$ 51.600,00',
                       'Lote pela referência\nR$ 53.333,33']:
            ok(trecho in d_, 'leilão: conta tem ' + trecho.replace('\n', ' = '), d_)
        ok('omiss' not in d_ and 'vista equivalente' not in d_, 'leilão: conta sem comissão e sem juros', d_)
        ok(texto(page, '#l-faixa') == 'Peso de bezerro: até 9 @ (270 kg).', 'faixa de peso do bezerro', texto(page, '#l-faixa'))
        page.click('#l-passos [data-passo="10"]')
        ok(page.input_value('#l-lance') == '96', 'botão + 10 no lance', page.input_value('#l-lance'))
        r = texto(page, '#res-leilao')
        ok('Passou do limite' in r and 'R$ 213,33 por cabeça acima da referência bezerro (8,00%) · R$ 4.266,67 no lote' in r, 'leilão: passou do limite', r)
        page.click('#l-passos [data-passo="-1"]')
        ok(page.input_value('#l-lance') == '95' and 'R$ 183,33 por cabeça acima' in texto(page, '#res-leilao'), 'botão − 1 no lance')
        page.fill('#l-lance', '86')
        page.screenshot(path=os.path.join(SAIDA, 'leilao.png'), full_page=True)
        page.click('#l-arrematei')
        ok(page.input_value('#l-lote') == '13' and page.input_value('#l-lance') == '' and page.input_value('#l-peso') == '', 'próximo lote: nº seguinte e campos limpos')
        ok(page.input_value('#l-parcelas') == '30', 'próximo lote: o número de parcelas continua')
        ok('Lotes arrematados' in texto(page, '#l-lista-card') and 'Lote 12 · Bezerro' in texto(page, '#l-lista'), 'lote entrou na lista')
        # novilha sem referência própria, lance por @ (à vista): compara com a arroba do dia (R$ 320)
        page.click('[data-un="l-cat"] button[data-v="novilha"]')
        page.fill('#l-qtd', '10')
        page.fill('#l-peso', '300')
        page.click('[data-un="l-lanceUn"] button[data-v="arr"]')
        ok(page.is_hidden('#l-parcelas'), 'lance por @: não pergunta parcelas')
        page.fill('#l-lance', '296')
        r = texto(page, '#res-leilao')
        ok('Pode ir até R$ 320,00 por @' in r and '= R$ 3.200,00 por cabeça · R$ 10,67 por kg · pela arroba do dia' in r, 'leilão: sem referência usa a arroba do dia', r)
        ok('R$ 240,00 por cabeça abaixo da arroba do dia (7,50%) · R$ 2.400,00 no lote' in r, 'leilão: novilha compensa', r)
        ok('Lance\nR$ 296,00 por @ (à vista)' in texto(page, '#res-leilao-det'), 'lance por @ aparece como à vista', texto(page, '#res-leilao-det'))
        page.click('#l-arrematei')
        r = texto(page, '#l-resumo')
        for trecho in ['Lotes\n2', 'Cabeças\n30', 'Total\nR$ 81.200,00', 'Média por cabeça\nR$ 2.706,67', 'Média por @\nR$ 348,00', '−R$ 4.133,33 (−4,84%)']:
            ok(trecho in r, 'leilão: total tem ' + trecho.replace('\n', ' = '), r)
        ok('Total dos lances' not in r, 'leilão: sem "total dos lances" (não há comissão)', r)
        page.click('#l-proximo')
        # PDF do leilão
        page.click('#l-pdf')
        page.wait_for_selector('#l-pdf-box:not([hidden])', timeout=20000)
        ok(re.search(r'PDF pronto: Leilao_\d\d-\d\d-\d{4}\.pdf', texto(page, '#l-pdf-txt')) is not None, 'nome do PDF do leilão', texto(page, '#l-pdf-txt'))
        with page.expect_download() as d:
            page.click('#l-baixar')
        pdfl = os.path.join(SAIDA, 'leilao.pdf')
        d.value.save_as(pdfl)
        tl = subprocess.run(['pdftotext', '-layout', pdfl, '-'], capture_output=True, text=True).stdout
        for trecho in ['LEILÃO - LOTES ARREMATADOS', 'Bezerro', 'Novilha', 'R$ 86,00 por parcela (30x)', 'R$ 296,00 por @',
                       'R$ 51.600,00', 'R$ 29.600,00', 'R$ 81.200,00', 'Peso médio', '233 kg', 'R$ 348,00',
                       'Lance por cabeça, kg ou @: à vista.', 'Lance por parcela: valor por cabeça = parcela × nº de parcelas.', '@ = peso ÷ 30',
                       'R$ 3.200,00 *', '* Lote sem referência da categoria: comparado com a arroba do dia.',
                       'Página 1 de 1', 'Produção Consultoria Rural']:
            ok(trecho in tl, 'PDF do leilão tem: ' + trecho, tl[:600])
        ok('Comissão' not in tl and 'Total dos lances' not in tl and 'juros' not in tl, 'PDF do leilão sem comissão e sem juros', tl[:600])
        # dados guardados por versões antigas (Compra, Venda e as condições do leilão): saem ao abrir, sem perder a lista
        page.evaluate("""() => {
          const e = JSON.parse(localStorage.getItem('calcProducao.v1'));
          Object.assign(e.campos, {'l-com': '5', 'l-nparc': '1', 'l-juros': '1', 'l-nome': 'Leilão antigo', 'l-rend': '52', 'c-kg': '14', 'v-preco': '300'});
          Object.assign(e.un, {'l-papel': 'venda', 'l-pag': 'parc', 'c-precoUn': 'kg'});
          e.abertos['d-l-cond'] = true; e.abertos['d-c-calc'] = true;
          localStorage.setItem('calcProducao.v1', JSON.stringify(e));
        }""")
        page.reload()
        page.wait_for_load_state('networkidle')
        ok(page.is_visible('#painel-leilao') and 'Lotes\n2' in texto(page, '#l-resumo'), 'leilão continua salvo depois de fechar')
        ok(page.input_value('#lr-bezerro') == '400' and page.input_value('#l-parcelas') == '30', 'referências e número de parcelas continuam salvos')
        sobras = page.evaluate("""() => [].concat(Object.keys(App.est.campos), Object.keys(App.est.un), Object.keys(App.est.abertos))
          .filter(k => /^(l-com|l-nparc|l-juros|l-nome|l-rend|l-papel|l-pag|d-l-cond|c-|v-|d-c-)/.test(k))""")
        ok(sobras == [], 'dados das telas antigas saem ao abrir', str(sobras))
        page.fill('#l-qtd', '20')
        page.fill('#l-peso', '200')
        page.click('[data-un="l-cat"] button[data-v="bezerro"]')
        page.click('[data-un="l-lanceUn"] button[data-v="parc"]')
        page.fill('#l-lance', '86')
        ok('R$ 86,67 por cabeça abaixo da referência bezerro (3,25%)' in texto(page, '#res-leilao'), 'com dados antigos a conta continua sem comissão e sem juros', texto(page, '#res-leilao'))
        page.click('#l-proximo')
        page.click('#l-novo')
        page.click('#l-novo')
        ok(page.is_hidden('#l-lista-card'), 'novo leilão limpa a lista')
        ok('As referências continuam' in texto(page, '#toast'), 'novo leilão: aviso', texto(page, '#toast'))

        # ---------------- faixa de peso da categoria, com botão para trocar ----------------
        page.click('[data-un="l-cat"] button[data-v="bezerro"]')
        page.fill('#l-peso', '380')
        r = texto(page, '#l-faixa')
        ok('Peso de bezerro: até 9 @ (270 kg). Com 380 kg (12,7 @), parece boi.' in r, 'faixa de peso: avisa que parece boi', r)
        page.click('#l-faixa [data-trocar-cat="boi"]')
        ok(page.get_attribute('[data-un="l-cat"] button[data-v="boi"]', 'aria-pressed') == 'true' and texto(page, '#l-faixa') == 'Peso de boi: acima de 11 @ (330 kg).',
           'faixa de peso: troca para boi com um toque', texto(page, '#l-faixa'))
        page.click('[data-un="l-cat"] button[data-v="touro"]')
        ok(page.is_hidden('#l-faixa'), 'touro sem faixa de peso')
        page.click('[data-un="l-cat"] button[data-v="bezerro"]')
        page.fill('#l-peso', '')
        # unidade reconhecida pelo valor: 5.147,13 é por cabeça; 386 no touro (que estava por cabeça) é por @
        page.fill('#lr-garrote', '5.147,13')
        ok(page.get_attribute('[data-un="lr-garroteUn"] button[data-v="cab"]', 'aria-pressed') == 'true', 'referência 5.147,13 vira por cabeça sozinha')
        page.fill('#lr-touro', '386')
        page.locator('#lr-touro').blur()
        ok(page.get_attribute('[data-un="lr-touroUn"] button[data-v="arr"]', 'aria-pressed') == 'true', 'referência 386 do touro vira por @ ao sair do campo')
        page.fill('#lr-garrote', '')
        page.fill('#lr-touro', '')
        page.click('#aba-agio')
        ok(page.is_hidden('#d-l-ref'), 'referências só no leilão')

        # ---------------- PASTO: lotação e suplementação (testes/telas_melhorias.py) ----------------
        pasto(page, ok, texto, SAIDA)

        # ---------------- PESAGEM (pesos da planilha Pesagem_Embarque_Palmeiras) ----------------
        page.click('#aba-pesagem')
        ok(page.is_hidden('#d-l-ref'), 'referências escondidas na pesagem')
        page.fill('#pz-fazenda', 'Palmeiras Agropastoril')
        page.fill('#pz-tecnico', 'Rogers')
        page.fill('#pz-destino', 'Frigorífico')
        page.fill('#pz-balanca', 'Balança do curral')
        ok(texto(page, '#pz-lote-rot') == 'Lote' and page.get_attribute('#pz-sep [data-sep="lote"]', 'aria-pressed') == 'true', 'pesagem nova: separada por lote')
        page.fill('#pz-lote', '1')
        page.fill('#pz-raca', 'Nelore')
        for w in ['450', '800', '710']:
            page.fill('#pz-peso', w)
            page.press('#pz-peso', 'Enter')
        ok('3 cab.' in texto(page, '#pz-cont') and 'Lote 1' in texto(page, '#pz-cont'), 'contador do lote 1', texto(page, '#pz-cont'))
        ok('lote 1 · Nelore · 710,0 kg' in texto(page, '#pz-msg'), 'confirmação com lote e raça', texto(page, '#pz-msg'))
        ok(page.input_value('#pz-lote') == '1' and page.input_value('#pz-raca') == 'Nelore', 'lote e raça continuam preenchidos para o próximo animal')
        ok(page.locator('#pz-racas option[value="Tabapuã"]').count() == 1, 'sugestões de raça')
        ok([x.strip() for x in page.locator('#pz-botoes-raca button').all_inner_texts()] == ['Nelore', 'Angus', 'Cruzado'] and
           texto(page, '#pz-botoes-raca [aria-pressed="true"]') == 'Nelore', 'botões de raça, com a escolhida marcada')
        page.fill('#pz-lote', '2')
        page.focus('#pz-peso')
        page.evaluate("window.__saiu = 0; document.getElementById('pz-peso').addEventListener('blur', () => window.__saiu++)")
        page.tap('#pz-botoes-raca [data-raca="Angus"]')
        ok(page.input_value('#pz-raca') == 'Angus' and texto(page, '#pz-botoes-raca [aria-pressed="true"]') == 'Angus', 'um toque no botão troca a raça')
        ok(page.evaluate("document.activeElement.id") == 'pz-peso' and page.evaluate('window.__saiu') == 0, 'o toque no botão não tira o cursor do peso (teclado continua aberto)',
           str(page.evaluate('window.__saiu')))
        page.fill('#pz-brinco', '1234')
        page.press('#pz-brinco', 'Enter')
        ok(page.evaluate("document.activeElement.id") == 'pz-peso', 'Enter no brinco vai para o peso')
        page.fill('#pz-peso', '543')
        page.press('#pz-peso', 'Enter')
        page.fill('#pz-raca', ' nelore ')
        page.fill('#pz-brinco', '1234')
        page.fill('#pz-peso', '651')
        page.press('#pz-peso', 'Enter')
        ok('já foi pesado' in texto(page, '#pz-msg'), 'aviso de brinco repetido', texto(page, '#pz-msg'))
        page.fill('#pz-brinco', '1235')
        page.press('#pz-peso', 'Enter')
        page.fill('#pz-peso', '4525')
        page.press('#pz-peso', 'Enter')
        ok('fora do comum' in texto(page, '#pz-msg'), 'aviso de peso fora do comum')
        page.click('#pz-add')
        ok('Total\n6 cab.' in texto(page, '#pz-cont'), 'confirmou o peso estranho no segundo toque', texto(page, '#pz-cont'))
        page.click('#pz-desfazer')
        ok(page.input_value('#pz-peso') == '4525', 'desfazer devolve o peso para o campo', page.input_value('#pz-peso'))
        page.fill('#pz-peso', '')
        r = texto(page, '#pz-resumo')
        ok('Cabeças pesadas\n5' in r, 'pesagem: 5 cabeças (planilha: 5)', r)
        ok('3.154,0 kg · 105,13 @' in r, 'pesagem: peso total (planilha: 3154 kg e 105,13 @)', r)
        ok('630,8 kg · 21,03 @' in r, 'pesagem: média (planilha: 630,8 kg e 21,03 @)', r)
        ok('450,0 kg · 800,0 kg' in r, 'pesagem: mais leve e mais pesado (planilha: 450 e 800)', r)
        ok('R$ 33.642,67' in r, 'pesagem: valor total com arroba de R$ 320', r)
        ok(re.search(r'Lote 1 · 3 cab\.\s*total 1\.960,0 kg · R\$ 20\.906,67\s*653,3 kg\s*média · 21,78 @', r) is not None, 'pesagem: linha do lote 1', r)
        ok(re.search(r'Lote 2 · 2 cab\.\s*total 1\.194,0 kg · R\$ 12\.736,00\s*597,0 kg\s*média · 19,90 @', r) is not None, 'pesagem: linha do lote 2', r)
        ok('Por raça' in r and re.search(r'Nelore · 4 cab\.\s*total 2\.611,0 kg', r) is not None and 'Angus · 1 cab.' in r, 'resumo por raça na tela', r)
        ok(texto(page, 'button.animal[data-n="4"] .d') == 'lote 2 · Angus · brinco 1234', 'lista mostra lote, raça e brinco', texto(page, 'button.animal[data-n="4"] .d'))
        busca = "q => { const b = document.getElementById('pz-busca'); b.value = q; b.dispatchEvent(new Event('input', {bubbles: true})); }"
        page.evaluate(busca, 'angus')
        ok(page.locator('#pz-lista button.animal').count() == 1 and page.locator('#pz-lista button.animal[data-n="4"]').count() == 1, 'busca pela raça')
        page.evaluate(busca, 'NELORE')
        ok(page.locator('#pz-lista button.animal').count() == 4, 'busca pela raça sem diferença de maiúscula', str(page.locator('#pz-lista button.animal').count()))
        page.evaluate(busca, '')
        # corrigir um animal na lista
        page.click('button.animal[data-n="2"]')
        ok(page.input_value('#ed-raca') == 'Nelore' and texto(page, 'label[for="ed-lote"]') == 'Lote', 'corrigir: mostra a raça')
        page.fill('#ed-peso', '801')
        page.click('#ed-salvar')
        ok('3.155,0 kg' in texto(page, '#pz-resumo'), 'corrigir peso na lista')
        page.click('button.animal[data-n="2"]')
        page.fill('#ed-peso', '800')
        page.click('#ed-salvar')
        page.screenshot(path=os.path.join(SAIDA, 'pesagem.png'), full_page=True)
        # finalizar e PDF
        page.click('#pz-finalizar')
        page.wait_for_selector('#pz-pdf:not([hidden])', timeout=20000)
        ok('Pesagem_Embarque_Palmeiras_Agropastoril_' in texto(page, '#pz-pdf-txt'), 'nome do PDF', texto(page, '#pz-pdf-txt'))
        with page.expect_download() as d:
            page.click('#pz-baixar')
        pdf = os.path.join(SAIDA, 'pesagem.pdf')
        d.value.save_as(pdf)
        t = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True).stdout
        for trecho in ['EMBARQUE DE GADO - PESAGEM INDIVIDUAL', 'Palmeiras Agropastoril', 'Rogers', 'Frigorífico', 'RESUMO GERAL',
                       'POR LOTE', 'PESAGEM INDIVIDUAL', '3.154,0', '105,13', '630,8', '21,03', 'R$ 33.642,67', 'R$ 10,67',
                       'Total: 5 cab.', 'Pesado e revisado por Rogers.', 'Página 1 de 1', 'Produção Consultoria Rural',
                       'POR RAÇA', 'Angus, Nelore', '2.611,0', '652,8']:
            ok(trecho in t, 'PDF tem: ' + trecho)
        ok(re.search(r'Nº\s+Lote\s+Raça\s+Brinco / ID', t) is not None and re.search(r'\b4\s+2\s+Angus\s+1234\s+543,0', t) is not None, 'PDF: coluna da raça na pesagem individual')
        ok('Sem raça' not in t and 'POR BAIA' not in t, 'PDF: todas com raça, separado por lote')
        ok('motorista' not in t and 'Conferido' not in t and 'Técnico responsável' not in t, 'PDF sem linhas de assinatura')
        ok(not page.is_hidden('#pz-hist-card') and 'Palmeiras Agropastoril' in texto(page, '#pz-hist'), 'histórico')
        # envio para o Drive da Produção
        ok(esperar(lambda: len(RECEBIDOS) >= 1), 'pesagem enviada sozinha ao finalizar')
        if RECEBIDOS:
            c = RECEBIDOS[0]['corpo']
            import base64
            ok(base64.b64decode(c['pdf'])[:5] == b'%PDF-', 'PDF chega inteiro no receptor')
            ok(c['chave'] == 'producao-pesagem-2026' and c['fazenda'] == 'Palmeiras Agropastoril' and c['tecnico'] == 'Rogers', 'dados da pesagem no envio')
            ok(c['resumo']['cab'] == 5 and c['resumo']['kgTot'] == 3154 and len(c['animais']) == 5 and c['rend'] == 50, 'resumo e animais no envio', json.dumps(c['resumo']))
            ok(c['nome'].startswith('Pesagem_Embarque_Palmeiras_Agropastoril_'), 'nome do PDF no envio')
            ok(c['separar'] == 'Lote' and [a['raca'] for a in c['animais']] == ['Nelore', 'Nelore', 'Nelore', 'Angus', 'Nelore'], 'raça de cada animal no envio (escrita "nelore" vira "Nelore")',
               json.dumps([a.get('raca') for a in c['animais']]))
            ok(c['resumo']['racas'].startswith('Nelore: 4 cab., média 652,8 kg') and 'Angus: 1 cab.' in c['resumo']['racas'], 'resumo das raças no envio', c['resumo']['racas'])
            ok((RECEBIDOS[0]['tipo'] or '').startswith('text/plain'), 'envio simples, sem consulta prévia', str(RECEBIDOS[0]['tipo']))
        ok(not CONSULTAS_PREVIAS, 'o navegador não fez consulta prévia (o Google não aceita)')
        ok(esperar(lambda: 'enviada para a Produção' in texto(page, '#pz-hist'), 5), 'histórico mostra enviada', texto(page, '#pz-hist'))
        ok(page.is_hidden('#pendentes'), 'sem aviso de pendência quando tudo foi enviado')
        # receptor recusando: fica marcado, aparece o aviso no alto e o botão "Enviar agora" resolve
        FALHAR[0] = True
        page.click('#pz-finalizar')
        ok(esperar(lambda: 'ainda não enviada: teste de falha' in texto(page, '#pz-hist'), 10), 'mostra quando o receptor recusa', texto(page, '#pz-hist'))
        ok(esperar(lambda: page.is_visible('#pendentes') and '1 pesagem ainda não foi para a Produção' in texto(page, '#pendentes'), 5),
           'aviso no alto: pesagem sem enviar', texto(page, '#pendentes') if page.is_visible('#pendentes') else 'escondido')
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=os.path.join(SAIDA, 'aviso-pendente.png'))
        FALHAR[0] = False
        tocar_enviar_agora(page)
        ok(esperar(lambda: 'enviada para a Produção' in texto(page, '#pz-hist'), 10), 'botão Enviar agora envia')
        ok(esperar(lambda: page.is_hidden('#pendentes'), 5), 'aviso some depois de enviar')
        # pode haver uma tentativa a mais (o app confere a fila 3 s depois de abrir); o que importa é o mesmo id em todas
        ok(len(RECEBIDOS) >= 3 and len({x['corpo']['id'] for x in RECEBIDOS}) == 1, 'reenvio usa o mesmo id (o receptor atualiza, não duplica)',
           str([x['corpo']['id'] for x in RECEBIDOS]))

        # ---------------- resultado do abate (romaneio do frigorífico), lançado na pesagem finalizada ----------------
        ok('Lançar resultado do abate' in texto(page, '#pz-hist'), 'pesagem finalizada: link para o abate')
        page.click('#pz-hist [data-habate]')
        ok(page.is_visible('#ab-ed') and page.evaluate("document.activeElement.id") == 'ab-carcaca', 'abre o quadro do abate com o cursor no peso de carcaça')
        page.fill('#ab-carcaca', '113,544')
        ok(page.get_attribute('#ab-un [data-abun="arr"]', 'aria-pressed') == 'true' and texto(page, '#ab-suf') == '@', 'peso de carcaça em @ reconhecido pelo valor')
        page.fill('#ab-carcaca', '1.703,16')
        ok(page.get_attribute('#ab-un [data-abun="kg"]', 'aria-pressed') == 'true' and texto(page, '#ab-suf') == 'kg', 'peso de carcaça em kg reconhecido pelo valor')
        ra = texto(page, '#ab-res')
        ok('54,00%' in ra and 'na pesagem: 50,0%' in ra and '113,54 @' in ra and '22,71 @ por cabeça' in ra, 'rendimento real do abate', ra)
        ok('Digite o valor da @ vendida' in ra, 'sem o valor da @: pede o valor', ra)
        page.fill('#ab-arroba', '320')
        page.fill('#ab-bonif', '500')
        ra = texto(page, '#ab-res')
        ok('R$ 36.334,08' in ra and 'R$ 500,00' in ra and 'R$ 36.834,08' in ra and 'R$ 7.366,82' in ra and 'R$ 11,68 por kg vivo' in ra, 'valor da venda do abate', ra)
        ok('falta atualizar o PDF' in texto(page, '#pz-hist') and page.evaluate("document.activeElement.id") == 'ab-bonif', 'lembra de atualizar o PDF, sem tirar o cursor')
        page.screenshot(path=os.path.join(SAIDA, 'abate.png'), full_page=True)
        antes_abate = len(RECEBIDOS)
        page.click('#ab-salvar')
        page.wait_for_selector('#pz-pdf:not([hidden])', timeout=20000)
        ok(page.is_hidden('#ab-ed') and 'Abate: rendimento 54,0% · R$ 36.834,08' in texto(page, '#pz-hist') and 'falta atualizar' not in texto(page, '#pz-hist'),
           'abate salvo na pesagem', texto(page, '#pz-hist'))
        ok(esperar(lambda: len(RECEBIDOS) > antes_abate, 15), 'abate enviado para a Produção')
        if len(RECEBIDOS) > antes_abate:
            ca = RECEBIDOS[-1]['corpo']
            ok(ca['id'] == RECEBIDOS[0]['corpo']['id'] and ca['abate']['rendimento'] == 54 and ca['abate']['valorTotal'] == 36834.08 and ca['abate']['bonificacao'] == 500
               and ca['abate']['cab'] == 5 and ca['abate']['carcacaKg'] == 1703.2, 'envio leva o abate, na mesma pesagem', json.dumps(ca.get('abate')))
        with page.expect_download() as d:
            page.click('#pz-baixar')
        pdfa = os.path.join(SAIDA, 'pesagem-abate.pdf')
        d.value.save_as(pdfa)
        ta = subprocess.run(['pdftotext', '-layout', pdfa, '-'], capture_output=True, text=True).stdout
        for trecho in ['RESULTADO DO ABATE', '1.703,2', '113,54', '54,00%', '50,0%', 'R$ 320,00', 'R$ 36.334,08', 'R$ 500,00', 'R$ 36.834,08', 'R$ 7.366,82',
                       'R$ 11,68', 'Rendimento de carcaça = peso de carcaça ÷ peso vivo pesado na fazenda.', 'POR LOTE', 'POR RAÇA']:
            ok(trecho in ta, 'PDF do abate tem: ' + trecho, trecho)

        # ---------------- dados continuam depois de fechar ----------------
        page.reload()
        page.wait_for_load_state('networkidle')
        ok(page.input_value('#arrobaDia') == '320', 'arroba continua salva')
        ok(page.is_visible('#painel-pesagem'), 'abre na última aba usada')
        ok('Cabeças pesadas\n5' in texto(page, '#pz-resumo'), 'pesagem continua salva')
        ok('Abate: rendimento 54,0% · R$ 36.834,08' in texto(page, '#pz-hist'), 'resultado do abate continua salvo')
        page.click('#aba-agio')
        ok(page.input_value('#ag-kg') == '14' and page.input_value('#ag-ref') == '40' and page.input_value('#ag-peso') == '200'
           and 'BEZERRO · BOM PARA COMPRAR' in texto(page, '#agio-res'), 'ágio, categoria, peso e referência continuam salvos')
        page.click('[data-un="ag-cat"] button[data-v="boi"]')
        ok(page.input_value('#ag-ref') == '20', 'referência de cada categoria continua salva depois de fechar', page.input_value('#ag-ref'))
        page.click('[data-un="ag-cat"] button[data-v="bezerro"]')

        # ---------------- sem internet ----------------
        pronto = page.evaluate('navigator.serviceWorker.ready.then(() => true)')
        ok(pronto, 'funcionamento sem internet instalado')
        page.reload()
        page.wait_for_load_state('networkidle')
        ok(page.evaluate('!!navigator.serviceWorker.controller'), 'tela controlada pelo modo sem internet')
        ctx.set_offline(True)
        page.reload()
        page.wait_for_load_state('domcontentloaded')
        page.wait_for_timeout(500)
        ok('Calculadora Pecuária' in page.inner_text('h1'), 'abre sem internet')
        ok(page.evaluate("getComputedStyle(document.body).fontFamily").startswith('Inter'), 'fonte da marca')
        ok(page.evaluate("document.fonts.check('16px Inter')"), 'fonte carregada sem internet')
        page.click('#aba-pesagem')
        page.click('#pz-hist [data-hpdf]')
        page.wait_for_selector('#pz-pdf:not([hidden])', timeout=20000)
        ok(True, 'PDF gerado sem internet')
        antes_envio = len(RECEBIDOS)
        page.click('#pz-finalizar')
        ok(esperar(lambda: 'aguardando internet' in texto(page, '#pz-hist'), 10), 'sem internet: pesagem fica aguardando', texto(page, '#pz-hist'))
        ok(page.is_visible('#pendentes') and 'sem internet agora' in texto(page, '#pendentes'), 'aviso no alto: sem internet', texto(page, '#pendentes'))
        page.click('#pz-hist [data-enviar]')
        ok('Sem internet agora' in texto(page, '#toast'), 'enviar agora sem internet explica que vai sozinha', texto(page, '#toast'))
        page.screenshot(path=os.path.join(SAIDA, 'sem-internet.png'))
        ctx.set_offline(False)
        ok(esperar(lambda: len(RECEBIDOS) > antes_envio, 15), 'internet voltou: enviou sozinha')
        ok(esperar(lambda: 'enviada para a Produção' in texto(page, '#pz-hist'), 10), 'histórico mostra enviada depois que a internet voltou')
        ok(esperar(lambda: page.is_hidden('#pendentes'), 5), 'aviso some quando a internet volta e envia')

        # ---------------- atualização automática ----------------
        antes = texto(page, '#rodape')
        montar('abc1234')
        ligar_envio()
        page.evaluate('document.activeElement && document.activeElement.blur()')
        with page.expect_navigation(timeout=20000):
            page.evaluate('navigator.serviceWorker.getRegistration().then(r => r.update())')
        page.wait_for_load_state('networkidle')
        depois = texto(page, '#rodape')
        ok('1.0.0-abc1234' in depois and depois != antes, 'atualizou sozinho para a versão nova', depois)
        page.wait_for_timeout(900)
        ok('atualizado para a versão 1.0.0-abc1234' in texto(page, '#toast'), 'aviso de atualização', texto(page, '#toast'))
        ok('Cabeças pesadas\n5' in texto(page, '#pz-resumo') or page.is_visible('#painel-agio'), 'dados continuam depois da atualização')

        # pesagem grande (150 animais, 3 lotes): PDF com várias páginas
        page.evaluate("""() => {
          const an = []; for (let i = 0; i < 150; i++) an.push({n: i + 1, lote: String(1 + (i % 3)), brinco: 'B' + (1000 + i), peso: 380 + (i * 37) % 200, obs: i % 25 === 0 ? 'mancando' : '', t: i});
          localStorage.setItem('calcProducao.pesagem.v1', JSON.stringify({id: 'pzteste', fazenda: 'Fazenda Teste Grande', data: '2026-12-09', rend: '52',
            tecnico: 'Técnico Teste', balanca: 'B1', destino: 'Frigorífico', horaIni: '07:10', horaFim: '', animais: an, finalizada: false,
            rascunho: {lote: '3', brinco: '', peso: '', obs: ''}}));
        }""")
        page.reload()
        page.wait_for_load_state('networkidle')
        page.click('#aba-pesagem')
        ok('Cabeças pesadas\n150' in texto(page, '#pz-resumo'), 'pesagem grande: 150 cabeças')
        # confinamento: a mesma pesagem separada por baia (pesagem antiga, sem raça nem separação gravadas)
        ok(texto(page, '#pz-lote-rot') == 'Lote' and page.get_attribute('#pz-sep [data-sep="lote"]', 'aria-pressed') == 'true', 'pesagem antiga abre separada por lote')
        page.evaluate("document.getElementById('d-pz-dados').open = true")
        page.click('#pz-sep [data-sep="baia"]')
        ok(texto(page, '#pz-lote-rot') == 'Baia' and 'Baia 3' in texto(page, '#pz-cont'), 'confinamento: o campo vira Baia', texto(page, '#pz-cont'))
        r150 = texto(page, '#pz-resumo')
        ok('Por baia' in r150 and 'Baia 1 · 50 cab.' in r150 and 'Lote' not in r150, 'confinamento: resumo por baia', r150)
        ok('baia 1' in texto(page, '#pz-lista') and texto(page, '#pz-dados-resumo').startswith('Confinamento · '), 'confinamento: lista e dados mostram baia', texto(page, '#pz-dados-resumo'))
        ok(page.evaluate("JSON.parse(localStorage.getItem('calcProducao.pesagem.v1')).separar") == 'baia', 'confinamento: escolha gravada na pesagem')
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=os.path.join(SAIDA, 'pesagem-baia.png'))
        page.click('#pz-finalizar')
        page.wait_for_selector('#pz-pdf:not([hidden])', timeout=30000)
        with page.expect_download() as d:
            page.click('#pz-baixar')
        pdf2 = os.path.join(SAIDA, 'pesagem-grande.pdf')
        d.value.save_as(pdf2)
        t2 = subprocess.run(['pdftotext', '-layout', pdf2, '-'], capture_output=True, text=True).stdout
        paginas = re.findall(r'Página (\d+) de (\d+)', t2)
        ok(len(paginas) >= 3 and all(b == paginas[0][1] for _, b in paginas) and len(paginas) == int(paginas[0][1]), 'PDF grande com todas as páginas numeradas', str(paginas))
        ok('continuação' in t2 and 'Total: 150 cab.' in t2 and 'B1149' in t2 and 'mancando' in t2, 'PDF grande: continuação, total e último animal')
        soma = sum(380 + (i * 37) % 200 for i in range(150))
        ok(f'{soma:,.1f}'.replace(',', 'X').replace('.', ',').replace('X', '.') in t2, 'PDF grande: peso total certo', str(soma))
        ok('Pesado e revisado por Técnico Teste.' in t2 and 'motorista' not in t2 and 'Conferido' not in t2, 'PDF grande: responsável no fim, sem assinatura do motorista')
        ok('POR BAIA' in t2 and 'POR LOTE' not in t2 and re.search(r'Nº\s+Baia\s+Brinco / ID', t2) is not None, 'PDF do confinamento: por baia')
        ok('Raça' not in t2, 'PDF sem raça: sem coluna de raça')
        # lista: só os últimos 30; busca acha qualquer um para corrigir
        ok(page.locator('#pz-lista button.animal').count() == 30, 'lista mostra só os últimos 30', str(page.locator('#pz-lista button.animal').count()))
        ok('Mostrar todos os 150 animais' in texto(page, '#pz-mostrar'), 'botão mostrar todos')
        page.click('#pz-mostrar')
        ok(page.locator('#pz-lista button.animal').count() == 150, 'mostrar todos')
        page.click('#pz-mostrar')
        ok(page.locator('#pz-lista button.animal').count() == 30, 'volta a mostrar 30')
        page.fill('#pz-busca', 'b1005')
        ok(page.locator('#pz-lista button.animal').count() == 1 and page.locator('#pz-lista button.animal[data-n="6"]').count() == 1, 'busca pelo brinco acha animal antigo')
        page.click('#pz-lista button.animal[data-n="6"]')
        page.fill('#ed-peso', str(380 + (5 * 37) % 200 + 1))
        page.click('#ed-salvar')
        ok(f'{soma + 1:,.1f}'.replace(',', 'X').replace('.', ',').replace('X', '.') in texto(page, '#pz-resumo'), 'corrigiu peso de animal antigo achado na busca')
        page.fill('#pz-busca', '7')
        ok(page.locator('#pz-lista button.animal[data-n="7"]').count() == 1, 'busca pelo número')
        page.fill('#pz-busca', 'xyz')
        ok('Nenhum animal com "xyz"' in texto(page, '#pz-lista'), 'busca sem resultado')
        page.fill('#pz-busca', '')
        page.click('#pz-nova')
        page.click('#pz-nova')
        ok(texto(page, '#pz-lote-rot') == 'Lote' and page.evaluate("document.getElementById('d-pz-dados').open") and 'Total\n0 cab.' in texto(page, '#pz-cont'),
           'nova pesagem: volta para lote, com os dados abertos', texto(page, '#pz-cont'))
        campos = {k: page.input_value('#pz-' + k) for k in ['fazenda', 'tecnico', 'balanca', 'destino', 'rend', 'data', 'lote', 'raca', 'busca']}
        ok(campos == {'fazenda': '', 'tecnico': '', 'balanca': '', 'destino': '', 'rend': '50', 'data': page.evaluate('App.hoje()'), 'lote': '', 'raca': '', 'busca': ''},
           'nova pesagem: campos limpos (fazenda, técnico, balança, destino), rendimento 50% e data de hoje', str(campos))
        ok('Pronto para a próxima pesagem' in texto(page, '#toast'), 'nova pesagem: aviso', texto(page, '#toast'))
        ok('Fazenda Teste Grande' in texto(page, '#pz-hist'), 'nova pesagem: a anterior continua salva nas finalizadas', texto(page, '#pz-hist')[:300])
        page.reload()
        page.wait_for_load_state('networkidle')
        page.click('#aba-pesagem')
        ok(page.input_value('#pz-fazenda') == '' and page.input_value('#pz-tecnico') == '', 'nova pesagem: continua limpa depois de fechar')

        # pesagem de 1.000 animais: adicionar continua rápido
        page.evaluate("""() => {
          const an = []; for (let i = 0; i < 1000; i++) an.push({n: i + 1, lote: String(1 + (i % 4)), brinco: 'M' + (5000 + i), peso: 300 + (i * 53) % 300, obs: '', t: i});
          localStorage.setItem('calcProducao.pesagem.v1', JSON.stringify({id: 'pzmil', fazenda: 'Fazenda Mil', data: '2026-12-09', rend: '50',
            tecnico: 'Técnico Mil', balanca: '', destino: '', horaIni: '06:00', horaFim: '', animais: an, finalizada: false,
            rascunho: {lote: '4', brinco: '', peso: '', obs: ''}}));
        }""")
        page.reload()
        page.wait_for_load_state('networkidle')
        page.click('#aba-pesagem')
        ms = page.evaluate("() => { const t = performance.now(); document.getElementById('pz-peso').value = '512'; document.getElementById('pz-add').click(); return performance.now() - t; }")
        print(f'adicionar o animal nº 1001: {ms:.0f} ms')
        ok(ms < 300 and 'Cabeças pesadas\n1001' in texto(page, '#pz-resumo'), 'pesagem de 1.000 animais: adicionar é rápido', f'{ms:.0f} ms')
        ok(page.locator('#pz-lista button.animal').count() == 30, 'pesagem de 1.000: lista continua leve')

        # histórico cheio: sai a mais antiga JÁ enviada; a que ainda não foi enviada fica
        FALHAR[0] = True
        page.evaluate("""() => {
          const h = [], fila = {};
          for (let i = 0; i < 60; i++) {
            h.push({id: 'h' + i, fazenda: 'Hist ' + i, data: '2026-11-01', rend: '50', tecnico: 'T', balanca: '', destino: '', horaIni: '', horaFim: '',
                    animais: [{n: 1, lote: '', brinco: '', peso: 400, obs: '', t: 1}], finalizada: true, finalizadaEm: '2026-11-01T10:00:00Z', arroba: null});
            fila['h' + i] = i === 59 ? {estado: 'erro', tentativas: 3, erro: 'teste'} : {estado: 'enviada', enviadaEm: '2026-11-01T10:00:00Z'};
          }
          localStorage.setItem('calcProducao.historico.v1', JSON.stringify(h));
          localStorage.setItem('calcProducao.envios.v1', JSON.stringify(fila));
        }""")
        page.reload()
        page.wait_for_load_state('networkidle')
        page.click('#aba-pesagem')
        page.click('#pz-finalizar')
        ok(esperar(lambda: page.evaluate('App.Pesagem.historico().length') == 60, 5), 'histórico continua com 60', str(page.evaluate('App.Pesagem.historico().length')))
        ids = page.evaluate('App.Pesagem.historico().map(p => p.id)')
        ok('h59' in ids and 'h58' not in ids and ids[0] == 'pzmil', 'saiu a mais antiga já enviada; a não enviada ficou', str(ids[-3:]))
        ok(esperar(lambda: page.is_visible('#pendentes') and '2 pesagens ainda não foram' in texto(page, '#pendentes'), 10), 'aviso conta 2 sem enviar', texto(page, '#pendentes'))
        FALHAR[0] = False
        tocar_enviar_agora(page)
        ok(esperar(lambda: page.is_hidden('#pendentes'), 20), 'enviar agora manda as duas')
        # histórico muito grande (memória): mesma regra, pelo tamanho
        FALHAR[0] = True
        page.evaluate("""() => {
          const h = [], fila = {}, an = [];
          for (let k = 0; k < 1000; k++) an.push({n: k + 1, lote: '1', brinco: 'G' + (10000 + k), peso: 400 + k % 50, obs: '', t: k});
          for (let i = 0; i < 30; i++) {
            h.push({id: 'g' + i, fazenda: 'Grande ' + i, data: '2026-11-01', rend: '50', tecnico: 'T', balanca: '', destino: '', horaIni: '', horaFim: '',
                    animais: an, finalizada: true, finalizadaEm: '2026-11-01T10:00:00Z', arroba: null});
            fila['g' + i] = i === 29 ? {estado: 'pendente', tentativas: 0} : {estado: 'enviada'};
          }
          localStorage.setItem('calcProducao.historico.v1', JSON.stringify(h));
          localStorage.setItem('calcProducao.envios.v1', JSON.stringify(fila));
        }""")
        page.reload()
        page.wait_for_load_state('networkidle')
        page.click('#aba-pesagem')
        tam_antes = page.evaluate("localStorage.getItem('calcProducao.historico.v1').length")
        page.click('#pz-finalizar')
        ok(esperar(lambda: page.evaluate("localStorage.getItem('calcProducao.historico.v1').length") <= 1500000, 5), 'histórico fica dentro do limite de tamanho',
           f"{tam_antes} -> {page.evaluate('localStorage.getItem(`calcProducao.historico.v1`).length')}")
        ids = page.evaluate('App.Pesagem.historico().map(p => p.id)')
        ok(tam_antes > 1500000 and 'g29' in ids and ids[0] == 'pzmil' and 'g28' not in ids and 'g0' in ids, 'pelo tamanho: saem as mais antigas já enviadas; a não enviada fica', f'{tam_antes} {ids[-4:]}')
        FALHAR[0] = False
        tocar_enviar_agora(page)
        ok(esperar(lambda: page.is_hidden('#pendentes'), 25), 'enviou as pendentes do histórico grande')

        # ---------------- ganho de peso entre pesagens (testes/telas_melhorias.py) ----------------
        ganho_de_peso(page, ok, texto, SAIDA)

        # tela estreita (celular pequeno)
        page.set_viewport_size({'width': 360, 'height': 740})
        for aba in ['agio', 'leilao', 'pesagem', 'pasto']:
            page.click('#aba-' + aba)
            ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'sem rolagem para o lado em 360px: ' + aba)
        page.evaluate("document.getElementById('d-pz-dados').open = true")
        ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'sem rolagem para o lado em 360px: dados da pesagem')
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=os.path.join(SAIDA, 'pesagem-360.png'), full_page=True)
        page.click('#aba-leilao')
        page.screenshot(path=os.path.join(SAIDA, 'leilao-360.png'), full_page=True)
        page.click('#aba-agio')
        page.screenshot(path=os.path.join(SAIDA, 'agio-360.png'))
        nav.close()
finally:
    servidor.terminate()
    receptor.shutdown()
    montar()  # deixa o site na versão normal
    if falhas_rede:
        print('pedidos que falharam:\n  ' + '\n  '.join(falhas_rede[:40]))
erros_reais = [e for e in erros_console if 'favicon' not in e]
ok(not erros_reais, 'sem erros no console', ' | '.join(erros_reais))
print(f'{total[0] - len(falhas)} de {total[0]} conferências das telas passaram')
if falhas:
    print('FALHAS:\n - ' + '\n - '.join(falhas))
    sys.exit(1)
print('OK: telas, PDF, sem internet e atualização funcionando')
