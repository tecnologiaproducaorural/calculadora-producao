"""Teste das telas num navegador do tamanho de um celular (Playwright + Chrome).
Uso: node ferramentas/montar.js site && python3 testes/telas_test.py site testes/saida
Confere: contas na tela (compra, venda, projeção, lucro, leilão), pesagem com os pesos da planilha da Palmeiras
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

        # ---------------- COMPRA (quadro "Por cabeça e no lote"; o ágio pelo kg vivo é conferido mais embaixo) ----------------
        ok(page.is_visible('#c-kg') and not page.is_visible('#c-qtd'), 'compra: à vista só o preço do kg vivo; o resto fica no quadro opcional')
        page.click('#d-c-calc > summary')
        ok('Preencha a arroba do dia' in texto(page, '#res-compra'), 'compra vazia pede a arroba')
        page.fill('#arrobaDia', '320')
        page.fill('#c-qtd', '10')
        page.fill('#c-peso', '360')
        page.click('[data-un="c-precoUn"] button[data-v="cab"]')
        page.fill('#c-preco', '3.900')
        r = texto(page, '#res-compra')
        ok('Perdendo R$ 60,00 por cabeça' in r, 'compra: perdendo R$ 60', r)
        ok('Ágio de 1,56% sobre a arroba do dia · R$ 600,00 no lote' in r, 'compra: ágio e lote', r)
        ok('12,00 @ · 360 kg vivo' in r, 'compra: arrobas', r)
        ok('R$ 325,00' in r, 'compra: preço por @', r)
        ok('Atualizada hoje' in texto(page, '#arroba-quando'), 'data da arroba')
        page.click('#d-c-extras > summary')
        page.fill('#c-frete', '1.000')
        page.fill('#c-com', '2')
        r = texto(page, '#res-compra')
        ok('R$ 4.078,00' in r and 'R$ 339,83' in r, 'compra: custo final com frete e comissão', r)
        page.fill('#c-frete', '')
        page.fill('#c-com', '')
        page.click('#d-proj > summary')
        page.fill('#p-peso', '540')
        page.fill('#p-rend', '54')
        page.fill('#p-tempo', '12')
        page.fill('#p-custo', '120')
        page.fill('#p-desc', '1,5')
        page.fill('#p-mort', '1')
        r = texto(page, '#res-proj')
        ok('Lucro previsto de R$ 726,21 por cabeça' in r, 'projeção: lucro (no quadro embaixo do resultado)', r)
        ok('Lucro previsto' not in texto(page, '#res-compra'), 'projeção fora do resultado da compra')
        ok('R$ 4.626,21 por cabeça' in r, 'projeção: preço máximo', r)
        ok('0,493 kg por dia' in r, 'projeção: ganho de peso', r)
        page.evaluate('window.scrollTo(0,0)')
        page.wait_for_timeout(300)
        ok(page.is_visible('#barra') and 'Perdendo R$ 60,00' in texto(page, '#barra'), 'barra de resultado enquanto digita')
        page.screenshot(path=os.path.join(SAIDA, 'compra.png'), full_page=True)

        # ---------------- VENDA ----------------
        page.click('#aba-venda')
        page.click('#d-v-calc > summary')
        page.fill('#v-qtd', '20')
        page.fill('#v-peso', '540')
        page.fill('#v-rend', '54')
        page.fill('#v-preco', '315')
        r = texto(page, '#res-venda')
        ok('Perdendo R$ 97,20 por cabeça' in r, 'venda: perdendo R$ 97,20', r)
        ok('Deságio de 1,56%' in r, 'venda: deságio', r)
        page.click('#d-v-extras > summary')
        page.fill('#v-desc', '1,5')
        page.click('#d-v-custo > summary')
        page.fill('#v-pago', '3.900')
        page.fill('#v-gastos', '1.440')
        r = texto(page, '#res-venda')
        ok('R$ 6.031,75' in r, 'venda: líquido', r)
        r2 = texto(page, '#res-lucro')
        ok('Lucro de R$ 691,75 por cabeça' in r2, 'venda: lucro (no quadro embaixo do resultado)', r2)
        ok('R$ 278,87/@' in r2, 'venda: preço mínimo', r2)
        page.screenshot(path=os.path.join(SAIDA, 'venda.png'), full_page=True)

        # ---------------- LEILÃO (contas conferidas à parte, em Python) ----------------
        abas = [x.strip() for x in page.locator('nav.abas button').all_inner_texts()]
        ok(abas == ['Compra', 'Venda', 'Leilão', 'Pesagem'], 'ordem das abas', str(abas))
        page.click('#aba-leilao')
        ok(page.is_visible('#d-l-ref') and not page.is_visible('#d-l-ref[open]'), 'referências do leilão: quadro fechado')
        page.click('#d-l-ref > summary')
        page.fill('#lr-bezerro', '400')
        ok('1 de 8 preenchidas' in texto(page, '#l-ref-resumo'), 'resumo das referências', texto(page, '#l-ref-resumo'))
        page.click('#d-l-cond > summary')
        page.fill('#l-nome', 'Leilão Teste Cuiabá')
        page.fill('#l-com', '5')
        page.click('[data-un="l-pag"] button[data-v="parc"]')
        page.fill('#l-juros', '1')
        ok('comprando · comissão 5% · 30 parcelas' in texto(page, '#l-cond-resumo'), 'resumo das condições', texto(page, '#l-cond-resumo'))
        botoes = [x.strip() for x in page.locator('#l-passos button').all_inner_texts()]
        ok(botoes == ['−10', '+10', '+20', '+50', '+100'], 'botões do lance por cabeça: 10, 20, 50 e 100', str(botoes))
        page.fill('#l-lote', '12')
        page.fill('#l-qtd', '20')
        page.fill('#l-peso', '200')
        page.click('[data-un="l-lanceUn"] button[data-v="parc"]')
        r = texto(page, '#res-leilao')
        ok('Pode ir até R$ 97,65 por parcela' in r, 'leilão: limite por parcela', r)
        ok('R$ 2.929,58 por cabeça · R$ 14,65 por kg · R$ 439,44 por @' in r, 'leilão: limite por cabeça, kg e @', r)
        ok('Aguardando o lance' in r, 'leilão: espera o lance', r)
        page.fill('#l-lance', '95')
        r = texto(page, '#res-leilao')
        ok('Compensa' in r and 'R$ 72,43 por cabeça abaixo da referência bezerro (2,72%) · R$ 1.448,69 no lote' in r, 'leilão: compensa', r)
        d_ = texto(page, '#res-leilao-det')
        for trecho in ['R$ 95,00 por parcela (30x)', 'R$ 2.850,00', 'R$ 2.451,73 por cabeça', '+R$ 142,50', 'Custo final por cabeça\nR$ 2.594,23',
                       'Por kg\nR$ 12,97', 'Por @\nR$ 389,13', 'Referência por cabeça\nR$ 2.666,67', 'Ágio sobre a arroba do dia\n+21,60%',
                       'R$ 51.884,65']:
            ok(trecho in d_, 'leilão: conta tem ' + trecho, d_)
        ok(texto(page, '#l-faixa') == 'Peso de bezerro: até 9 @ (270 kg).', 'faixa de peso do bezerro', texto(page, '#l-faixa'))
        page.click('#l-passos [data-passo="5"]')
        ok(page.input_value('#l-lance') == '100', 'botão + 5 no lance', page.input_value('#l-lance'))
        r = texto(page, '#res-leilao')
        ok('Passou do limite' in r and 'R$ 64,10 por cabeça acima da referência bezerro (2,40%) · R$ 1.282,08 no lote' in r, 'leilão: passou do limite', r)
        page.click('#l-passos [data-passo="-1"]')
        ok(page.input_value('#l-lance') == '99' and 'R$ 36,80 por cabeça acima' in texto(page, '#res-leilao'), 'botão − 1 no lance')
        page.fill('#l-lance', '95')
        page.screenshot(path=os.path.join(SAIDA, 'leilao.png'), full_page=True)
        page.click('#l-arrematei')
        ok(page.input_value('#l-lote') == '13' and page.input_value('#l-lance') == '' and page.input_value('#l-peso') == '', 'próximo lote: nº seguinte e campos limpos')
        ok('Lotes arrematados' in texto(page, '#l-lista-card') and 'Lote 12 · Bezerro' in texto(page, '#l-lista'), 'lote entrou na lista')
        # novilha sem referência própria: compara com a arroba do dia (R$ 320)
        page.click('[data-un="l-cat"] button[data-v="novilha"]')
        page.fill('#l-qtd', '10')
        page.fill('#l-peso', '300')
        page.click('[data-un="l-lanceUn"] button[data-v="arr"]')
        page.fill('#l-lance', '300')
        r = texto(page, '#res-leilao')
        ok('Pode ir até R$ 351,55 por @' in r and 'pela arroba do dia' in r, 'leilão: sem referência usa a arroba do dia', r)
        ok('R$ 469,23 por cabeça abaixo da arroba do dia (14,66%)' in r, 'leilão: novilha compensa', r)
        page.click('#l-arrematei')
        r = texto(page, '#l-resumo')
        for trecho in ['Lotes\n2', 'Cabeças\n30', 'Total (custo final)\nR$ 79.192,35', 'Total dos lances\nR$ 87.000,00',
                       'Média por cabeça\nR$ 2.639,75', 'Média por @\nR$ 339,40', '−R$ 6.140,98 (−7,20%)']:
            ok(trecho in r, 'leilão: total tem ' + trecho, r)
        # lista de compras não aceita venda
        page.click('[data-un="l-papel"] button[data-v="venda"]')
        ok(texto(page, '#l-arrematei') == 'Vendi', 'botão vira Vendi')
        page.fill('#l-qtd', '5')
        page.fill('#l-peso', '300')
        page.fill('#l-lance', '300')
        page.click('#l-arrematei')
        ok('A lista é de compras' in texto(page, '#toast'), 'não mistura compra e venda na lista', texto(page, '#toast'))
        page.click('[data-un="l-papel"] button[data-v="compra"]')
        page.click('#l-proximo')
        # PDF do leilão
        page.click('#l-pdf')
        page.wait_for_selector('#l-pdf-box:not([hidden])', timeout=20000)
        ok('Leilao_Teste_Cuiaba_' in texto(page, '#l-pdf-txt'), 'nome do PDF do leilão', texto(page, '#l-pdf-txt'))
        with page.expect_download() as d:
            page.click('#l-baixar')
        pdfl = os.path.join(SAIDA, 'leilao.pdf')
        d.value.save_as(pdfl)
        tl = subprocess.run(['pdftotext', '-layout', pdfl, '-'], capture_output=True, text=True).stdout
        for trecho in ['LEILÃO - LOTES ARREMATADOS', 'Leilão Teste Cuiabá', 'Bezerro', 'Novilha', 'R$ 95,00 por parcela (30x)', 'R$ 300,00 por @',
                       'R$ 51.884,65', 'R$ 27.307,71', 'R$ 79.192,35', 'R$ 87.000,00', 'Comissão do leiloeiro: 5%', 'parcelado em 30 parcelas',
                       'R$ 3.200,00 *', '* Lote sem referência da categoria: comparado com a arroba do dia.',
                       'Página 1 de 1', 'Produção Consultoria Rural']:
            ok(trecho in tl, 'PDF do leilão tem: ' + trecho, tl[:400])
        page.reload()
        page.wait_for_load_state('networkidle')
        ok(page.is_visible('#painel-leilao') and 'Lotes\n2' in texto(page, '#l-resumo'), 'leilão continua salvo depois de fechar')
        ok(page.input_value('#lr-bezerro') == '400' and page.input_value('#l-com') == '5', 'referências e condições continuam salvas')
        page.click('#l-novo')
        page.click('#l-novo')
        ok(page.is_hidden('#l-lista-card'), 'novo leilão limpa a lista')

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
        # ---------------- VALOR DO ANIMAL no lugar da arroba do dia (Compra e Venda comparam por cabeça) ----------------
        page.click('#aba-compra')
        ok(page.is_hidden('#d-l-ref'), 'referências só no leilão')
        page.fill('#arrobaDia', '3.840')
        ok(texto(page, '#arroba-rot') == 'Valor do animal' and texto(page, '#arroba-suf') == 'por cabeça', 'campo do alto vira valor do animal', texto(page, '#arroba-rot'))
        r = texto(page, '#res-compra')
        ok('Perdendo R$ 60,00 por cabeça' in r and 'Ágio de 1,56% sobre o valor do animal · R$ 600,00 no lote' in r and 'Valor do animal\nR$ 3.840,00/cab' in r,
           'compra comparada com o valor do animal', r)
        ok('a arroba na venda' in texto(page, '#res-proj'), 'projeção pede a arroba na venda quando o alto é o valor do animal', texto(page, '#res-proj'))
        page.click('#aba-venda')
        page.fill('#arrobaDia', '6.220,80')
        r = texto(page, '#res-venda')
        ok('Perdendo R$ 97,20 por cabeça' in r and 'Deságio de 1,56%: abaixo do valor do animal' in r, 'venda comparada com o valor do animal', r)
        # preço reconhecido pelo valor: 6.123,60 é por cabeça; 315 volta para por @ ao sair do campo
        page.fill('#v-preco', '6.123,60')
        ok(page.get_attribute('[data-un="v-precoUn"] button[data-v="cab"]', 'aria-pressed') == 'true' and 'Perdendo R$ 97,20 por cabeça' in texto(page, '#res-venda'),
           'preço 6.123,60 vira por cabeça sozinho')
        page.fill('#v-preco', '315')
        page.locator('#v-preco').blur()
        ok(page.get_attribute('[data-un="v-precoUn"] button[data-v="arr"]', 'aria-pressed') == 'true', 'preço 315 volta para por @ ao sair do campo')
        page.fill('#arrobaDia', '320')
        ok(texto(page, '#arroba-rot') == 'Arroba do dia' and 'Perdendo R$ 97,20 por cabeça' in texto(page, '#res-venda'), 'volta para a arroba do dia')

        # ---------------- ágio pelo kg vivo: só o preço do kg vivo e a arroba do dia (Geraldo e Gustavo, 09/12/2026) ----------------
        page.click('#aba-compra')
        ok(texto(page, '#agio-compra') == '', 'compra: sem o kg vivo, nada de ágio')
        page.fill('#c-kg', '14')
        a = texto(page, '#agio-compra')
        ok('Ágio de 31,25%' in a and 'R$ 420,00 ÷ R$ 320,00 = 1,3125' in a and '@ de compra\nR$ 420,00\nR$ 14,00 por kg × 30' in a and 'Arroba do dia\nR$ 320,00' in a,
           'compra: ágio só com o kg vivo e a arroba do dia', a)
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=os.path.join(SAIDA, 'agio-kg-vivo.png'))
        page.click('#aba-venda')
        page.fill('#v-kg', '12')
        a = texto(page, '#agio-venda')
        ok('Ágio de 12,50%' in a and 'R$ 360,00 ÷ R$ 320,00 = 1,125' in a and '@ de venda\nR$ 360,00\nR$ 12,00 por kg × 30' in a,
           'venda: ágio só com o kg vivo (sempre × 30; o rendimento do quadro opcional não entra)', a)
        page.fill('#v-kg', '300')
        ok('fora do comum' in texto(page, '#agio-venda'), 'kg vivo de R$ 300: avisa que parece outra unidade', texto(page, '#agio-venda'))
        page.fill('#v-kg', '12')
        page.fill('#arrobaDia', '3.840')
        ok('digite lá a arroba do dia' in texto(page, '#agio-venda'), 'valor do animal no alto: o ágio pede a arroba do dia', texto(page, '#agio-venda'))
        page.fill('#arrobaDia', '320')

        # ---------------- quadro "Por cabeça e no lote": preço por kg sem o peso também dá o ágio ----------------
        page.click('#aba-compra')
        page.fill('#c-peso', '')
        page.fill('#c-preco', '')
        page.type('#c-preco', '14')  # tecla por tecla, como no celular: vira por kg já na primeira (antes estava por cabeça)
        ok(page.get_attribute('[data-un="c-precoUn"] button[data-v="kg"]', 'aria-pressed') == 'true', 'preço 14 vira por kg enquanto digita')
        r = texto(page, '#res-compra')
        ok('Ágio de 31,25%' in r and 'R$ 420,00 por @ ÷ R$ 320,00' in r and 'R$ 14,00 por kg × 30' in r and 'Preencha o peso para ver por cabeça e no lote' in r,
           'compra: ágio pelo preço do kg, sem o peso', r)
        page.evaluate("document.getElementById('res-compra').scrollIntoView({block: 'center'})")
        page.screenshot(path=os.path.join(SAIDA, 'agio-kg.png'))
        page.fill('#c-peso', '200')
        r = texto(page, '#res-compra')
        ok('Perdendo R$ 666,67 por cabeça' in r and 'Ágio de 31,25% sobre a arroba do dia' in r and 'R$ 420,00/@ · R$ 14,00 por kg × 30' in r, 'compra com o peso: mesma conta do kg', r)
        page.fill('#c-peso', '360')
        page.click('[data-un="c-precoUn"] button[data-v="cab"]')
        page.fill('#c-preco', '3.900')
        ok('Perdendo R$ 60,00 por cabeça' in texto(page, '#res-compra'), 'compra volta ao normal')
        page.click('#aba-venda')
        page.fill('#v-peso', '')
        page.fill('#v-rend', '50')
        page.fill('#v-preco', '')
        page.type('#v-preco', '12')
        r = texto(page, '#res-venda')
        ok('Ágio de 12,50%' in r and 'R$ 360,00 por @ ÷ R$ 320,00' in r and 'R$ 12,00 por kg × 30' in r, 'venda: ágio pelo preço do kg, sem o peso', r)
        page.fill('#v-rend', '52')
        r = texto(page, '#res-venda')
        ok('Ágio de 8,17%' in r and 'R$ 12,00 por kg × 28,85 (rendimento de 52%)' in r, 'venda: com outro rendimento, a conta diz qual', r)
        page.fill('#v-rend', '54')
        page.fill('#v-peso', '540')
        page.fill('#v-preco', '315')
        page.locator('#v-preco').blur()
        ok('Perdendo R$ 97,20 por cabeça' in texto(page, '#res-venda'), 'venda volta ao normal')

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
        page.click('#aba-compra')
        ok('Perdendo R$ 60,00 por cabeça' in texto(page, '#res-compra'), 'compra continua salva')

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
        ok('Cabeças pesadas\n5' in texto(page, '#pz-resumo') or page.is_visible('#painel-compra'), 'dados continuam depois da atualização')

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
        ok(texto(page, '#pz-lote-rot') == 'Baia' and page.evaluate("document.getElementById('d-pz-dados').open") and 'Total\n0 cab.' in texto(page, '#pz-cont'),
           'nova pesagem continua por baia, com os dados abertos', texto(page, '#pz-cont'))
        page.evaluate("document.getElementById('d-pz-dados').open = true")
        page.click('#pz-sep [data-sep="lote"]')
        ok(texto(page, '#pz-lote-rot') == 'Lote', 'volta para lote')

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

        # tela estreita (celular pequeno)
        page.set_viewport_size({'width': 360, 'height': 740})
        for aba in ['compra', 'venda', 'leilao', 'pesagem']:
            page.click('#aba-' + aba)
            ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'sem rolagem para o lado em 360px: ' + aba)
        page.evaluate("document.getElementById('d-pz-dados').open = true")
        ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'sem rolagem para o lado em 360px: dados da pesagem')
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=os.path.join(SAIDA, 'pesagem-360.png'), full_page=True)
        page.click('#aba-leilao')
        page.screenshot(path=os.path.join(SAIDA, 'leilao-360.png'), full_page=True)
        page.click('#aba-compra')
        page.screenshot(path=os.path.join(SAIDA, 'compra-360.png'))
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
