/* Ler o número sem digitar (pedido do Gustavo, 15/12/2026).
   - Câmera no "Brinco / ID": lê o brinco SISBOV e guarda o número completo (15 dígitos, 076... ou 105...), pelo código
     de barras (2 de 5 entrelaçado) ou pelo número impresso, conferido com o número de manejo (o grande). Brinco comum
     (sem SISBOV): o número maior do brinco.
   - Câmera na "Anca": lê o número marcado a fogo; duas linhas de três algarismos (o manejo SISBOV marcado três a três)
     viram um número só.
   O app lê várias vezes seguidas: o número só fica "confirmado" quando as leituras batem, e o técnico sempre pode
   corrigir antes de usar. Funciona sem internet: o leitor (Tesseract, do npm na montagem) é baixado uma vez, conferido
   pelo SHA-256 e guarda no celular num cache à parte ('pesagem-leitor-...'), que não é apagado a cada versão do app.
   - Bastão de brinco eletrônico ligado como teclado (Bluetooth HID): as teclas chegam muito mais rápido que qualquer
     dedo e terminam com Enter. O app põe o número no Brinco / ID mesmo com o cursor no peso e mostra o teclado do app
     para o peso (com o bastão ligado, o iPhone esconde o teclado dele).
   A primeira parte não mexe na tela e roda nos testes (node testes/leitor.test.js). */
(function (raiz) {
  'use strict';

  /* ======================= parte sem tela ======================= */

  // códigos IBGE das UFs (numeração antiga do SISBOV: 105 + UF + ... + dígito verificador)
  var UFS = [11, 12, 13, 14, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 35, 41, 42, 43, 50, 51, 52, 53];
  // Número SISBOV: 15 dígitos; 076 (Brasil) + 12 dígitos (IN 51/2018, art. 4º) ou, enquanto vier da base antiga, 105 + UF.
  function sisbovValido(s) {
    return /^\d{15}$/.test(s) && (s.slice(0, 3) === '076' || (s.slice(0, 3) === '105' && UFS.indexOf(+s.slice(3, 5)) >= 0));
  }
  // número de manejo: do 10º ao 15º dígito (076...) ou do 9º ao 14º (105..., o 15º é o dígito verificador)
  function manejoSisbov(s) { return s.slice(0, 3) === '076' ? s.slice(9, 15) : s.slice(8, 14); }
  function sisbovEm(digitos) {
    digitos = String(digitos || '');
    for (var i = 0; i + 15 <= digitos.length; i++) { var s = digitos.substr(i, 15); if (sisbovValido(s)) return s; }
    return null;
  }
  // como chega do bastão ou da câmera: sem espaços nas pontas; só algarismos e espaços ("982 000123456789") vira só algarismos
  function normalizarCodigo(s) {
    s = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, '').trim();
    if (/^[\d ]+$/.test(s)) s = s.replace(/ +/g, '');
    return s;
  }

  /* ---------- imagem: tons de cinza, limpeza, linhas de texto ---------- */
  function cinzaRGBA(d, w, h) {
    var n = w * h, g = new Uint8Array(n);
    for (var i = 0; i < n; i++) g[i] = (d[4 * i] * 299 + d[4 * i + 1] * 587 + d[4 * i + 2] * 114) / 1000 | 0;
    return { g: g, w: w, h: h };
  }
  // média num quadrado de raio r (linhas e depois colunas)
  function borrar(src, w, h, r) {
    var tmp = new Float32Array(w * h), out = new Float32Array(w * h), x, y, s, k, d = 2 * r + 1;
    for (y = 0; y < h; y++) {
      s = 0; k = y * w;
      for (x = -r; x <= r; x++) s += src[k + Math.min(w - 1, Math.max(0, x))];
      for (x = 0; x < w; x++) { tmp[k + x] = s / d; s += src[k + Math.min(w - 1, x + r + 1)] - src[k + Math.max(0, x - r)]; }
    }
    for (x = 0; x < w; x++) {
      s = 0;
      for (y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (y = 0; y < h; y++) { out[y * w + x] = s / d; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; }
    }
    return out;
  }
  function percentil(hist, total, q) { var a = 0; for (var v = 0; v < hist.length; v++) { a += hist[v]; if (a >= total * q) return v; } return hist.length - 1; }
  function otsu(hist, total) {
    var sum = 0, i; for (i = 0; i < 256; i++) sum += i * hist[i];
    var sB = 0, wB = 0, best = -1, th = 128;
    for (i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; var wF = total - wB; if (!wF) break;
      sB += i * hist[i]; var mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; th = i; }
    }
    return th;
  }
  // pedaços ligados (b: 1 = tinta), com a caixa de cada um
  function componentes(b, w, h) {
    var rot = new Int32Array(w * h), lista = [], pilha = [], i, k;
    for (i = 0; i < w * h; i++) {
      if (b[i] !== 1 || rot[i]) continue;
      var c = { x0: w, y0: h, x1: -1, y1: -1, area: 0, borda: false }, id = lista.length + 1;
      rot[i] = id; pilha.push(i);
      while (pilha.length) {
        k = pilha.pop(); c.area++;
        var x = k % w, y = (k / w) | 0;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) c.borda = true;
        if (x < c.x0) c.x0 = x; if (y < c.y0) c.y0 = y; if (x > c.x1) c.x1 = x; if (y > c.y1) c.y1 = y;
        if (x > 0 && b[k - 1] === 1 && !rot[k - 1]) { rot[k - 1] = id; pilha.push(k - 1); }
        if (x < w - 1 && b[k + 1] === 1 && !rot[k + 1]) { rot[k + 1] = id; pilha.push(k + 1); }
        if (y > 0 && b[k - w] === 1 && !rot[k - w]) { rot[k - w] = id; pilha.push(k - w); }
        if (y < h - 1 && b[k + w] === 1 && !rot[k + w]) { rot[k + w] = id; pilha.push(k + w); }
      }
      c.w = c.x1 - c.x0 + 1; c.h = c.y1 - c.y0 + 1; c.cx = (c.x0 + c.x1) / 2; c.cy = (c.y0 + c.y1) / 2; c.id = id;
      lista.push(c);
    }
    return { lista: lista, rot: rot };
  }
  function filtrar(b, cs, fica) {
    var ok = new Uint8Array(cs.lista.length + 1), out = new Uint8Array(b.length);
    cs.lista.forEach(function (c) { ok[c.id] = fica(c) ? 1 : 0; });
    for (var i = 0; i < b.length; i++) out[i] = cs.rot[i] && ok[cs.rot[i]] ? 1 : 0;
    return out;
  }
  // brinco: tinta mais escura (ou mais clara) que o meio da imagem; sai o que encosta na borda (pelo, fundo) e os pontinhos
  function binarizarBrinco(im, claro) {
    var g = im.g, w = im.w, h = im.h, hist = new Uint32Array(256), cnt = 0, x, y;
    for (y = Math.floor(h * 0.2); y < Math.ceil(h * 0.8); y++) for (x = Math.floor(w * 0.2); x < Math.ceil(w * 0.8); x++) { hist[g[y * w + x]]++; cnt++; }
    var m = percentil(hist, cnt, 0.5), p10 = percentil(hist, cnt, 0.1), p90 = percentil(hist, cnt, 0.9);
    var lim = claro ? m + Math.max(20, (p90 - m) * 0.5) : m - Math.max(20, (m - p10) * 0.5);
    var b = new Uint8Array(w * h);
    for (var i = 0; i < w * h; i++) b[i] = claro ? (g[i] > lim ? 1 : 0) : (g[i] < lim ? 1 : 0);
    var minA = Math.max(4, w * h / 20000);
    return filtrar(b, componentes(b, w, h), function (c) { return !c.borda && c.area >= minA; });
  }
  // anca: a marca muda o tom do couro numa área grande; cada ponto é comparado com a vizinhança larga (luz desigual não
  // atrapalha) depois de alisar o pelo
  function binarizarAnca(im, claro) {
    var g = im.g, w = im.w, h = im.h, n = w * h, i, r1 = Math.max(1, Math.round(h / 120)), r2 = Math.max(2, Math.round(h / 6));
    var liso = borrar(borrar(g, w, h, r1), w, h, r1), fundo = borrar(borrar(liso, w, h, r2), w, h, r2);
    var v = new Float32Array(n), mx = 0;
    for (i = 0; i < n; i++) { v[i] = claro ? liso[i] - fundo[i] : fundo[i] - liso[i]; if (v[i] > mx) mx = v[i]; }
    var hist = new Uint32Array(256), esc = mx > 0 ? 255 / mx : 0, cnt = 0;
    for (i = 0; i < n; i++) if (v[i] > 0) { hist[Math.min(255, v[i] * esc | 0)]++; cnt++; }
    var t = cnt ? otsu(hist, cnt) / (esc || 1) : Infinity, b = new Uint8Array(n);
    for (i = 0; i < n; i++) b[i] = v[i] > t && v[i] > 6 ? 1 : 0;
    var minA = n / 400, minH = h * 0.12;
    return filtrar(b, componentes(b, w, h), function (c) { return c.area >= minA && c.h >= minH; });
  }
  // junta os pedaços com cara de algarismo em linhas (mesma altura, lado a lado); barras finas e compridas ficam de fora
  function linhasDeTexto(lista, opt) {
    opt = opt || {};
    var cand = lista.filter(function (c) {
      return c.h >= (opt.altMin || 8) && c.h / c.w <= (opt.esbeltoMax || 4.5) && c.w / c.h <= 1.6 && c.area >= c.w * c.h * 0.12;
    }).sort(function (a, b) { return a.cx - b.cx; });
    var linhas = [];
    cand.forEach(function (c) {
      var melhor = null, dMelhor = 1e9;
      linhas.forEach(function (l) {
        var u = l.comps[l.comps.length - 1], hm = (u.h + c.h) / 2, dy = Math.abs((u.y1 + u.cy) / 2 - (c.y1 + c.cy) / 2), dx = c.x0 - u.x1;
        if (c.h > u.h * 1.45 || c.h < u.h / 1.45 || dy > hm * 0.45 || dx > hm * 1.6 || dx < -hm * 0.4) return;
        if (dy < dMelhor) { dMelhor = dy; melhor = l; }
      });
      if (melhor) melhor.comps.push(c); else linhas.push({ comps: [c] });
    });
    linhas.forEach(function (l) {
      var cs = l.comps;
      l.x0 = Math.min.apply(null, cs.map(function (c) { return c.x0; })); l.x1 = Math.max.apply(null, cs.map(function (c) { return c.x1; }));
      l.y0 = Math.min.apply(null, cs.map(function (c) { return c.y0; })); l.y1 = Math.max.apply(null, cs.map(function (c) { return c.y1; }));
      var hs = cs.map(function (c) { return c.h; }).sort(function (a, b) { return a - b; });
      l.alt = hs[hs.length >> 1]; l.n = cs.length;
      var ang = 0; // inclinação pela base dos algarismos
      if (cs.length >= 3) {
        var mx = 0, my = 0; cs.forEach(function (c) { mx += c.cx; my += c.y1; }); mx /= cs.length; my /= cs.length;
        var sxy = 0, sxx = 0; cs.forEach(function (c) { sxy += (c.cx - mx) * (c.y1 - my); sxx += (c.cx - mx) * (c.cx - mx); });
        ang = sxx ? Math.atan(sxy / sxx) : 0;
        if (Math.abs(ang) > 0.35) ang = 0;
      }
      l.ang = ang; l.cx = (l.x0 + l.x1) / 2; l.cy = (l.y0 + l.y1) / 2;
    });
    // barras grossas do código passam no filtro uma a uma; juntas, são finas demais para algarismos (mediana de largura ÷ altura)
    function fina(l) { var r = l.comps.map(function (c) { return c.w / c.h; }).sort(function (a, b) { return a - b; }); return r[r.length >> 1] < 0.3; }
    return linhas.filter(function (l) { return l.n >= (opt.nMin || 1) && !(l.n >= 5 && fina(l)); }).sort(function (a, b) { return a.y0 - b.y0; });
  }
  // só os pedaços de uma linha (e os pedacinhos dentro dela), sem barras nem texto vizinho; 0 = tinta, 255 = fundo
  function mascaraLinha(cs, w, h, l) {
    var m = l.alt * 0.15, ok = new Uint8Array(cs.lista.length + 1), g = new Uint8Array(w * h);
    cs.lista.forEach(function (c) {
      if (c.cx >= l.x0 - m && c.cx <= l.x1 + m && c.cy >= l.y0 - m && c.cy <= l.y1 + m && c.h <= l.alt * 1.5) ok[c.id] = 1;
    });
    for (var i = 0; i < g.length; i++) g[i] = cs.rot[i] && ok[cs.rot[i]] ? 0 : 255;
    return { g: g, w: w, h: h };
  }
  function escuros(g) { var b = new Uint8Array(g.length); for (var i = 0; i < g.length; i++) b[i] = g[i] < 128 ? 1 : 0; return b; }
  // até max linhas: a mais alta (o número grande) e as com mais algarismos (o número completo)
  function escolherLinhas(ls, max) {
    if (ls.length <= max) return ls;
    var alta = ls.slice().sort(function (a, b) { return b.alt - a.alt; })[0];
    var resto = ls.filter(function (l) { return l !== alta; }).sort(function (a, b) { return b.n - a.n || b.alt - a.alt; }).slice(0, max - 1);
    return [alta].concat(resto).sort(function (a, b) { return a.y0 - b.y0; });
  }
  // recorta um retângulo girado (centro, largura, altura, ângulo em radianos) e muda de tamanho (esc)
  function recortarGirado(im, cx, cy, w, h, ang, esc, fundo) {
    var W = Math.max(1, Math.round(w * esc)), H = Math.max(1, Math.round(h * esc)), g = new Uint8Array(W * H), co = Math.cos(ang), si = Math.sin(ang);
    fundo = fundo == null ? 255 : fundo;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var u = (x + 0.5) / esc - w / 2, v = (y + 0.5) / esc - h / 2, sx = cx + u * co - v * si - 0.5, sy = cy + u * si + v * co - 0.5;
      var xi = Math.floor(sx), yi = Math.floor(sy);
      if (xi < 0 || yi < 0 || xi + 1 >= im.w || yi + 1 >= im.h) { g[y * W + x] = fundo; continue; }
      var fx = sx - xi, fy = sy - yi, k = yi * im.w + xi;
      g[y * W + x] = im.g[k] * (1 - fx) * (1 - fy) + im.g[k + 1] * fx * (1 - fy) + im.g[k + im.w] * (1 - fx) * fy + im.g[k + im.w + 1] * fx * fy;
    }
    return { g: g, w: W, h: H };
  }
  function binarizarOtsu(im, claro) {
    var hist = new Uint32Array(256), i; for (i = 0; i < im.g.length; i++) hist[im.g[i]]++;
    var t = otsu(hist, im.g.length), b = new Uint8Array(im.g.length);
    for (i = 0; i < b.length; i++) b[i] = claro ? (im.g[i] > t ? 1 : 0) : (im.g[i] <= t ? 1 : 0);
    return b;
  }
  function paraRGBA(b, w, h, margem) {
    var M = margem || 0, W = w + 2 * M, H = h + 2 * M, d = new Uint8ClampedArray(W * H * 4);
    d.fill(255);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (b[y * w + x]) { var o = ((y + M) * W + x + M) * 4; d[o] = d[o + 1] = d[o + 2] = 0; }
    return { d: d, w: W, h: H };
  }

  /* ---------- código de barras 2 de 5 entrelaçado (o do brinco SISBOV) ---------- */
  var ITF = { NNWWN: '0', WNNNW: '1', NWNNW: '2', WWNNN: '3', NNWNW: '4', WNWNN: '5', NWWNN: '6', NNNWW: '7', WNNWN: '8', NWNWN: '9' };
  // larguras das faixas (barra, espaço, barra...) ao longo de uma linha, com as bordas em fração de ponto
  function faixas(perfil) {
    var n = perfil.length, s = Array.prototype.slice.call(perfil).sort(function (a, b) { return a - b; });
    var lo = s[Math.floor(n * 0.08)], hi = s[Math.floor(n * 0.92)];
    if (hi - lo < 40) return null;
    var lim = (lo + hi) / 2, runs = [], ult = 0, escuro = perfil[0] < lim;
    for (var x = 1; x < n; x++) {
      var e = perfil[x] < lim;
      if (e !== escuro) {
        var a = perfil[x - 1], b = perfil[x], pos = x - 1 + (a === b ? 0.5 : (lim - a) / (b - a));
        runs.push({ barra: escuro, larg: pos - ult }); ult = pos; escuro = e;
      }
    }
    runs.push({ barra: escuro, larg: n - ult });
    return runs;
  }
  // 2 largas em cada 5: as duas maiores são as largas (e precisam ser bem maiores que as estreitas)
  function classificar(ls) {
    var ord = ls.map(function (v, i) { return [v, i]; }).sort(function (a, b) { return b[0] - a[0]; });
    if (ord[1][0] < ord[2][0] * 1.4) return null;
    var p = ['N', 'N', 'N', 'N', 'N']; p[ord[0][1]] = 'W'; p[ord[1][1]] = 'W';
    return p.join('');
  }
  function decodificarFaixas(runs) {
    var achados = [];
    for (var i = 1; i + 8 < runs.length; i++) {
      if (!runs[i].barra) continue;
      var m = (runs[i].larg + runs[i + 1].larg + runs[i + 2].larg + runs[i + 3].larg) / 4, ok = true, k;
      if (m < 0.8) continue;
      for (k = 0; k < 4; k++) if (Math.abs(runs[i + k].larg - m) > m * 0.6) ok = false;
      if (!ok || runs[i - 1].larg < m * 4) continue; // início: 4 estreitas depois de um branco (margem: 10 estreitas no padrão)
      var j = i + 4, dig = '';
      while (j + 10 <= runs.length) {
        // fim: barra larga, espaço estreito, barra estreita e a margem branca depois (bem mais larga que um espaço largo,
        // que chega a 3 estreitas: com 3, um par de algarismos que começa igual era tomado pelo fim)
        if (runs[j].larg > m * 1.7 && j + 3 < runs.length && runs[j + 1].larg < m * 1.7 && runs[j + 2].larg < m * 1.7 && runs[j + 3].larg > m * 4.5) break;
        var bs = [], es = [];
        for (k = 0; k < 10; k++) (k % 2 ? es : bs).push(runs[j + k].larg);
        var a = classificar(bs), b = classificar(es);
        if (!a || !b || !ITF[a] || !ITF[b]) { dig = null; break; }
        dig += ITF[a] + ITF[b]; j += 10;
      }
      if (dig && dig.length >= 2 && j + 3 < runs.length && runs[j].larg > m * 1.7) achados.push(dig);
    }
    return achados;
  }
  // várias linhas atravessando a imagem (inclinadas pelo ângulo); conta o que cada uma leu, nos dois sentidos
  function lerBarras(im, ang) {
    var g = im.g, w = im.w, h = im.h, t = Math.tan(ang || 0), cont = {};
    var passo = Math.max(1, Math.round(h / 60)), perfil = new Float32Array(w);
    for (var y0 = Math.round(h * 0.03); y0 < h * 0.97; y0 += passo) {
      var fora = false;
      for (var x = 0; x < w; x++) {
        var y = y0 + t * (x - w / 2), yi = Math.floor(y), f = y - yi;
        if (yi < 0 || yi + 1 >= h) { fora = true; break; }
        perfil[x] = g[yi * w + x] * (1 - f) + g[(yi + 1) * w + x] * f;
      }
      if (fora) continue;
      var runs = faixas(perfil);
      if (!runs) continue;
      decodificarFaixas(runs).concat(decodificarFaixas(runs.slice().reverse())).forEach(function (d) { cont[d] = (cont[d] || 0) + 1; });
    }
    return Object.keys(cont).map(function (d) { return { digitos: d, vezes: cont[d] }; }).sort(function (a, b) { return b.vezes - a.vezes; });
  }

  /* ---------- uma leitura (um quadro da câmera) ---------- */
  // linhas: [{ texto (só algarismos), conf, alt, y, n }]; barras: [{ digitos }]; temBarras: viu barras de código de barras.
  // Número completo: o SISBOV oficial (076 ou 105), pelas barras ou pelo texto; sem ele, a linha comprida (12 a 16 algarismos:
  // brinco de amostra ou de outro padrão), que confere quando contém o número grande. valido = SISBOV oficial.
  function leituraBrinco(linhas, barras, temBarras) {
    var r = { numero: null, valido: false, fonte: null, confere: false, manejo: null, grande: null, curto: null, temBarras: !!temBarras, longa: false };
    var ls = (linhas || []).filter(function (l) { return l && l.texto; });
    var grande = ls.slice().sort(function (a, b) { return b.alt - a.alt; })[0] || null;
    if (grande && /^\d{3,8}$/.test(grande.texto)) r.grande = grande.texto;
    if (r.grande && r.grande.length === 6) r.manejo = r.grande;
    var bar = null, txt = null;
    (barras || []).some(function (b) { bar = sisbovEm(b.digitos); return !!bar; });
    ls.some(function (l) { txt = sisbovEm(l.texto); return !!txt; });
    var longas = ls.filter(function (l) { return l !== grande && l.texto.length >= 12 && l.texto.length <= 16; })
      .sort(function (a, b) { return b.texto.length - a.texto.length || b.conf - a.conf; });
    r.longa = ls.some(function (l) { return l.texto.length >= 10; });
    if (bar) { r.numero = bar; r.fonte = 'barras'; r.valido = true; }
    else if (txt) { r.numero = txt; r.fonte = 'texto'; r.valido = true; }
    else if (longas.length) { r.numero = longas[0].texto; r.fonte = 'texto'; }
    if (r.numero && r.valido && r.manejo) r.confere = manejoSisbov(r.numero) === r.manejo;
    else if (r.numero && !r.valido && r.grande && r.grande.length >= 4) r.confere = r.numero.indexOf(r.grande) >= 0;
    if (bar && txt && bar === txt) r.confere = true;
    // brinco comum: o número grande (se não parece SISBOV)
    if (!r.numero && !r.temBarras && !r.longa && grande && grande.texto.length <= 10) r.curto = grande.texto;
    return r;
  }
  function leituraAnca(linhas) {
    var ls = (linhas || []).filter(function (l) { return l && l.texto && l.texto.length <= 6; }).sort(function (a, b) { return a.y - b.y; });
    for (var i = 0; i + 1 < ls.length; i++) {
      var a = ls[i], b = ls[i + 1];
      if (a.texto.length === 3 && b.texto.length === 3 && Math.abs(a.alt - b.alt) < Math.max(a.alt, b.alt) * 0.35)
        return { texto: a.texto + b.texto, conf: Math.min(a.conf, b.conf) };
    }
    var m = ls.slice().sort(function (x, y) { return y.alt * y.conf * Math.min(4, y.texto.length) - x.alt * x.conf * Math.min(4, x.texto.length); })[0];
    return m ? { texto: m.texto, conf: m.conf } : { texto: '', conf: 0 };
  }

  /* ---------- várias leituras: votação ---------- */
  function maisFrequente(lista) {
    var c = {}, melhor = '', n = 0;
    lista.forEach(function (t) { c[t] = (c[t] || 0) + 1; if (c[t] > n) { n = c[t]; melhor = t; } });
    return melhor;
  }
  // algarismo por algarismo, o mais votado (leituras do mesmo tamanho, com peso)
  function votarDigitos(lista) {
    if (!lista.length) return '';
    var L = lista[0].texto.length, out = '';
    for (var i = 0; i < L; i++) {
      var c = {};
      lista.forEach(function (x) { var d = x.texto.charAt(i); c[d] = (c[d] || 0) + (x.peso || 1); });
      out += Object.keys(c).sort(function (a, b) { return c[b] - c[a]; })[0];
    }
    return out;
  }
  // brinco: o número completo quando aparece; confirmado com 2 leituras pelas barras, barras + texto iguais, texto que confere
  // com o número grande em 2 leituras ou o mesmo texto 3 vezes. Brinco comum: o mesmo número 3 vezes (e na maioria).
  function resultadoBrinco(lista) {
    var ns = lista.filter(function (r) { return r && r.numero; });
    if (ns.length) {
      var porTam = {};
      ns.forEach(function (r) { porTam[r.numero.length] = (porTam[r.numero.length] || 0) + (r.valido ? 2 : 1); });
      var L = +Object.keys(porTam).sort(function (a, b) { return porTam[b] - porTam[a]; })[0];
      var mesmos = ns.filter(function (r) { return r.numero.length === L; });
      var v = votarDigitos(mesmos.map(function (r) { return { texto: r.numero, peso: r.fonte === 'barras' ? 3 : (r.confere ? 2 : 1) }; }));
      var oficiais = mesmos.filter(function (r) { return r.valido; });
      // a votação não pode estragar um SISBOV lido inteiro
      if (!sisbovValido(v) && oficiais.length) v = maisFrequente(oficiais.map(function (r) { return r.numero; }));
      var valido = sisbovValido(v), iguais = ns.filter(function (r) { return r.numero === v; });
      var barras = iguais.filter(function (r) { return r.fonte === 'barras'; }).length, confere = iguais.some(function (r) { return r.confere; });
      var certo = barras >= 2 || (barras >= 1 && iguais.length - barras >= 1) || (confere && iguais.length >= 2) || iguais.length >= 3;
      var grande = maisFrequente(iguais.filter(function (r) { return r.confere && r.grande; }).map(function (r) { return r.grande; }));
      return { texto: v, sisbov: valido, manejo: valido ? manejoSisbov(v) : grande, estado: certo ? 'certo' : 'conferindo', vezes: iguais.length };
    }
    var ehSisbov = lista.some(function (r) { return r && (r.temBarras || r.longa); });
    if (ehSisbov) {
      var ms = lista.filter(function (r) { return r && r.manejo; }).map(function (r) { return r.manejo; });
      return { texto: '', sisbov: true, manejo: maisFrequente(ms), estado: 'falta', vezes: 0 };
    }
    var cs = lista.filter(function (r) { return r && r.curto; });
    if (!cs.length) return { texto: '', sisbov: false, estado: 'lendo', vezes: 0 };
    var mf = maisFrequente(cs.map(function (r) { return r.curto; })), n = cs.filter(function (r) { return r.curto === mf; }).length;
    return { texto: mf, sisbov: false, estado: n >= 3 && n >= cs.length * 0.6 ? 'certo' : 'conferindo', vezes: n };
  }
  // anca: o tamanho mais lido, algarismo por algarismo; confirmado com o mesmo número 3 vezes (e metade das leituras)
  function resultadoAnca(lista) {
    var ls = lista.filter(function (r) { return r && r.texto; });
    if (!ls.length) return { texto: '', estado: 'lendo', vezes: 0 };
    var porTam = {};
    ls.forEach(function (r) { porTam[r.texto.length] = (porTam[r.texto.length] || 0) + 1 + (r.conf || 0) / 100; });
    var L = +Object.keys(porTam).sort(function (a, b) { return porTam[b] - porTam[a]; })[0];
    var mesmos = ls.filter(function (r) { return r.texto.length === L; });
    var v = votarDigitos(mesmos.map(function (r) { return { texto: r.texto, peso: 0.5 + (r.conf || 0) / 100 }; }));
    var n = ls.filter(function (r) { return r.texto === v; }).length;
    return { texto: v, estado: n >= 3 && n >= mesmos.length * 0.5 ? 'certo' : 'conferindo', vezes: n };
  }
  function Votacao(modo) { this.modo = modo; this.lista = []; this.max = modo === 'anca' ? 12 : 10; }
  Votacao.prototype.somar = function (r) { this.lista.push(r); if (this.lista.length > this.max) this.lista.shift(); return this.resultado(); };
  Votacao.prototype.limpar = function () { this.lista = []; };
  Votacao.prototype.resultado = function () { return this.modo === 'anca' ? resultadoAnca(this.lista) : resultadoBrinco(this.lista); };

  /* ---------- bastão como teclado: rajada de teclas ---------- */
  // a leitura chega em poucos milissegundos por tecla; uma pessoa digitando leva bem mais de 45 ms entre teclas
  var BASTAO = { minimo: 6, mediaMax: 45, pausa: 90, minimoSemEnter: 8, fimSemEnter: 150 };
  function Rajada(cfg) { this.cfg = cfg || BASTAO; this.chars = []; this.tempos = []; }
  // uma tecla; devolve true quando começa uma sequência nova (quem chama guarda o campo como estava)
  Rajada.prototype.tecla = function (ch, t) {
    var novo = !this.chars.length || t - this.tempos[this.tempos.length - 1] > this.cfg.pausa;
    if (novo) { this.chars = []; this.tempos = []; }
    this.chars.push(ch); this.tempos.push(t);
    return novo;
  };
  Rajada.prototype.rapida = function (minimo, tFim) {
    var n = this.chars.length;
    if (n < minimo || tFim - this.tempos[n - 1] > this.cfg.pausa) return false;
    return (tFim - this.tempos[0]) / n <= this.cfg.mediaMax;
  };
  // Enter (ou Tab): o código, se foi o bastão; null se foi gente digitando
  Rajada.prototype.fim = function (t) {
    var ok = this.rapida(this.cfg.minimo, t), c = this.chars.join('');
    this.chars = []; this.tempos = [];
    return ok ? c : null;
  };
  // bastão configurado sem Enter: depois de uma pausa
  Rajada.prototype.semEnter = function (t) {
    var n = this.chars.length;
    if (!n || t - this.tempos[n - 1] < this.cfg.fimSemEnter) return null;
    var ok = this.rapida(this.cfg.minimoSemEnter, this.tempos[n - 1]), c = this.chars.join('');
    this.chars = []; this.tempos = [];
    return ok ? c : null;
  };

  // retângulo da tela (mira) em pontos do vídeo, com o vídeo cobrindo o elemento (object-fit: cover)
  function caixaNoVideo(vw, vh, el, mira) {
    var s = Math.max(el.width / vw, el.height / vh), ox = el.left + (el.width - vw * s) / 2, oy = el.top + (el.height - vh * s) / 2;
    var x = Math.max(0, (mira.left - ox) / s), y = Math.max(0, (mira.top - oy) / s);
    return { x: x, y: y, w: Math.min(vw - x, mira.width / s), h: Math.min(vh - y, mira.height / s) };
  }

  var Leitor = {
    UFS: UFS, sisbovValido: sisbovValido, manejoSisbov: manejoSisbov, sisbovEm: sisbovEm, normalizarCodigo: normalizarCodigo,
    cinzaRGBA: cinzaRGBA, borrar: borrar, otsu: otsu, componentes: componentes, binarizarBrinco: binarizarBrinco, binarizarAnca: binarizarAnca,
    linhasDeTexto: linhasDeTexto, escolherLinhas: escolherLinhas, mascaraLinha: mascaraLinha, escuros: escuros, recortarGirado: recortarGirado, binarizarOtsu: binarizarOtsu, paraRGBA: paraRGBA,
    faixas: faixas, decodificarFaixas: decodificarFaixas, lerBarras: lerBarras, ITF: ITF,
    leituraBrinco: leituraBrinco, leituraAnca: leituraAnca, votarDigitos: votarDigitos, resultadoBrinco: resultadoBrinco, resultadoAnca: resultadoAnca,
    Votacao: Votacao, Rajada: Rajada, BASTAO: BASTAO, caixaNoVideo: caixaNoVideo
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = Leitor; return; }
  raiz.Leitor = Leitor;
  var A = raiz.App;
  if (!A || typeof document === 'undefined') return;

  /* ======================= parte com tela ======================= */
  function $(id) { return document.getElementById(id); }
  function esperar(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

  /* ---------- arquivos do leitor (Tesseract), guardados no celular ---------- */
  // trocado na montagem (ferramentas/montar.js) pela lista dos arquivos, com tamanho e SHA-256
  var OCR = (function () { try { return JSON.parse('__LEITOR_ARQUIVOS__'); } catch (e) { return null; } })();
  var CACHE = OCR ? 'pesagem-leitor-' + OCR.chave : '';
  var SIMD = (function () {
    try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; }
  })();
  var CORE = SIMD ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js';
  var PRECISA = ['tesseract.min.js', 'worker.min.js', CORE, 'eng.traineddata.bin'];
  var podeGuardar = !!(OCR && raiz.caches && raiz.crypto && raiz.crypto.subtle && raiz.WebAssembly);

  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  async function arquivo(nome, baixar) {
    var c = await caches.open(CACHE), u = 'ocr/' + nome, r = await c.match(u);
    if (r) return r;
    if (!baixar) return null;
    var resp = await fetch(u + '?v=' + OCR.arquivos[nome].sha256.slice(0, 10), { cache: 'no-store' });
    if (!resp.ok) throw new Error('falhou ' + nome);
    var buf = await resp.arrayBuffer();
    if (hex(await crypto.subtle.digest('SHA-256', buf)) !== OCR.arquivos[nome].sha256) throw new Error('arquivo diferente: ' + nome);
    var guardado = new Response(buf, { headers: { 'Content-Type': /\.js$/.test(nome) ? 'text/javascript' : 'application/octet-stream' } });
    await c.put(u, guardado.clone());
    return guardado;
  }
  var baixando = null, completo = false;
  // baixa o que falta, um arquivo por vez; apaga versões antigas do leitor no fim
  function baixarTudo() {
    if (!podeGuardar) return Promise.resolve(false);
    if (completo) return Promise.resolve(true);
    if (baixando) return baixando;
    baixando = (async function () {
      for (var i = 0; i < PRECISA.length; i++) await arquivo(PRECISA[i], true);
      var ks = await caches.keys();
      await Promise.all(ks.filter(function (k) { return k.indexOf('pesagem-leitor-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
      completo = true;
      return true;
    })();
    baixando.catch(function () {}).then(function () { baixando = null; });
    return baixando;
  }

  /* ---------- motor de leitura (Tesseract num worker, sem rede: tudo vem do celular) ---------- */
  var motor = null, motorPronto = null, desligar = null;
  function b64(bytes) { var s = '', k = 0x8000; for (var i = 0; i < bytes.length; i += k) s += String.fromCharCode.apply(null, bytes.subarray(i, i + k)); return btoa(s); }
  function carregarScript(texto) {
    return new Promise(function (ok, erro) {
      var u = URL.createObjectURL(new Blob([texto], { type: 'text/javascript' })), s = document.createElement('script');
      s.onload = function () { URL.revokeObjectURL(u); ok(); };
      s.onerror = function () { URL.revokeObjectURL(u); erro(new Error('não carregou o leitor')); };
      s.src = u; document.head.appendChild(s);
    });
  }
  function iniciarMotor() {
    clearTimeout(desligar);
    if (motorPronto) return motorPronto;
    motorPronto = (async function () {
      if (!podeGuardar) throw new Error('sem-suporte');
      var arqs = {}, online = navigator.onLine !== false;
      for (var i = 0; i < PRECISA.length; i++) {
        arqs[PRECISA[i]] = await arquivo(PRECISA[i], online).catch(function () { return null; });
        if (!arqs[PRECISA[i]]) throw new Error('sem-arquivos');
      }
      if (!raiz.Tesseract) await carregarScript(await arqs['tesseract.min.js'].text());
      var dados = new Uint8Array(await arqs['eng.traineddata.bin'].arrayBuffer());
      // o worker não usa a rede: o idioma vai junto (base64) e o console dele fica mudo (o Tesseract escreve avisos lá)
      var pre = "['log','info','warn','error','debug'].forEach(function(k){try{console[k]=function(){};}catch(e){}});" +
        'var __D="' + b64(dados) + '";(function(){var f=self.fetch;self.fetch=function(u){if(String(u).indexOf("leitor.invalid/")>=0){' +
        'var s=atob(__D),b=new Uint8Array(s.length);for(var i=0;i<s.length;i++)b[i]=s.charCodeAt(i);__D="";return Promise.resolve(new Response(b));}' +
        'return f.apply(self,arguments);};})();\n';
      var url = URL.createObjectURL(new Blob([pre, await arqs[CORE].text(), '\n', await arqs['worker.min.js'].text()], { type: 'text/javascript' }));
      try {
        motor = await raiz.Tesseract.createWorker('eng', 1, { workerPath: url, workerBlobURL: false, corePath: 'leitor-core.js',
          langPath: 'https://leitor.invalid/ocr', cacheMethod: 'none', gzip: true, logger: function () {}, errorHandler: function () {} },
        { load_system_dawg: '0', load_freq_dawg: '0' });
      } finally { URL.revokeObjectURL(url); }
      await motor.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: '7', user_defined_dpi: '300' });
      return motor;
    })();
    motorPronto.catch(function () { motorPronto = null; motor = null; });
    return motorPronto;
  }
  // depois de fechar a câmera, o motor fica um tempo ligado (o próximo animal lê na hora) e depois libera a memória
  function desligarDepois() {
    clearTimeout(desligar);
    desligar = setTimeout(function () { if (motor && !tela) { motor.terminate().catch(function () {}); motor = null; motorPronto = null; } }, 90000);
  }

  /* ---------- um quadro: recorte → cinza → linhas → Tesseract ---------- */
  var tela2d = null;
  function canvasDe(rgba) {
    var c = document.createElement('canvas'); c.width = rgba.w; c.height = rgba.h;
    c.getContext('2d').putImageData(new ImageData(rgba.d, rgba.w, rgba.h), 0, 0);
    return c;
  }
  async function lerLinha(b, w, h) {
    var r = await motor.recognize(canvasDe(paraRGBA(b, w, h, 10)), {}, { blocks: true, text: true }), ws = [];
    (r.data.blocks || []).forEach(function (bl) { (bl.paragraphs || []).forEach(function (pa) { (pa.lines || []).forEach(function (l) { ws = ws.concat(l.words || []); }); }); });
    ws = ws.filter(function (x) { return /\d/.test(x.text); });
    return { texto: ws.map(function (x) { return x.text.replace(/\D/g, ''); }).join(''), conf: ws.length ? Math.min.apply(null, ws.map(function (x) { return x.confidence; })) : 0 };
  }
  var ANGULOS = [0, -0.09, 0.09, -0.18, 0.18];
  async function processar(fonte, cx, modo, claro) {
    if (!tela2d) tela2d = document.createElement('canvas');
    var esc = Math.min(1, 1400 / Math.max(cx.w, cx.h)), W = Math.max(8, Math.round(cx.w * esc)), H = Math.max(8, Math.round(cx.h * esc));
    tela2d.width = W; tela2d.height = H;
    var ctx = tela2d.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(fonte, cx.x, cx.y, cx.w, cx.h, 0, 0, W, H);
    var gF = cinzaRGBA(ctx.getImageData(0, 0, W, H).data, W, H), saida = [], i, l, rec;
    if (modo === 'brinco') {
      var barras = [];
      for (i = 0; i < ANGULOS.length && !barras.some(function (b) { return sisbovEm(b.digitos); }); i++) barras = barras.concat(lerBarras(gF, ANGULOS[i]));
      var g = recortarGirado(gF, W / 2, H / 2, W, H, 0, 640 / H), bin = binarizarBrinco(g, claro), cs = componentes(bin, g.w, g.h);
      var temBarras = cs.lista.filter(function (c) { return c.h > g.h * 0.035 && c.h / c.w > 5; }).length >= 10;
      var ls = escolherLinhas(linhasDeTexto(cs.lista, { nMin: 2 }), 4);
      for (i = 0; i < ls.length; i++) {
        l = ls[i];
        var lw = (l.x1 - l.x0) + l.alt * 1.2, lh = (l.y1 - l.y0) + l.alt * 0.7;
        rec = recortarGirado(g, l.cx, l.cy, lw, lh, l.ang, 44 / l.alt);
        var t = await lerLinha(binarizarOtsu(rec, claro), rec.w, rec.h);
        // leitura fraca (brinco cinza no papel branco, barras encostando): de novo, só com os pedaços da própria linha
        if (t.texto.length < Math.max(1, l.n * 0.6) || t.conf < 55) {
          var mk = recortarGirado(mascaraLinha(cs, g.w, g.h, l), l.cx, l.cy, lw, lh, l.ang, 44 / l.alt);
          var t2 = await lerLinha(escuros(mk.g), mk.w, mk.h);
          if (t2.texto.length * (t2.conf + 1) > t.texto.length * (t.conf + 1)) t = t2;
        }
        saida.push({ texto: t.texto, conf: t.conf, alt: l.alt, y: l.y0, n: l.n });
      }
      return leituraBrinco(saida, barras, temBarras);
    }
    var g2 = recortarGirado(gF, W / 2, H / 2, W, H, 0, 240 / H), b2 = binarizarAnca(g2, claro), neg = { g: new Uint8Array(b2.length), w: g2.w, h: g2.h };
    for (i = 0; i < b2.length; i++) neg.g[i] = b2[i] ? 0 : 255;
    var ls2 = linhasDeTexto(componentes(b2, g2.w, g2.h).lista, { altMin: g2.h * 0.12, esbeltoMax: 6 }).slice(0, 4);
    for (i = 0; i < ls2.length; i++) {
      l = ls2[i];
      rec = recortarGirado(neg, l.cx, l.cy, (l.x1 - l.x0) + l.alt * 0.8, (l.y1 - l.y0) + l.alt * 0.5, l.ang, 48 / l.alt);
      var bb = new Uint8Array(rec.g.length);
      for (var k = 0; k < bb.length; k++) bb[k] = rec.g[k] < 128 ? 1 : 0;
      var t2 = await lerLinha(bb, rec.w, rec.h);
      saida.push({ texto: t2.texto, conf: t2.conf, alt: l.alt, y: l.y0 });
    }
    return leituraAnca(saida);
  }

  /* ---------- tela da câmera ---------- */
  var tela = null; // estado da tela aberta
  var TEXTOS = {
    brinco: { titulo: 'Brinco', dica: 'Enquadre o brinco inteiro, com o código de barras.' },
    anca: { titulo: 'Anca', dica: 'Enquadre os números marcados na anca.' }
  };
  function montarTela(modo) {
    var d = document.createElement('div');
    d.className = 'leitor'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
    d.setAttribute('aria-label', modo === 'anca' ? 'Ler a anca com a câmera' : 'Ler o brinco com a câmera');
    d.innerHTML = '<video playsinline muted autoplay></video><div class="mira"></div>' +
      '<div class="l-topo"><div><h2>' + TEXTOS[modo].titulo + '</h2><p class="l-dica">' + TEXTOS[modo].dica + '</p></div>' +
      '<button type="button" class="l-luz" aria-pressed="false" hidden>Luz</button><button type="button" class="l-x">Fechar</button></div>' +
      '<div class="l-baixo"><div class="l-res"><div class="l-est" aria-live="polite">Abrindo a câmera…</div>' +
      '<input class="l-num" inputmode="numeric" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="O número lido aparece aqui" aria-label="Número lido (dá para corrigir)"></div>' +
      '<div class="l-bts"><button type="button" class="btn sec l-tirar" hidden>Tirar foto</button><button type="button" class="btn sec l-denovo">Ler de novo</button>' +
      '<button type="button" class="btn l-usar" disabled>Usar</button></div>' +
      '<input type="file" accept="image/*" capture="environment" class="l-foto" tabindex="-1" aria-hidden="true"></div>';
    document.body.appendChild(d);
    return d;
  }
  function q(sel) { return tela && tela.el.querySelector(sel); }
  function posicionarMira() {
    if (!tela) return;
    var vw = window.innerWidth, vh = window.innerHeight, topo = q('.l-topo').getBoundingClientRect().bottom, baixo = q('.l-baixo').getBoundingClientRect().top;
    var livre = Math.max(120, baixo - topo - 16), w, h;
    if (tela.modo === 'anca') { w = Math.min(vw * 0.9, livre / 0.68); h = w * 0.68; }
    else { h = Math.min(livre, vw * 0.84 * 1.15); w = h / 1.15; }
    var m = q('.mira');
    m.style.width = Math.round(w) + 'px'; m.style.height = Math.round(h) + 'px'; m.style.top = Math.round(topo + 8 + (livre - h) / 2) + 'px';
  }
  function estado(txt, tipo) { var e = q('.l-est'); if (e) { e.textContent = txt; e.className = 'l-est' + (tipo ? ' ' + tipo : ''); } }
  function mostrar(res) {
    if (!tela) return;
    var inp = q('.l-num');
    if (!tela.editado && res.texto) inp.value = res.texto;
    var certo = res.estado === 'certo';
    q('.mira').classList.toggle('ok', certo && !tela.editado);
    if (tela.editado) estado('Número corrigido à mão. Toque em Usar.', '');
    else if (res.estado === 'falta') estado('Brinco SISBOV' + (res.manejo ? ' (manejo ' + res.manejo + ')' : '') + ': chegue mais perto para ler o número completo.', 'conf');
    else if (!res.texto) estado(tela.lidos ? 'Procurando o número… aponte para ele.' : 'Lendo…', '');
    else if (certo) estado('Leitura confirmada' + (res.sisbov ? ' · SISBOV, manejo ' + res.manejo : (res.manejo ? ' · bate com o ' + res.manejo : '')) +
      (res.sisbov === false && res.texto.length >= 12 ? '. Não começa com 076 nem 105: confira.' : '.'), 'ok');
    else estado('Conferindo: segure parado mais um pouco' + (res.sisbov ? ' · SISBOV' : '') + '.', 'conf');
    atualizarUsar();
  }
  function atualizarUsar() {
    var u = q('.l-usar'), v = normalizarCodigo(q('.l-num').value);
    u.disabled = !v;
    u.className = 'btn l-usar' + (v && (tela.editado || q('.mira').classList.contains('ok')) ? '' : ' sec');
  }
  async function iniciarCamera() {
    var md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) throw Object.assign(new Error('sem câmera'), { name: 'SemCamera' });
    var s = await md.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (!tela) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
    tela.stream = s;
    var v = q('video'); v.srcObject = s;
    try { await v.play(); } catch (e) { /* toca sozinho */ }
    var tr = s.getVideoTracks()[0], cap = tr && tr.getCapabilities ? tr.getCapabilities() : {};
    tela.trilha = tr;
    if (cap.focusMode && cap.focusMode.indexOf('continuous') >= 0) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(function () {});
    if (cap.torch) q('.l-luz').hidden = false;
  }
  async function laco() {
    var n = 0;
    while (tela && tela.rodando) {
      var v = q('video');
      if (!motor || !v || v.readyState < 2 || !v.videoWidth) { await esperar(150); continue; }
      var cx = caixaNoVideo(v.videoWidth, v.videoHeight, v.getBoundingClientRect(), q('.mira').getBoundingClientRect());
      if (cx.w < 16 || cx.h < 16) { await esperar(150); continue; }
      // brinco: tinta escura quase sempre (o SISBOV é preto no amarelo); de vez em quando tenta tinta clara. Anca: alterna.
      var claro = tela.modo === 'anca' ? n % 2 === 1 : n % 3 === 2;
      n++;
      var r;
      try { r = await processar(v, cx, tela.modo, claro); } catch (e) { r = null; }
      if (!tela || !tela.rodando) break;
      tela.lidos++;
      if (r) mostrar(tela.votos.somar(r));
      await esperar(40);
    }
  }
  async function lerFoto(arq) {
    if (!tela || !arq) return;
    // com a foto, a câmera para de ler (o resultado é o da foto)
    tela.rodando = false;
    if (tela.stream) { tela.stream.getTracks().forEach(function (x) { x.stop(); }); tela.stream = null; }
    estado('Lendo a foto…', '');
    try {
      await iniciarMotor();
      var img = await new Promise(function (ok, erro) { var u = URL.createObjectURL(arq), im = new Image(); im.onload = function () { ok(im); }; im.onerror = erro; im.src = u; });
      if (tela) tela.fotoUrl = img.src;
      var cx = { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
      if (!tela) return;
      // a foto aparece no lugar da câmera, para conferir o número com ela
      var v = q('video'), fot = document.createElement('img');
      fot.className = 'l-img'; fot.alt = ''; fot.src = img.src;
      v.parentNode.insertBefore(fot, v.nextSibling); v.hidden = true; q('.mira').hidden = true;
      tela.votos.limpar();
      for (var k = 0; k < 2 && tela; k++) mostrar(tela.votos.somar(await processar(img, cx, tela.modo, k === 1)));
      if (!tela) return;
      if (!q('.l-num').value) estado('Não deu para ler nessa foto. Tire outra, mais de perto e com o número reto.', 'err');
      else if (!tela.editado) estado('Lido da foto: confira com a foto e corrija se precisar.', 'conf');
    } catch (e) { estado(e && e.message === 'sem-arquivos' ? textoSemLeitor() : 'Não deu para ler a foto.', 'err'); }
  }
  function textoSemLeitor() { return 'O leitor ainda não foi baixado neste celular. Abra o app com internet uma vez (cerca de 5 MB) e tente de novo; depois funciona sem internet.'; }
  function abrir(modo) {
    if (tela) return;
    var el = montarTela(modo);
    tela = { el: el, modo: modo, votos: new Votacao(modo), editado: false, rodando: true, lidos: 0, stream: null };
    try { history.pushState({ leitor: 1 }, ''); tela.historia = true; } catch (e) { /* sem histórico */ }
    posicionarMira();
    window.addEventListener('resize', posicionarMira);
    q('.l-x').addEventListener('click', function () { fechar(); });
    q('.l-denovo').addEventListener('click', function () { tela.votos.limpar(); tela.editado = false; q('.l-num').value = ''; q('.mira').classList.remove('ok'); estado('Lendo…', ''); atualizarUsar(); });
    q('.l-num').addEventListener('input', function () { tela.editado = !!this.value; q('.mira').classList.remove('ok'); if (tela.editado) estado('Número corrigido à mão. Toque em Usar.', ''); atualizarUsar(); });
    q('.l-num').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); usar(); } });
    q('.l-usar').addEventListener('click', usar);
    q('.l-tirar').addEventListener('click', function () { q('.l-foto').click(); });
    q('.l-foto').addEventListener('change', function () { lerFoto(this.files && this.files[0]); this.value = ''; });
    q('.l-luz').addEventListener('click', function () {
      var on = this.getAttribute('aria-pressed') !== 'true', b = this;
      if (tela.trilha) tela.trilha.applyConstraints({ advanced: [{ torch: on }] }).then(function () { b.setAttribute('aria-pressed', String(on)); }).catch(function () {});
    });
    var motorOk = iniciarMotor().catch(function (e) {
      if (!tela) return;
      tela.rodando = false;
      estado(e && e.message === 'sem-arquivos' ? textoSemLeitor() : 'Este celular não conseguiu abrir o leitor. Digite o número no campo.', 'err');
    });
    iniciarCamera().then(function () {
      if (!tela) return;
      motorOk.then(function () { if (tela && tela.rodando) { estado(motor ? 'Lendo…' : 'Preparando o leitor…', ''); laco(); } });
      if (!motor) estado('Preparando o leitor…', '');
    }).catch(function (e) {
      if (!tela) return;
      tela.rodando = false;
      q('.l-tirar').hidden = false;
      estado(e && e.name === 'NotAllowedError' ? 'A câmera está bloqueada para este app. Libere nas configurações do celular ou toque em Tirar foto.'
        : 'Não deu para abrir a câmera aqui. Toque em Tirar foto.', 'err');
    });
  }
  function fechar(semVoltar) {
    if (!tela) return;
    var t = tela;
    tela = null; t.rodando = false;
    if (t.stream) t.stream.getTracks().forEach(function (x) { x.stop(); });
    window.removeEventListener('resize', posicionarMira);
    if (t.fotoUrl) URL.revokeObjectURL(t.fotoUrl);
    t.el.remove();
    if (t.historia && !semVoltar && history.state && history.state.leitor) { try { history.back(); } catch (e) { /* nada */ } }
    desligarDepois();
  }
  function usar() {
    if (!tela) return;
    var v = normalizarCodigo(q('.l-num').value), modo = tela.modo;
    if (!v) return;
    fechar();
    if (A.Pesagem && A.Pesagem.usarNumero) A.Pesagem.usarNumero(modo, v, 'camera');
  }
  window.addEventListener('popstate', function () { if (tela) fechar(true); });

  /* ---------- bastão (Bluetooth como teclado) e teclado do app para o peso ---------- */
  var CAMPOS_PESAGEM = ['pz-lote', 'pz-raca', 'pz-brinco', 'pz-anca', 'pz-obs', 'pz-peso'];
  var rajada = new Rajada(), guardado = null, timerRajada = null;
  function noCampoDaPesagem(el) {
    return !el || el === document.body || CAMPOS_PESAGEM.indexOf(el.id) >= 0 || (el.tagName === 'BUTTON' && !!el.closest && !!el.closest('#painel-pesagem'));
  }
  function desfazerDigitado() {
    if (!guardado || !guardado.el || !('value' in guardado.el) || guardado.el.tagName === 'BUTTON') return;
    guardado.el.value = guardado.valor;
    guardado.el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function leuBastao(cod) {
    desfazerDigitado(); guardado = null;
    cod = normalizarCodigo(cod);
    if (!cod || !A.Pesagem || !A.Pesagem.usarNumero) return;
    A.Pesagem.usarNumero('brinco', cod, 'bastao');
    mostrarTeclado(true);
  }
  window.addEventListener('keydown', function (ev) {
    if (tela || ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing) return;
    if (A.est && A.est.aba && A.est.aba !== 'pesagem') return;
    var el = document.activeElement;
    if (!noCampoDaPesagem(el)) return;
    var t = performance.now();
    if (ev.key === 'Enter' || ev.key === 'Tab') {
      clearTimeout(timerRajada);
      var cod = rajada.fim(t);
      if (cod) { ev.preventDefault(); ev.stopPropagation(); leuBastao(cod); }
      return;
    }
    if (!ev.key || ev.key.length !== 1) return;
    if (rajada.tecla(ev.key, t)) guardado = { el: el, valor: el && 'value' in el ? el.value : '' };
    clearTimeout(timerRajada);
    timerRajada = setTimeout(function () { var c = rajada.semEnter(performance.now()); if (c) leuBastao(c); }, BASTAO.fimSemEnter + 20);
  }, true);

  function mostrarTeclado(sim) {
    var tc = $('pz-teclado'), p = $('pz-peso');
    if (!tc || !p) return;
    tc.hidden = !sim;
    // com o teclado do app aberto, o do celular não precisa aparecer (o bastão continua digitando normalmente)
    p.setAttribute('inputmode', sim ? 'none' : 'decimal');
  }
  function teclaDoApp(k) {
    var p = $('pz-peso'), v = p.value, a = p.selectionStart == null ? v.length : p.selectionStart, b = p.selectionEnd == null ? v.length : p.selectionEnd;
    if (k === 'apagar') { if (a === b && a > 0) a--; p.value = v.slice(0, a) + v.slice(b); }
    else { p.value = v.slice(0, a) + k + v.slice(b); a++; }
    try { p.setSelectionRange(a, a); } catch (e) { /* campo sem seleção */ }
    p.dispatchEvent(new Event('input', { bubbles: true }));
  }

  A.ouvir('iniciar', function () {
    var pode = podeGuardar;
    document.querySelectorAll('[data-ler]').forEach(function (b) {
      b.hidden = !pode;
      b.addEventListener('click', function () { abrir(b.getAttribute('data-ler') === 'anca' ? 'anca' : 'brinco'); });
    });
    var tc = $('pz-teclado');
    if (tc) {
      // o toque no teclado do app não tira o cursor do peso
      tc.addEventListener('mousedown', function (ev) { if (ev.target.closest('button')) ev.preventDefault(); });
      tc.addEventListener('click', function (ev) {
        var b = ev.target.closest('button');
        if (!b) return;
        if (b.id === 'pz-tec-fechar') { mostrarTeclado(false); return; }
        if (b.hasAttribute('data-tec')) { teclaDoApp(b.getAttribute('data-tec')); try { $('pz-peso').focus({ preventScroll: true }); } catch (e) { $('pz-peso').focus(); } }
      });
    }
    // baixa o leitor uma vez, com calma, para estar no celular quando for usado no curral (sem internet)
    if (pode && navigator.onLine !== false && !(navigator.connection && navigator.connection.saveData)) {
      setTimeout(function () { baixarTudo().catch(function () { /* tenta de novo quando voltar a internet */ }); }, 4000);
    }
    window.addEventListener('online', function () { if (pode && !completo) setTimeout(function () { baixarTudo().catch(function () {}); }, 3000); });
  });

  A.Leitor = { abrir: abrir, fechar: fechar, baixarTudo: baixarTudo, iniciarMotor: iniciarMotor, processar: processar, mostrarTeclado: mostrarTeclado,
    estado: function () { return tela ? { modo: tela.modo, lidos: tela.lidos, valor: q('.l-num').value, resultado: tela.votos.resultado() } : null; } };
})(this);
