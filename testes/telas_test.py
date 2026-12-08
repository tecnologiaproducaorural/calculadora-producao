"""Teste das telas num navegador do tamanho de um celular (Playwright + Chrome).
Uso: node ferramentas/montar.js site && python3 testes/telas_test.py site testes/saida
Confere: contas na tela (compra, venda, projeção, lucro), pesagem com os pesos da planilha da Palmeiras,
PDF, dados salvos depois de fechar, funcionamento sem internet e atualização automática. Sai com erro se algo falhar."""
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
erros_console = []
try:
    with sync_playwright() as p:
        nav = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--host-resolver-rules=MAP localhost 127.0.0.1'])
        ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                              locale='pt-BR', timezone_id='America/Cuiaba', accept_downloads=True)
        ctx.route('https://script.google.com/**', lambda rota: rota.abort())  # segurança: teste nunca grava no Drive de verdade
        page = ctx.new_page()
        page.on('console', lambda m: erros_console.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: erros_console.append('pageerror: ' + str(e)))
        page.goto(URL)
        page.wait_for_load_state('networkidle')
        ok('Calculadora Pecuária' in page.inner_text('h1'), 'título')
        ok('versão 1.0.0-' in texto(page, '#rodape'), 'versão no rodapé', texto(page, '#rodape'))
        ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'sem rolagem para o lado')

        # ---------------- COMPRA ----------------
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
        r = texto(page, '#res-compra')
        ok('Lucro previsto de R$ 726,21 por cabeça' in r, 'projeção: lucro', r)
        ok('R$ 4.626,21 por cabeça' in r, 'projeção: preço máximo', r)
        ok('0,493 kg por dia' in r, 'projeção: ganho de peso', r)
        page.evaluate('window.scrollTo(0,0)')
        page.wait_for_timeout(300)
        ok(page.is_visible('#barra') and 'Perdendo R$ 60,00' in texto(page, '#barra'), 'barra de resultado enquanto digita')
        page.screenshot(path=os.path.join(SAIDA, 'compra.png'), full_page=True)

        # ---------------- VENDA ----------------
        page.click('#aba-venda')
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
        ok('Lucro de R$ 691,75 por cabeça' in r, 'venda: lucro', r)
        ok('R$ 278,87/@' in r, 'venda: preço mínimo', r)
        page.screenshot(path=os.path.join(SAIDA, 'venda.png'), full_page=True)

        # ---------------- PESAGEM (pesos da planilha Pesagem_Embarque_Palmeiras) ----------------
        page.click('#aba-pesagem')
        page.fill('#pz-fazenda', 'Palmeiras Agropastoril')
        page.fill('#pz-tecnico', 'Rogers')
        page.fill('#pz-destino', 'Frigorífico')
        page.fill('#pz-balanca', 'Balança do curral')
        page.fill('#pz-lote', '1')
        for w in ['450', '800', '710']:
            page.fill('#pz-peso', w)
            page.press('#pz-peso', 'Enter')
        ok('3 cab.' in texto(page, '#pz-cont') and 'Lote 1' in texto(page, '#pz-cont'), 'contador do lote 1', texto(page, '#pz-cont'))
        page.fill('#pz-lote', '2')
        page.fill('#pz-brinco', '1234')
        page.fill('#pz-peso', '543')
        page.press('#pz-peso', 'Enter')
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
        ok('Equivale por kg vivo\nR$ 10,67' in r, 'pesagem: preço por kg vivo', r)
        ok(re.search(r'Lote 1 · 3 cab\.\s*total 1\.960,0 kg · R\$ 20\.906,67\s*653,3 kg\s*média · 21,78 @', r) is not None, 'pesagem: linha do lote 1', r)
        ok(re.search(r'Lote 2 · 2 cab\.\s*total 1\.194,0 kg · R\$ 12\.736,00\s*597,0 kg\s*média · 19,90 @', r) is not None, 'pesagem: linha do lote 2', r)
        # corrigir um animal na lista
        page.click('button.animal[data-n="2"]')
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
                       'Total: 5 cab.', 'Técnico responsável: Rogers', 'Página 1 de 1', 'Produção Consultoria Rural']:
            ok(trecho in t, 'PDF tem: ' + trecho)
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
            ok((RECEBIDOS[0]['tipo'] or '').startswith('text/plain'), 'envio simples, sem consulta prévia', str(RECEBIDOS[0]['tipo']))
        ok(not CONSULTAS_PREVIAS, 'o navegador não fez consulta prévia (o Google não aceita)')
        ok(esperar(lambda: 'enviada para a Produção' in texto(page, '#pz-hist'), 5), 'histórico mostra enviada', texto(page, '#pz-hist'))
        # receptor recusando: fica marcado e tenta de novo
        FALHAR[0] = True
        page.click('#pz-finalizar')
        ok(esperar(lambda: 'ainda não enviada: teste de falha' in texto(page, '#pz-hist'), 10), 'mostra quando o receptor recusa', texto(page, '#pz-hist'))
        FALHAR[0] = False
        page.evaluate('App.Envio.enviarPendentes()')
        ok(esperar(lambda: 'enviada para a Produção' in texto(page, '#pz-hist'), 10), 'tenta de novo e envia')

        # ---------------- dados continuam depois de fechar ----------------
        page.reload()
        page.wait_for_load_state('networkidle')
        ok(page.input_value('#arrobaDia') == '320', 'arroba continua salva')
        ok(page.is_visible('#painel-pesagem'), 'abre na última aba usada')
        ok('Cabeças pesadas\n5' in texto(page, '#pz-resumo'), 'pesagem continua salva')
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
        page.screenshot(path=os.path.join(SAIDA, 'sem-internet.png'))
        ctx.set_offline(False)
        ok(esperar(lambda: len(RECEBIDOS) > antes_envio, 15), 'internet voltou: enviou sozinha')
        ok(esperar(lambda: 'enviada para a Produção' in texto(page, '#pz-hist'), 10), 'histórico mostra enviada depois que a internet voltou')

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

        # tela estreita (celular pequeno)
        page.set_viewport_size({'width': 360, 'height': 740})
        for aba in ['compra', 'venda', 'pesagem']:
            page.click('#aba-' + aba)
            ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'sem rolagem para o lado em 360px: ' + aba)
        page.click('#aba-compra')
        page.screenshot(path=os.path.join(SAIDA, 'compra-360.png'))
        nav.close()
finally:
    servidor.terminate()
    receptor.shutdown()
    montar()  # deixa o site na versão normal

erros_reais = [e for e in erros_console if 'favicon' not in e]
ok(not erros_reais, 'sem erros no console', ' | '.join(erros_reais))
print(f'{total[0] - len(falhas)} de {total[0]} conferências das telas passaram')
if falhas:
    print('FALHAS:\n - ' + '\n - '.join(falhas))
    sys.exit(1)
print('OK: telas, PDF, sem internet e atualização funcionando')
