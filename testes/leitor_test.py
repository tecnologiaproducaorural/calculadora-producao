"""Teste do leitor do brinco e da anca num navegador do tamanho de um celular (Playwright + Chrome, câmera de mentira).
Uso: node ferramentas/montar.js site && python3 testes/leitor_test.py site testes/saida
Confere: leitor baixado e guardado no celular (conferido pelo SHA-256), câmera lendo um brinco SISBOV (vídeo de mentira)
até confirmar, número completo no Brinco / ID; foto de brinco de amostra no papel; foto da anca (duas linhas de três); bastão como teclado (leitura rápida
com o cursor no peso) e teclado do app; leitura sem internet; animal com brinco e anca na lista e no PDF; sem erros no
console. As imagens são geradas na hora (testes/imagens_leitor.py): nada de foto de cliente."""
import os
import re
import shutil
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

SITE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'site')
SAIDA = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else 'testes/saida')
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORTA = 8775
URL = f'http://localhost:{PORTA}/index.html'
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
SISBOV, ANCA, EID = '076000123456789', '156201', '076000099887766'
IMG = os.path.join(SAIDA, 'leitor-imagens')
os.makedirs(SAIDA, exist_ok=True)
subprocess.run([sys.executable, os.path.join(RAIZ, 'testes', 'imagens_leitor.py'), IMG, SISBOV, ANCA], check=True, stdout=subprocess.DEVNULL)

falhas, total = [], [0]


def ok(cond, nome, extra=''):
    total[0] += 1
    if not cond:
        falhas.append(f'{nome} {extra}'.strip())
        print('FALHOU:', nome, str(extra)[:300])


def esperar(cond, segundos=20):
    fim = time.time() + segundos
    while time.time() < fim:
        try:
            if cond():
                return True
        except Exception:
            pass
        time.sleep(0.25)
    return False


def texto(page, sel):
    return page.inner_text(sel).replace('\xa0', ' ')


# cópia do site com o envio ao Drive desligado (finalizar a pesagem aqui não manda nada para lugar nenhum)
COPIA = os.path.join(SAIDA, 'leitor-site')
shutil.rmtree(COPIA, ignore_errors=True)
shutil.copytree(SITE, COPIA)
cfg = os.path.join(COPIA, 'config.js')
t_cfg = open(cfg, encoding='utf-8').read()
t_novo = re.sub(r"envioUrl: '[^']*'", "envioUrl: ''", t_cfg)
if t_novo == t_cfg and "envioUrl: ''" not in t_cfg:
    sys.exit('ERRO: não achei envioUrl em config.js para desligar o envio no teste')
open(cfg, 'w', encoding='utf-8').write(t_novo)
servidor = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORTA), '--bind', '127.0.0.1', '--directory', COPIA],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
erros = []
try:
    with sync_playwright() as p:
        nav = p.chromium.launch(executable_path=CHROME, args=[
            '--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
            '--use-file-for-fake-video-capture=' + os.path.join(IMG, 'brinco.y4m')])
        ctx = nav.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                              locale='pt-BR', timezone_id='America/Cuiaba', accept_downloads=True, permissions=['camera'])
        ctx.route('https://script.google.com/**', lambda rota: rota.abort())  # nunca grava no Drive de verdade
        page = ctx.new_page()
        page.on('console', lambda m: erros.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: erros.append('pageerror: ' + str(e)))
        page.on('requestfailed', lambda rq: print('pedido que falhou:', time.strftime('%H:%M:%S'), rq.method, rq.url[:100], rq.failure))
        page.on('console', lambda m: print('console:', time.strftime('%H:%M:%S'), m.type, m.text[:160]) if m.type == 'error' else None)
        page.goto(URL)
        page.wait_for_load_state('networkidle')
        ok(page.is_visible('[data-ler="brinco"]') and page.is_visible('[data-ler="anca"]'), 'botões de câmera no Brinco / ID e na Anca')
        ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'campos novos sem rolagem para o lado')

        # ---------- leitor baixado uma vez e guardado à parte (fora do cache de cada versão) ----------
        ok(page.evaluate('App.Leitor.baixarTudo()'), 'leitor baixado e conferido (SHA-256)')
        caches = page.evaluate("caches.keys()")
        leitor = [k for k in caches if k.startswith('pesagem-leitor-')]
        ok(len(leitor) == 1, 'cache próprio do leitor', str(caches))
        guardados = page.evaluate(f"caches.open('{leitor[0]}').then(c => c.keys()).then(ks => ks.map(r => r.url.split('/').pop()))") if leitor else []
        ok(len(guardados) == 4 and 'eng.traineddata.bin' in guardados and 'worker.min.js' in guardados, 'quatro arquivos do leitor guardados', str(guardados))
        ok(not page.evaluate("fetch('sw.js').then(r => r.text()).then(t => t.includes('ocr/'))"), 'o leitor não entra na lista do modo sem internet (não baixa de novo a cada versão)')

        print('etapa:', time.strftime('%H:%M:%S'), 'câmera no brinco SISBOV ---')
        # ---------- câmera no brinco SISBOV ----------
        page.fill('#pz-fazenda', 'Fazenda Teste')
        page.fill('#pz-tecnico', 'Teste')
        page.click('[data-ler="brinco"]')
        page.wait_for_selector('.leitor video')
        ok('Enquadre o brinco inteiro' in texto(page, '.leitor .l-dica'), 'dica do brinco')
        ok(esperar(lambda: 'Leitura confirmada' in texto(page, '.leitor .l-est'), 60), 'leitura do SISBOV confirmada (várias leituras batendo)', texto(page, '.leitor .l-est'))
        ok(page.input_value('.leitor .l-num') == SISBOV, 'número SISBOV completo (15 dígitos)', page.input_value('.leitor .l-num'))
        ok('manejo 456789' in texto(page, '.leitor .l-est'), 'mostra o manejo conferido', texto(page, '.leitor .l-est'))
        page.screenshot(path=os.path.join(SAIDA, 'leitor-brinco.png'))
        page.click('.leitor .l-usar')
        ok(page.locator('.leitor').count() == 0, 'Usar fecha a câmera')
        ok(page.input_value('#pz-brinco') == SISBOV and 'lido pela câmera' in texto(page, '#pz-msg'), 'SISBOV no Brinco / ID', texto(page, '#pz-msg'))
        ok(page.evaluate('document.activeElement.id') == 'pz-peso', 'cursor volta para o peso')
        ok(page.evaluate("JSON.parse(localStorage.getItem('calcProducao.pesagem.v1')).rascunho.brinco") == SISBOV, 'brinco lido fica salvo no rascunho')

        # corrigir antes de usar
        page.click('[data-ler="brinco"]')
        ok(esperar(lambda: page.input_value('.leitor .l-num') == SISBOV, 40), 'segunda leitura (motor já ligado)')
        page.fill('.leitor .l-num', '076000123456780')
        ok('corrigido à mão' in texto(page, '.leitor .l-est'), 'número corrigido à mão não é trocado pela leitura')
        time.sleep(1.5)
        ok(page.input_value('.leitor .l-num') == '076000123456780', 'a correção fica')
        page.click('.leitor .l-x')
        ok(page.locator('.leitor').count() == 0 and page.input_value('#pz-brinco') == SISBOV, 'Fechar não muda o brinco')

        print('etapa:', time.strftime('%H:%M:%S'), 'foto da anca')
        # ---------- foto de um brinco de amostra no papel (número que não é SISBOV, acima do código de barras) ----------
        page.click('[data-ler="brinco"]')
        page.wait_for_selector('.leitor .l-foto', state='attached')
        page.set_input_files('.leitor .l-foto', os.path.join(IMG, 'amostra-papel.jpg'))
        ok(esperar(lambda: page.input_value('.leitor .l-num') == '123456789012049', 40), 'amostra no papel: lê o número comprido (não é SISBOV oficial)',
           page.input_value('.leitor .l-num') + ' | ' + texto(page, '.leitor .l-est'))
        page.screenshot(path=os.path.join(SAIDA, 'leitor-amostra.png'))
        page.click('.leitor .l-x')
        ok(page.input_value('#pz-brinco') == SISBOV, 'fechar a amostra não mexe no brinco')

        # ---------- foto da anca (duas linhas de três) ----------
        page.click('[data-ler="anca"]')
        page.wait_for_selector('.leitor .l-foto', state='attached')
        ok('números marcados na anca' in texto(page, '.leitor .l-dica'), 'dica da anca')
        page.set_input_files('.leitor .l-foto', os.path.join(IMG, 'anca.jpg'))
        ok(esperar(lambda: page.input_value('.leitor .l-num') == ANCA, 40), 'anca lida da foto (duas linhas de três viram um número)', page.input_value('.leitor .l-num'))
        ok(esperar(lambda: 'Lido da foto' in texto(page, '.leitor .l-est'), 10) and page.is_visible('.leitor .l-img'), 'foto aparece no lugar da câmera para conferir', texto(page, '.leitor .l-est'))
        page.screenshot(path=os.path.join(SAIDA, 'leitor-anca.png'))
        page.click('.leitor .l-usar')
        ok(page.input_value('#pz-anca') == ANCA and 'Anca 156201 lido pela câmera' in texto(page, '#pz-msg'), 'número na Anca', texto(page, '#pz-msg'))
        page.fill('#pz-peso', '412')
        page.click('#pz-add')
        ok(f'brinco {SISBOV} · anca {ANCA}' in texto(page, '#pz-lista'), 'animal com brinco e anca na lista', texto(page, '#pz-lista')[:200])
        ok(page.input_value('#pz-brinco') == '' and page.input_value('#pz-anca') == '', 'brinco e anca limpos para o próximo')

        print('etapa:', time.strftime('%H:%M:%S'), 'bastão')
        # ---------- bastão (Bluetooth como teclado): leitura rápida com o cursor no peso ----------
        page.focus('#pz-peso')
        page.keyboard.type(EID, delay=6)
        page.keyboard.press('Enter')
        ok(page.input_value('#pz-brinco') == EID and page.input_value('#pz-peso') == '', 'bastão: número no Brinco / ID, peso continua vazio',
           page.input_value('#pz-brinco') + ' | ' + page.input_value('#pz-peso'))
        ok('lido pelo bastão' in texto(page, '#pz-msg') and 'Nº 2' not in texto(page, '#pz-msg'), 'bastão: não adicionou animal com o número no peso', texto(page, '#pz-msg'))
        ok(page.is_visible('#pz-teclado') and page.get_attribute('#pz-peso', 'inputmode') == 'none', 'teclado do app aparece (o do celular some com o bastão)')
        for k in ['4', '2', '1', ',', '5']:
            page.tap(f'#pz-teclado [data-tec="{k}"]')
        page.tap('#pz-teclado [data-tec="apagar"]')
        page.tap('#pz-teclado [data-tec="0"]')
        ok(page.input_value('#pz-peso') == '421,0' and page.evaluate('document.activeElement.id') == 'pz-peso', 'teclado do app digita o peso e o cursor fica no peso',
           page.input_value('#pz-peso'))
        page.screenshot(path=os.path.join(SAIDA, 'leitor-bastao.png'))
        page.click('#pz-add')
        ok('Nº 2 adicionado' in texto(page, '#pz-msg') and f'brinco {EID}' in texto(page, '#pz-lista'), 'animal do bastão adicionado', texto(page, '#pz-msg'))
        page.focus('#pz-peso')
        page.keyboard.type('395', delay=140)
        page.keyboard.press('Enter')
        ok('Nº 3 adicionado' in texto(page, '#pz-msg') and page.input_value('#pz-brinco') == '', 'peso digitado por gente: Enter adiciona normal', texto(page, '#pz-msg'))
        page.tap('#pz-tec-fechar')
        ok(page.is_hidden('#pz-teclado') and page.get_attribute('#pz-peso', 'inputmode') == 'decimal', 'fechar o teclado do app volta o do celular')

        print('etapa:', time.strftime('%H:%M:%S'), 'sem internet')
        # ---------- sem internet: o leitor continua funcionando ----------
        ok(page.evaluate('navigator.serviceWorker.ready.then(() => true)'), 'modo sem internet instalado')
        page.reload()
        page.wait_for_load_state('networkidle')
        ctx.set_offline(True)
        page.reload()
        page.wait_for_load_state('domcontentloaded')
        page.wait_for_timeout(600)
        page.click('[data-ler="brinco"]')
        ok(esperar(lambda: page.input_value('.leitor .l-num') == SISBOV, 60), 'sem internet: lê o brinco com o leitor guardado', texto(page, '.leitor .l-est'))
        page.click('.leitor .l-x')
        ctx.set_offline(False)

        print('etapa:', time.strftime('%H:%M:%S'), 'PDF com a coluna Anca')
        # ---------- PDF com a coluna Anca ----------
        page.click('#pz-finalizar')
        page.wait_for_selector('#pz-pdf:not([hidden])', timeout=30000)
        with page.expect_download() as d:
            page.click('#pz-baixar')
        pdf = os.path.join(SAIDA, 'pesagem-leitor.pdf')
        d.value.save_as(pdf)
        tp = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True).stdout
        ok('Anca' in tp and SISBOV in tp and ANCA in tp and EID in tp, 'PDF com a coluna Anca e o SISBOV completo', tp[-600:])
        nav.close()
finally:
    servidor.terminate()
reais = [e for e in erros if 'favicon' not in e]
ok(not reais, 'sem erros no console', ' | '.join(reais)[:600])
print(f'{total[0] - len(falhas)} de {total[0]} conferências do leitor passaram')
if falhas:
    print('FALHAS:\n - ' + '\n - '.join(falhas))
    sys.exit(1)
print('OK: leitor do brinco (câmera e bastão) e da anca funcionando')
