/* Pagamentos detectados nas notificações (só dentro do app Android) e padrões de lançamento. */
(function () {
  var B = function () { return window.GFPayments && window.GFPayments.rules ? window.GFPayments : null; };
  var dlg = null, mode = null;

  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function money(c) { return 'R$ ' + (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function rules() { try { var r = JSON.parse(B().rules() || '[]'); return Array.isArray(r) ? r : []; } catch (e) { return []; } }
  function saveRules(list) { B().setRules(JSON.stringify(list)); }
  function findRule(item, list) {
    var text = norm(item.description), best = null;
    (list || rules()).forEach(function (r) {
      var m = norm(r.match);
      if (m && text.indexOf(m) >= 0 && (r.kind === 'any' || r.kind === item.kind) && (!best || m.length > norm(best.match).length)) best = r;
    });
    return best;
  }

  var categories = null;
  function loadCategories() {
    return fetch('/api/finance', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (f) {
      if (!f) return categories || [];
      var set = {};
      (f.categories || []).forEach(function (c) { if (c.group) set[c.subgroup ? c.group + ' › ' + c.subgroup : c.group] = 1; if (c.group) set[c.group] = 1; });
      (f.transactions || []).forEach(function (t) { if (t.category) { set[t.category] = 1; set[t.category.split('›')[0].trim()] = 1; } });
      categories = Object.keys(set).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
      return categories;
    }).catch(function () { return categories || []; });
  }

  // ---------- janela no padrão do sistema ----------
  function open(kind) {
    if (!dlg) {
      dlg = el('dialog', 'app-dialog modal-motion gf-pay');
      dlg.style.outline = 'none'; dlg.tabIndex = -1;
      dlg.addEventListener('cancel', function (e) { e.preventDefault(); if (dlg && dlg.__cancel) dlg.__cancel(); });
      document.body.appendChild(dlg); dlg.showModal(); dlg.focus();
    }
    mode = kind; dlg.replaceChildren(); dlg.__cancel = null;
    return dlg;
  }
  function close() {
    if (!dlg) return; var x = dlg; dlg = null; mode = null; x.classList.add('modal-leaving');
    var done = function () { try { x.close(); } catch (e) {} x.remove(); };
    x.addEventListener('animationend', done, { once: true }); setTimeout(done, 260);
  }
  function title(d, t) { var h = el('h2', null, t); d.appendChild(h); }
  function muted(d, t) { var p = el('p', null, t); p.style.cssText = 'white-space:pre-line;color:var(--muted);margin:8px 0 0'; d.appendChild(p); return p; }
  function field(form, label, input) { var l = el('label'); l.appendChild(el('span', null, label)); l.appendChild(input); form.appendChild(l); return input; }
  function input(value, max) { var i = el('input'); i.type = 'text'; i.maxLength = max || 120; i.value = value || ''; return i; }
  function select(opts, value) {
    var s = el('select');
    opts.forEach(function (o) { var op = el('option', null, o[1]); op.value = o[0]; s.appendChild(op); });
    if (value != null && opts.some(function (o) { return o[0] === value; })) s.value = value;
    return s;
  }
  // ---------- campo Categoria com a opção de criar uma nova ----------
  var NEW = '__nova__';
  function categoryField(form, value, alive) {
    var sel = field(form, 'Categoria', categorySelect(categories || [], value));
    var name = field(form, 'Nome da nova categoria', input('', 60)), box = name.parentNode;
    name.placeholder = 'Ex.: Farmácia';
    function sync(focus) { box.hidden = sel.value !== NEW; box.style.display = box.hidden ? 'none' : ''; if (focus && !box.hidden) setTimeout(function () { name.focus(); }, 300); }
    function bind() { sel.onchange = function () { sync(true); }; sync(false); }
    bind();
    loadCategories().then(function (list) {
      if (!alive()) return;
      var n = categorySelect(list, sel.value); sel.replaceWith(n); sel = n; bind();
    });
    return {
      get: function () { return sel.value; },
      set: function (v) { if (!v || [].some.call(sel.options, function (o) { return o.value === v; })) sel.value = v || ''; sync(false); },
      // Cria a categoria, se for o caso, e responde o nome para gravar no lançamento.
      resolve: function () {
        if (sel.value !== NEW) return Promise.resolve(sel.value);
        var v = name.value.trim().replace(/\s+/g, ' ');
        if (!v || v.indexOf('›') >= 0) { name.focus(); return Promise.reject(new Error(v ? 'Não use “›” no nome da categoria.' : 'Escreva o nome da nova categoria.')); }
        var same = (categories || []).filter(function (c) { return norm(c) === norm(v); })[0];
        if (same) return Promise.resolve(same);
        return fetch('/api/categories', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ group: v, subgroup: '' }) })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
            if (!r.ok) throw new Error(r.status === 401 ? 'Entre na sua conta e tente de novo.' : j.error || 'Não foi possível criar a categoria.');
            categories = (categories || []).concat(v).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
            return v;
          }); });
      },
    };
  }
  function categorySelect(list, value) {
    var opts = [['', 'Sem categoria'], [NEW, '+ Criar categoria']];
    list.forEach(function (c) { opts.push([c, c.indexOf('›') > 0 ? '   ' + c.split('›')[1].trim() + '  (' + c.split('›')[0].trim() + ')' : c]); });
    if (value && value !== NEW && list.indexOf(value) < 0) opts.push([value, value]);
    return select(opts, value || '');
  }
  function walletSelect(v) { return select([['cash', 'Dinheiro'], ['meal_allowance', 'Vale-alimentação']], v || 'cash'); }
  function check(form, label, checked) {
    var l = el('label', 'check-field'), c = el('input'); c.type = 'checkbox'; c.checked = !!checked;
    l.appendChild(c); l.appendChild(el('span', null, label)); form.appendChild(l); return c;
  }
  function actions(d, list) {
    var a = el('div', 'form-actions'); a.style.marginTop = '20px';
    list.forEach(function (b) {
      var x = el('button', 'header-button' + (b.main ? ' button-main' : ''), b.label); x.type = b.main ? 'submit' : 'button';
      if (!b.main) x.onclick = b.run; a.appendChild(x);
    });
    d.appendChild(a); return a;
  }
  function formIn(d) { var f = el('form', 'app-form'); f.style.marginTop = '16px'; f.noValidate = true; d.appendChild(f); return f; }
  function errorIn(form) { var p = el('p', 'form-error'); p.setAttribute('role', 'alert'); p.hidden = true; form.appendChild(p); return p; }
  function upsert(rule, oldMatch, oldKind) {
    var list = rules().filter(function (r) {
      return !(norm(r.match) === norm(oldMatch != null ? oldMatch : rule.match) && r.kind === (oldKind || rule.kind));
    });
    list = list.filter(function (r) { return !(norm(r.match) === norm(rule.match) && r.kind === rule.kind); });
    list.push(rule); saveRules(list);
  }

  // ---------- pagamento detectado ----------
  function show(item, count) {
    if (mode === 'rules' || mode === 'rule' || mode === 'me') return 'busy';
    // Comprovante com o nome do dono cadastrado: já define entrada ou saída.
    if (item.to && item.from && !!item.toIsOwner !== !!item.fromIsOwner) {
      item.kind = item.toIsOwner ? 'income' : 'expense';
      item.description = item.toIsOwner ? item.from : item.to;
    }
    var rule = findRule(item), income = item.kind === 'income';
    var d = open('pay');
    d.dataset.id = item.id;
    title(d, item.unsure ? 'Aviso com valor' : income ? 'Recebimento detectado' : 'Pagamento detectado');
    var when = new Date(item.at);
    var info = (income ? '+' : '−') + money(item.cents) + ' · ' + when.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
      + ' às ' + when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + (item.app ? ' · ' + item.app : '');
    if (item.unsure) { var warn = muted(d, 'Confira: o aviso tem um valor, mas não tenho certeza se é um pagamento.'); warn.style.color = 'var(--ink)'; }
    if (item.note) { var nt = muted(d, '“' + item.note.replace(/\s*\n\s*/g, ' — ') + '”'); nt.style.fontSize = '.9em'; }
    muted(d, info + (count > 1 ? '\n' + (count - 1) + (count === 2 ? ' outro aguardando' : ' outros aguardando') : ''));
    var f = formIn(d);
    var both = !!(item.to && item.from);
    var kindOpts = both && !item.toIsOwner && !item.fromIsOwner
      ? [['expense', 'Saída: paguei (sou ' + item.from + ')'], ['income', 'Entrada: recebi (sou ' + item.to + ')']]
      : [['expense', 'Saída'], ['income', 'Entrada']];
    var kindSel = field(f, 'Tipo', select(kindOpts, item.kind));
    var orig = field(f, 'Origem', input(rule && rule.origin ? rule.origin : item.description));
    var desc = field(f, 'Descrição', input(item.memo || ''));
    // Comprovante: ao trocar o tipo, a origem passa a ser a outra pessoa (e a categoria dela, se cadastrada).
    kindSel.onchange = function () {
      var inc = kindSel.value === 'income';
      if (!item.unsure) d.querySelector('h2').textContent = inc ? 'Recebimento detectado' : 'Pagamento detectado';
      [].forEach.call(d.querySelectorAll('p'), function (x) { if (/^[+−]R\$/.test(x.textContent)) x.textContent = (inc ? '+' : '−') + x.textContent.slice(1); });
      if (!both) return;
      var other = kindSel.value === 'income' ? item.from : item.to;
      var r2 = findRule({ description: other, kind: kindSel.value });
      orig.value = r2 && r2.origin ? r2.origin : other;
      if (cat.get() !== NEW) cat.set(r2 && r2.category ? r2.category : '');
      rule = r2;
    };
    desc.placeholder = 'O que foi? Ex.: almoço, aluguel';
    var cat = categoryField(f, rule ? rule.category : '', function () { return mode === 'pay' && d.dataset.id === item.id; });
    var wal = field(f, 'Carteira', walletSelect(rule ? rule.source : 'cash'));
    var err = errorIn(f);
    d.__cancel = function () { close(); B().later(); };
    var a = actions(f, [{ label: 'Ignorar', run: function () { close(); B().ignore(item.id); } }, { label: 'Lançar', main: true }]);
    var busy = false;
    f.onsubmit = function (e) {
      e.preventDefault(); if (busy) return;
      var description = desc.value.trim().replace(/\s+/g, ' ');
      var origin = orig.value.trim().replace(/\s+/g, ' ');
      if (!description) { err.textContent = 'Escreva a descrição.'; err.hidden = false; desc.focus(); return; }
      busy = true; a.querySelectorAll('button').forEach(function (b) { b.disabled = true; }); err.hidden = true;
      var category = '';
      cat.resolve().then(function (c) {
        category = c;
        return fetch('/api/transactions', {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind: kindSel.value, description: description, origin: origin, date: item.date, amount: item.cents / 100, fixed: false, category: category, source: wal.value }),
        });
      }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return [r.status, j]; }); })
        .then(function (res) {
          if (res[0] === 201 || res[0] === 200) {
            if (both && !item.toIsOwner && !item.fromIsOwner && B().learnOwner) B().learnOwner(kindSel.value === 'income' ? item.to : item.from);
            var raw = both ? (kindSel.value === 'income' ? item.from : item.to) : item.description;
            // Origem nova com categoria escolhida: guarda sozinho (não mexe nas já cadastradas nem em nomes genéricos).
            var generic = /^(pix (recebido|enviado)|transferencia (recebida|enviada)|pagamento( de boleto)?|compra no cartao|entrada)$/.test(norm(raw));
            if (!rule && category && !item.unsure && !generic) upsert({ match: rule ? rule.match : raw, kind: rule ? rule.kind : 'any', origin: origin || raw, category: category, source: wal.value });
            close(); B().done(item.id); return;
          }
          throw new Error(res[0] === 401 ? 'Entre na sua conta e tente de novo.' : (res[1] && res[1].error) || 'Não foi possível lançar.');
        })
        .catch(function (e) {
          busy = false; a.querySelectorAll('button').forEach(function (b) { b.disabled = false; });
          err.textContent = e instanceof TypeError ? 'Sem conexão. Tente de novo.' : e.message; err.hidden = false;
        });
    };
    return true;
  }

  // ---------- padrões de lançamento ----------
  function kindLabel(k) { return k === 'income' ? 'Entrada' : k === 'expense' ? 'Saída' : 'Entrada ou saída'; }
  function showRules() {
    var d = open('rules');
    title(d, 'Lançamento automático');
    var on = B().enabled();
    // --- chaves: de quais apps ler entradas e saídas
    var src = {};
    try { src = JSON.parse(B().sources ? B().sources() : '{}') || {}; } catch (e) { src = {}; }
    if (src.sources) {
      muted(d, 'Escolha de onde o app lê os avisos de pagamento. Ligar uma chave pede o acesso às notificações; com tudo desligado, ele para de ler.');
      var box2 = el('div', 'gf-sources');
      [['bank', 'Bancos', 'Qualquer banco: Nubank, Itaú, Inter, Caixa, Bradesco, Santander…'], ['wallet', 'Carteira digital', 'Pagamentos por aproximação (Carteira do Google)']].forEach(function (sr) {
        var row = el('div', 'gf-source'); row.appendChild(el('strong', null, sr[1]));
        var hint = el('span', null, sr[2]); hint.style.cssText = 'color:var(--muted);font-size:.9em;margin-top:-6px'; row.appendChild(hint);
        var sw = el('div', 'gf-source-switches');
        [['income', 'Entradas'], ['expense', 'Saídas']].forEach(function (k) {
          var l = el('label', 'gf-switch'), c = el('input'); c.type = 'checkbox'; c.setAttribute('role', 'switch');
          c.checked = !!((src.access || src.lost) && src.sources[sr[0]] && src.sources[sr[0]][k[0]]);
          c.setAttribute('aria-label', k[1] + ' de ' + sr[1]);
          c.onchange = function () { B().setSource(sr[0], k[0], c.checked); setTimeout(function () { if (mode === 'rules') showRules(); }, 400); };
          l.appendChild(c); l.appendChild(el('span', null, k[1])); sw.appendChild(l);
        });
        row.appendChild(sw); box2.appendChild(row);
      });
      if (src.lost && !src.access) {
        var lw = el('div'); lw.style.cssText = 'margin-top:14px;padding:12px;border:1px solid var(--line);border-radius:var(--radius);display:grid;gap:8px';
        lw.appendChild(el('strong', null, '⚠ Leitura pausada'));
        lw.appendChild(el('span', null, 'O Android tirou a permissão de ler as notificações. Suas escolhas continuam salvas; é só ativar de novo.')).style.fontSize = '.9em';
        var lb = el('button', 'header-button button-main', 'Ativar'); lb.type = 'button'; lb.style.justifySelf = 'start';
        lb.onclick = function () { close(); B().enable(); }; lw.appendChild(lb); d.appendChild(lw);
      }
      d.appendChild(box2);
    }
    var st = {};
    try { st = JSON.parse(B().status ? B().status() : '{}') || {}; } catch (e) { st = {}; }
    if (on && st.version && src.sources && (function () { var any = false; for (var k in src.sources) any = any || src.sources[k].income || src.sources[k].expense; return any; })()) {
      var box = el('div'); box.style.cssText = 'margin-top:14px;padding:12px;border:1px solid var(--line);border-radius:var(--radius);display:grid;gap:8px';
      var fmt = function (t) { var x = new Date(t); return x.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' às ' + x.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
      var off = 'running' in st ? !st.running : st.disconnectedAt && st.disconnectedAt > (st.connectedAt || 0);
      box.appendChild(el('strong', null, off ? '⚠ Leitura dos avisos parada' : '✓ Leitura dos avisos ligada'));
      var info = st.lastSeenAt ? 'Último aviso lido: ' + fmt(st.lastSeenAt) + (st.lastSeenApp ? ' (' + st.lastSeenApp + ')' : '') : 'Nenhum aviso lido ainda.';
      var ip = el('span', null, info + ' · versão ' + st.version); ip.style.cssText = 'color:var(--muted);font-size:.9em'; box.appendChild(ip);
      if (st.lastPayAt) {
        var lp = el('span', null, 'Último aviso com valor: ' + fmt(st.lastPayAt) + (st.lastPayApp ? ' (' + st.lastPayApp + ')' : '') + ' · ' + st.lastPayWhat);
        lp.style.cssText = 'color:var(--muted);font-size:.9em'; box.appendChild(lp);
      }
      if (off && 'running' in st) {
        box.appendChild(el('span', null, 'Desative e ative de novo o Gestor Financeiro na tela de acesso às notificações.')).style.fontSize = '.9em';
        var rb = el('button', 'header-button button-main', 'Religar'); rb.type = 'button'; rb.style.justifySelf = 'start';
        rb.onclick = function () { close(); B().enable(); }; box.appendChild(rb);
      }
      if (!st.battery) {
        var bt = el('span', null, 'A economia de bateria pode parar a leitura com o app fechado.'); bt.style.fontSize = '.9em'; box.appendChild(bt);
        var bb = el('button', 'header-button button-main', 'Liberar bateria'); bb.type = 'button'; bb.style.justifySelf = 'start';
        bb.onclick = function () { close(); B().battery(); }; box.appendChild(bb);
      }
      d.appendChild(box);
    }
    if (!on && !src.sources) {
      var warn = el('div'); warn.style.cssText = 'margin-top:14px;padding:12px;border:1px solid var(--line);border-radius:var(--radius);display:flex;gap:12px;align-items:center;justify-content:space-between';
      warn.appendChild(el('span', null, 'A leitura das notificações está desligada.'));
      var en = el('button', 'header-button button-main', 'Ativar'); en.type = 'button'; en.onclick = function () { close(); B().enable(); };
      warn.appendChild(en); d.appendChild(warn);
    }
    var oh = el('h3', null, 'Origens'); oh.style.cssText = 'margin:20px 0 0;font-size:1rem'; d.appendChild(oh);
    muted(d, 'Cadastre empresas ou pessoas. Quando um pagamento detectado vier de uma delas, a origem e a categoria já vêm preenchidas; você só escreve a descrição.');
    var list = rules().sort(function (a, b) { return norm(a.match).localeCompare(norm(b.match)); });
    if (!list.length) {
      muted(d, 'Nenhuma origem cadastrada. Toque em “Nova origem” ou escolha uma categoria ao lançar um pagamento detectado: o app guarda para a próxima vez.').style.marginTop = '16px';
    } else {
      var ul = el('ul', 'category-picker-options'); ul.style.cssText = 'list-style:none;padding:0;margin:16px 0 0;max-height:50vh;overflow:auto';
      list.forEach(function (r) {
        var li = el('li'), b = el('button'); b.type = 'button'; b.style.cssText = 'flex-direction:column;align-items:flex-start;gap:2px';
        b.appendChild(el('strong', null, r.origin || r.match));
        var sub = el('span', null, (r.category || 'Sem categoria') + (r.origin && norm(r.origin) !== norm(r.match) ? ' · aviso com “' + r.match + '”' : '') + (r.kind !== 'any' ? ' · só ' + kindLabel(r.kind).toLowerCase() : ''));
        sub.style.cssText = 'color:var(--muted);font-weight:400;font-size:.9em';
        b.appendChild(sub); b.onclick = function () { editRule(r); }; li.appendChild(b); ul.appendChild(li);
      });
      d.appendChild(ul);
    }
    var missed = [];
    try { missed = JSON.parse(B().missed ? B().missed() : '[]') || []; } catch (e) { missed = []; }
    if (missed.length) {
      var h = el('h3', null, 'Avisos com valor não lançados'); h.style.cssText = 'margin:20px 0 0;font-size:1rem';
      d.appendChild(h);
      muted(d, 'O app viu um valor nesses avisos, mas não entendeu como pagamento. Toque para lançar.').style.fontSize = '.9em';
      var mu = el('ul', 'category-picker-options'); mu.style.cssText = 'list-style:none;padding:0;margin:10px 0 0;max-height:35vh;overflow:auto';
      missed.slice().reverse().forEach(function (m, k) {
        var idx = missed.length - 1 - k, li = el('li'), b = el('button'); b.type = 'button';
        b.style.cssText = 'flex-direction:column;align-items:flex-start;gap:2px';
        var when = new Date(m.at);
        b.appendChild(el('strong', null, (m.app || 'Aviso') + ' · ' + when.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ' + when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })));
        var sub = el('span', null, String(m.text || '').replace(/\s*\n\s*/g, ' — '));
        sub.style.cssText = 'color:var(--muted);font-weight:400;font-size:.9em';
        b.appendChild(sub);
        b.onclick = function () { close(); B().launchMissed(idx); };
        li.appendChild(b); mu.appendChild(li);
      });
      d.appendChild(mu);
      var clr = el('button', 'text-button', 'Limpar avisos'); clr.type = 'button'; clr.style.marginTop = '8px';
      clr.onclick = function () { B().clearMissed(); showRules(); };
      d.appendChild(clr);
    }
    d.__cancel = close;
    var a = el('div', 'form-actions'); a.style.marginTop = '20px';
    var c = el('button', 'header-button', 'Fechar'); c.type = 'button'; c.onclick = close;
    var n = el('button', 'header-button button-main', 'Nova origem'); n.type = 'button'; n.onclick = function () { editRule(null); };
    a.appendChild(c); a.appendChild(n); d.appendChild(a);
  }
  function editRule(r) {
    var d = open('rule');
    title(d, r ? 'Editar origem' : 'Nova origem');
    var f = formIn(d);
    var orig = field(f, 'Origem', input(r ? (r.origin || r.match) : ''));
    orig.placeholder = 'Ex.: Mercado Bom Preço, Daniele';
    var match = field(f, 'Nome que aparece no aviso do banco', input(r ? r.match : '', 80));
    match.placeholder = 'Se ficar vazio, usa a origem';
    var kind = field(f, 'Vale para', select([['any', 'Entradas e saídas'], ['income', 'Só entradas'], ['expense', 'Só saídas']], r ? r.kind : 'any'));
    var cat = categoryField(f, r ? r.category : '', function () { return mode === 'rule' && f.isConnected; });
    var wal = field(f, 'Carteira', walletSelect(r ? r.source : 'cash'));
    var err = errorIn(f);
    d.__cancel = showRules;
    var btns = [{ label: 'Cancelar', run: showRules }, { label: 'Salvar', main: true }];
    if (r) btns.unshift({ label: 'Excluir', run: function () {
      saveRules(rules().filter(function (x) { return !(norm(x.match) === norm(r.match) && x.kind === r.kind); })); showRules();
    } });
    var a = actions(f, btns);
    if (r) a.firstChild.style.marginRight = 'auto';
    var busy = false;
    f.onsubmit = function (e) {
      e.preventDefault();
      var o = orig.value.trim().replace(/\s+/g, ' '), m = match.value.trim().replace(/\s+/g, ' ') || o;
      if (!o) { err.textContent = 'Informe a origem.'; err.hidden = false; orig.focus(); return; }
      if (busy) return; busy = true; err.hidden = true;
      cat.resolve().then(function (category) {
        if (!f.isConnected) return;
        upsert({ match: m, kind: kind.value, origin: o, category: category, source: wal.value }, r ? r.match : null, r ? r.kind : null);
        showRules();
      }).catch(function (x) { busy = false; err.textContent = x instanceof TypeError ? 'Sem conexão. Tente de novo.' : x.message; err.hidden = false; });
    };
  }

  // ---------- meu nome (para saber se o Pix do comprovante foi recebido ou enviado) ----------
  function showMe() {
    var names = [];
    try { names = JSON.parse(B().owners() || '[]') || []; } catch (e) { names = []; }
    // O nome mais completo fica no primeiro campo.
    names.sort(function (a, b) { return b.split(/\s+/).length - a.split(/\s+/).length; });
    var d = open('me');
    title(d, 'Meu nome');
    muted(d, 'O app usa seu nome para saber, no comprovante, se você recebeu (entrada) ou pagou (saída).');
    var f = formIn(d);
    var full = field(f, 'Nome completo', input(names[0] || '', 80));
    full.placeholder = 'Como aparece no banco';
    var others = field(f, 'Outras formas do seu nome (opcional)', input(names.slice(1).join(', '), 300));
    others.placeholder = 'Separe por vírgula';
    var err = errorIn(f);
    d.__cancel = close;
    actions(f, [{ label: 'Cancelar', run: close }, { label: 'Salvar', main: true }]);
    f.onsubmit = function (e) {
      e.preventDefault();
      var n = full.value.trim().replace(/\s+/g, ' ');
      if (n.split(' ').length < 2) { err.textContent = 'Informe nome e sobrenome.'; err.hidden = false; full.focus(); return; }
      var list = [n].concat(others.value.split(',').map(function (x) { return x.trim().replace(/\s+/g, ' '); }).filter(Boolean));
      if (B().setOwners(JSON.stringify(list)) === false) { err.textContent = 'Não foi possível salvar.'; err.hidden = false; return; }
      close();
    };
  }

  // Botão no menu ⋯ (só no app Android).
  function addMenu() {
    if (!B()) return;
    var m = document.querySelector('.header-menu-actions');
    if (!m || m.querySelector('.gf-auto-btn')) return;
    var b = el('button', 'header-button gf-auto-btn', 'Lançamento automático'); b.type = 'button';
    b.onclick = function () { var det = b.closest('details'); if (det) det.removeAttribute('open'); showRules(); };
    m.appendChild(b);
    if (!B().owners) return; // versão antiga do app
    var me = el('button', 'header-button gf-me-btn', 'Meu nome'); me.type = 'button';
    me.onclick = function () { var det = me.closest('details'); if (det) det.removeAttribute('open'); showMe(); };
    m.appendChild(me);
  }
  new MutationObserver(addMenu).observe(document.documentElement, { childList: true, subtree: true });

  window.gfPay = { show: function (item, count) { try { return show(item, count); } catch (e) { return false; } }, rules: function () { showRules(); }, refresh: function () { if (mode === 'rules') showRules(); }, find: findRule };
})();
