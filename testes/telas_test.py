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
        ok('Pesagem de Gado' in page.inner_text('h1') and page.title() == 'Pesagem Produção', 'nome do app: Pesagem Produção (antes Calculadora)')
        ok('versão 2.0.0-' in texto(page, '#rodape'), 'versão no rodapé', texto(page, '#rodape'))
        ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'sem rolagem para o lado')

        # ---------------- só a pesagem (pedido do Gustavo, 15/12/2026): Ágio, Leilão e Pasto saíram ----------------
        ok(page.locator('nav.abas').count() == 0 and page.is_visible('#painel-pesagem'), 'abre direto na pesagem, sem abas')
        ok(all(page.locator(x).count() == 0 for x in ['#painel-agio', '#painel-leilao', '#painel-pasto']), 'telas de ágio, leilão e pasto saíram')
        ok(page.evaluate("['Calc', 'Leilao', 'Pasto'].every(k => !(k in App))"), 'scripts de ágio, leilão e pasto não carregam')
        ok('Opcional' in texto(page, '#arroba-quando'), 'arroba do dia é opcional (valor do gado)', texto(page, '#arroba-quando'))
        page.fill('#arrobaDia', '3.840')
        ok('fora do comum' in texto(page, '#arroba-quando') and texto(page, '#arroba-rot') == 'Arroba do dia', 'valor por cabeça no alto: avisa que ali vai a arroba',
           texto(page, '#arroba-quando'))
        page.fill('#arrobaDia', '320')
        ok('Atualizada hoje' in texto(page, '#arroba-quando'), 'data da arroba')
        ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'só pesagem: sem rolagem para o lado')

        # ---------------- PESAGEM (pesos da planilha Pesagem_Embarque_Palmeiras) ----------------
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
        ok('Digite o valor da venda' in ra, 'sem o valor da venda: pede o valor', ra)
        page.fill('#ab-arroba', '320')
        ok(page.get_attribute('#ab-vun [data-abvun="arr"]', 'aria-pressed') == 'true' and '113,54 @ × R$ 320,00' in texto(page, '#ab-res'), 'valor da venda por @ (R$ 320)',
           texto(page, '#ab-res'))
        page.fill('#ab-arroba', '21,3333')  # o valor unitário da nota, por kg de carcaça (15/12/2026)
        ra = texto(page, '#ab-res')
        ok(page.get_attribute('#ab-vun [data-abvun="kg"]', 'aria-pressed') == 'true' and texto(page, '#ab-vsuf') == 'por kg' and 'Venda\nR$ 36.334,02\n1.703,2 kg × R$ 21,3333' in ra
           and 'Valor da @\nR$ 320,00\nR$ 21,3333 por kg de carcaça' in ra, 'valor da venda por kg de carcaça: fecha com a nota (R$ 36.334,02)', ra)
        page.fill('#ab-arroba', '36.334,02')  # o total da nota
        ra = texto(page, '#ab-res')
        ok(page.get_attribute('#ab-vun [data-abvun="total"]', 'aria-pressed') == 'true' and texto(page, '#ab-vsuf') == 'da nota' and 'Venda\nR$ 36.334,02\ntotal da nota' in ra,
           'valor da venda pelo total da nota', ra)
        page.fill('#ab-arroba', '320')
        page.fill('#ab-bonif', '500')
        ra = texto(page, '#ab-res')
        ok('R$ 36.334,08' in ra and 'R$ 500,00' in ra and 'R$ 36.834,08' in ra and 'R$ 7.366,82' in ra and 'R$ 11,68 por kg vivo' in ra, 'valor da venda do abate', ra)
        page.fill('#ab-desc', '1.234,56')  # descontos do romaneio (15/12/2026): venda + bonificação − descontos
        ra = texto(page, '#ab-res')
        ok('Descontos\n−R$ 1.234,56' in ra and 'Valor total\nR$ 35.599,52\nvenda + bonificação − descontos' in ra and 'R$ 7.119,90' in ra and 'R$ 11,29 por kg vivo' in ra,
           'descontos tirados do valor do abate', ra)
        ok('falta atualizar o PDF' in texto(page, '#pz-hist') and page.evaluate("document.activeElement.id") == 'ab-desc', 'lembra de atualizar o PDF, sem tirar o cursor')
        page.screenshot(path=os.path.join(SAIDA, 'abate.png'), full_page=True)
        antes_abate = len(RECEBIDOS)
        page.click('#ab-salvar')
        page.wait_for_selector('#pz-pdf:not([hidden])', timeout=20000)
        ok(page.is_hidden('#ab-ed') and 'Abate: rendimento 54,0% · R$ 35.599,52' in texto(page, '#pz-hist') and 'falta atualizar' not in texto(page, '#pz-hist'),
           'abate salvo na pesagem', texto(page, '#pz-hist'))
        ok(esperar(lambda: len(RECEBIDOS) > antes_abate, 15), 'abate enviado para a Produção')
        if len(RECEBIDOS) > antes_abate:
            ca = RECEBIDOS[-1]['corpo']
            ok(ca['id'] == RECEBIDOS[0]['corpo']['id'] and ca['abate']['rendimento'] == 54 and ca['abate']['valorTotal'] == 35599.52 and ca['abate']['bonificacao'] == 500
               and ca['abate']['descontos'] == 1234.56
               and ca['abate']['cab'] == 5 and ca['abate']['carcacaKg'] == 1703.2, 'envio leva o abate, na mesma pesagem', json.dumps(ca.get('abate')))
        with page.expect_download() as d:
            page.click('#pz-baixar')
        pdfa = os.path.join(SAIDA, 'pesagem-abate.pdf')
        d.value.save_as(pdfa)
        ta = subprocess.run(['pdftotext', '-layout', pdfa, '-'], capture_output=True, text=True).stdout
        for trecho in ['RESULTADO DO ABATE', '1.703,2', '113,54', '54,00%', '50,0%', 'R$ 320,00', 'R$ 36.334,08', 'R$ 500,00', 'Descontos (R$)', '-R$ 1.234,56',
                       'R$ 35.599,52', 'R$ 7.119,90', 'R$ 11,29', 'Rendimento de carcaça = peso de carcaça ÷ peso vivo pesado na fazenda.', 'POR LOTE', 'POR RAÇA']:
            ok(trecho in ta, 'PDF do abate tem: ' + trecho, trecho)
        # pelo total da nota: o PDF mostra a venda da nota e a @ calculada (aqui o total é o mesmo da conta por @)
        antes_nota = len(RECEBIDOS)
        page.click('#pz-hist [data-habate]')
        page.fill('#ab-arroba', '36.334,08')
        ok(page.get_attribute('#ab-vun [data-abvun="total"]', 'aria-pressed') == 'true', 'total da nota reconhecido pelo valor')
        page.click('#ab-salvar')
        ok(esperar(lambda: len(RECEBIDOS) > antes_nota, 15), 'abate pelo total da nota enviado')
        with page.expect_download() as d:
            page.click('#pz-baixar')
        pdfn = os.path.join(SAIDA, 'pesagem-abate-nota.pdf')
        d.value.save_as(pdfn)
        tn = subprocess.run(['pdftotext', '-layout', pdfn, '-'], capture_output=True, text=True).stdout
        for trecho in ['Venda (R$, total da nota)', 'R$ 36.334,08', 'Valor da @ (calculado)', 'R$ 320,00', 'R$ 35.599,52']:
            ok(trecho in tn, 'PDF pelo total da nota tem: ' + trecho, trecho)

        # ---------------- dados continuam depois de fechar ----------------
        page.reload()
        page.wait_for_load_state('networkidle')
        ok(page.input_value('#arrobaDia') == '320', 'arroba continua salva')
        ok(page.is_visible('#painel-pesagem'), 'abre na pesagem')
        ok('Cabeças pesadas\n5' in texto(page, '#pz-resumo'), 'pesagem continua salva')
        ok('Abate: rendimento 54,0% · R$ 35.599,52' in texto(page, '#pz-hist'), 'resultado do abate continua salvo')
        page.evaluate("const e = JSON.parse(localStorage.getItem('calcProducao.v1')); e.aba = 'agio'; e.campos['ag-kg'] = '14'; localStorage.setItem('calcProducao.v1', JSON.stringify(e))")
        page.goto(URL)
        page.wait_for_load_state('networkidle')
        ok(page.is_visible('#painel-pesagem') and 'Cabeças pesadas\n5' in texto(page, '#pz-resumo'), 'celular que estava no Ágio abre na pesagem, com a pesagem salva')
        ok(page.evaluate("JSON.parse(localStorage.getItem('calcProducao.v1')).campos['ag-kg']") == '14', 'dados das telas que saíram ficam guardados')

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
        ok('Pesagem de Gado' in page.inner_text('h1'), 'abre sem internet')
        ok(page.evaluate("getComputedStyle(document.body).fontFamily").startswith('Inter'), 'fonte da marca')
        ok(page.evaluate("document.fonts.check('16px Inter')"), 'fonte carregada sem internet')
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
        ok('2.0.0-abc1234' in depois and depois != antes, 'atualizou sozinho para a versão nova', depois)
        page.wait_for_timeout(900)
        ok('atualizado para a versão 2.0.0-abc1234' in texto(page, '#toast'), 'aviso de atualização', texto(page, '#toast'))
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
        tam_antes = page.evaluate("localStorage.getItem('calcProducao.historico.v1').length")
        page.click('#pz-finalizar')
        ok(esperar(lambda: page.evaluate("localStorage.getItem('calcProducao.historico.v1').length") <= 1500000, 5), 'histórico fica dentro do limite de tamanho',
           f"{tam_antes} -> {page.evaluate('localStorage.getItem(`calcProducao.historico.v1`).length')}")
        ids = page.evaluate('App.Pesagem.historico().map(p => p.id)')
        ok(tam_antes > 1500000 and 'g29' in ids and ids[0] == 'pzmil' and 'g28' not in ids and 'g0' in ids, 'pelo tamanho: saem as mais antigas já enviadas; a não enviada fica', f'{tam_antes} {ids[-4:]}')
        FALHAR[0] = False
        tocar_enviar_agora(page)
        ok(esperar(lambda: page.is_hidden('#pendentes'), 25), 'enviou as pendentes do histórico grande')

        # ---------------- ganho de peso entre pesagens (GMD) ----------------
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

        # tela estreita (celular pequeno)
        page.set_viewport_size({'width': 360, 'height': 740})
        ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'sem rolagem para o lado em 360px')
        page.evaluate("document.getElementById('d-pz-dados').open = true")
        ok(page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'sem rolagem para o lado em 360px: dados da pesagem')
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=os.path.join(SAIDA, 'pesagem-360.png'), full_page=True)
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
