/* 주간보고 AI 제안받기 (참고용).
 * 줄 오른쪽의 [AI] 단추를 눌렀을 때만 글을 보낸다. 제안은 작성 칸 밖의 목록에만 있고, 고른 것만 사람이 친 것처럼 글에 들어간다.
 * 그래서 고르지 않은 제안은 저장, 엑셀, 다른 분의 화면에 남지 않는다. */
(function () {
  'use strict';
  const HEAD = /^\s*[□■◇◆☐▣]/;
  const BULLET = /^\s*(?:(?:[-–·•ㆍ○●*▶>]|\d+[.)]|\(\d+\)|[①-⑮])\s*|[ㅇㄴ]\s+)?/;
  const WAIT_MS = 20000; // 답이 이보다 늦으면 기다리지 않는다
  let box = null; let live = null; let cur = null;
  const isTouch = () => window.innerWidth <= 900;
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  function mount() {
    if (box && box.isConnected) return;
    box = el('div', 'wr-ai'); box.id = 'wr-ai'; box.hidden = true;
    box.addEventListener('mousedown', (ev) => ev.preventDefault()); // 작성 칸의 커서를 지킨다
    live = el('div', 'wr-ai-live'); live.setAttribute('aria-live', 'polite');
    document.body.append(box, live);
  }
  function close() {
    if (cur) { cur.ta.removeAttribute('aria-activedescendant'); cur.ta.removeAttribute('aria-controls'); }
    cur = null; // 기다리던 답도 버린다
    if (box) { box.hidden = true; box.replaceChildren(); }
    if (live) live.textContent = '';
  }
  const again = () => { if (cur) cur.place(); };
  window.addEventListener('scroll', again, true); window.addEventListener('resize', again);
  if (window.visualViewport) ['resize', 'scroll'].forEach((n) => window.visualViewport.addEventListener(n, again));
  const WHY = { AI_BUDGET_EXCEEDED: '이번 달 AI 제안 한도를 다 썼습니다. 직접 써 주세요.', RATE_LIMITED: '요청이 많습니다. 1분쯤 뒤에 다시 눌러 주세요.' };

  /** opt.ask({lineNo, now}): 제안 목록을 받아 온다. opt.lineEl(i), opt.bar(), opt.scroll(dy): 자리 잡기 */
  function attach(ta, opt) {
    mount();
    if (cur && !cur.ta.isConnected) close();
    let composing = false; let waiting = null; let doneAt = 0;
    const lineAt = (i) => {
      const L = ta.value.split('\n'); if (i < 0 || i >= L.length) return null;
      const s = L.slice(0, i).reduce((a, l) => a + l.length + 1, 0);
      return { from: s + L[i].match(BULLET)[0].length, to: s + L[i].length, text: L[i] };
    };
    const caretLine = () => ta.value.slice(0, ta.selectionStart).split('\n').length - 1;
    const mine = () => cur && cur.ta === ta;

    async function open(i) {
      const l = lineAt(i); if (!l || HEAD.test(l.text) || ta.disabled) return;
      if (mine() && cur.line === i && !cur.items) return; // 이미 묻는 중
      close();
      if (document.activeElement !== ta || caretLine() !== i) { ta.focus({ preventScroll: true }); ta.setSelectionRange(l.to, l.to); }
      const me = { ta, line: i, text: l.text, items: null, msg: 'AI가 제안을 만들고 있습니다.', on: -1, place }; cur = me; draw();
      let items = []; let msg = '';
      let late = 0;
      try {
        items = await Promise.race([opt.ask({ lineNo: i, now: ta.value }), new Promise((_, no) => { late = setTimeout(() => no(new Error('시간 초과')), window.WRAI.waitMs || WAIT_MS); })]); if (!items.length) msg = '지난 글에서 이 줄에 이어 쓸 내용을 찾지 못했습니다.'; } catch (e) { msg = WHY[e && e.code] || '제안을 받지 못했습니다. 쓰던 글은 그대로 있습니다.'; }
      clearTimeout(late);
      if (cur !== me) return; // 그사이 더 썼거나 닫았다
      me.items = items; me.msg = msg; draw();
    }
    function draw() {
      box.className = 'wr-ai' + (isTouch() ? ' is-touch' : '');
      const n = cur.items ? cur.items.length : 0; const kids = [el('div', 'wr-ai-h', 'AI 제안 · 참고용')];
      if (cur.msg) kids.push(el('div', 'wr-ai-m', cur.msg));
      if (n) {
        const list = el('div'); list.setAttribute('role', 'listbox'); list.id = 'wr-ai-l'; list.setAttribute('aria-label', 'AI 제안 (참고용)');
        cur.items.forEach((it, i) => {
          const b = el('button', 'wr-ai-i', it); const why = cur.items.why && cur.items.why[i]; if (why) b.append(el('span', 'wr-ai-w', why)); b.type = 'button'; b.tabIndex = -1; b.id = 'wr-ai-' + i; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', String(i === cur.on));
          b.addEventListener('click', () => take(it)); list.append(b);
        });
        kids.push(list, el('div', 'wr-ai-f', '고른 문장이 이 줄을 대신합니다. 사실과 맞는지 확인해 주세요.')); ta.setAttribute('aria-controls', 'wr-ai-l');
      }
      box.replaceChildren(...kids); box.hidden = false;
      if (cur.on >= 0) ta.setAttribute('aria-activedescendant', 'wr-ai-' + cur.on); else ta.removeAttribute('aria-activedescendant');
      const say = cur.msg || `제안 ${n}개. 아래 화살표로 고르고 Enter로 넣습니다.`; if (live.textContent !== say) live.textContent = say;
      box.style.maxHeight = ''; place();
      const sp = isTouch() && opt.lineEl(cur.line); // 휴대폰: 목록이 쓰는 줄을 가리면 그만큼 올린다
      if (sp) { const dy = sp.getBoundingClientRect().bottom + 6 - box.getBoundingClientRect().top; if (dy > 0) opt.scroll(dy);
        const over = sp.getBoundingClientRect().bottom + 6 - box.getBoundingClientRect().top; if (over > 0) { box.style.maxHeight = Math.max(140, box.offsetHeight - over) + 'px'; place(); } } // 더 올릴 수 없으면 목록 안에서 넘긴다
    }
    function place() {
      if (!ta.isConnected) { close(); return; }
      if (isTouch()) {
        const vv = window.visualViewport; const vb = vv ? vv.offsetTop + vv.height : window.innerHeight; const bar = opt.bar(); const bt = bar ? bar.getBoundingClientRect().top : 0;
        box.style.left = '0px'; box.style.top = Math.max(0, Math.min(vb, bt > 0 ? bt : vb) - box.offsetHeight) + 'px'; return;
      }
      const sp = opt.lineEl(cur.line); if (!sp) { close(); return; }
      const r = sp.getBoundingClientRect(); const t = ta.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) { box.style.top = '-9999px'; return; }
      box.style.left = Math.max(8, Math.min(t.left + 24, window.innerWidth - box.offsetWidth - 8)) + 'px';
      const h = box.offsetHeight;
      box.style.top = (r.bottom + 4 + h > window.innerHeight - 8 && r.top - h - 4 > 0 ? r.top - h - 4 : r.bottom + 4) + 'px';
    }
    /** 고른 순간의 줄이 제안을 받은 줄과 같을 때만 바꾼다 */
    function commit(it) {
      const c = cur; waiting = null; doneAt = Date.now(); close();
      const l = c && c.ta === ta && document.activeElement === ta ? lineAt(c.line) : null;
      if (!l || l.text !== c.text) return;
      ta.setSelectionRange(l.from, l.to);
      let ok = false;
      try { ok = document.execCommand('insertText', false, it); } catch (_) { /* 아래에서 넣는다 */ }
      if (!ok) { ta.setRangeText(it, l.from, l.to, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })); }
    }
    function take(it) {
      if (!composing) { commit(it); return; }
      waiting = it; // 한글 조합이 끝난 다음에 넣는다
      setTimeout(() => { if (waiting === it && composing) { ta.blur(); ta.focus({ preventScroll: true }); } }, 160);
    }
    ta.addEventListener('compositionstart', () => { composing = true; });
    ta.addEventListener('compositionend', () => { composing = false; if (waiting) { const it = waiting; setTimeout(() => { if (waiting === it) commit(it); }, 0); } });
    ta.addEventListener('input', () => { if (!waiting && mine() && (lineAt(cur.line) || {}).text !== cur.text) close(); });
    ta.addEventListener('keydown', (ev) => {
      const go = ['Enter', 'Tab'].includes(ev.key) || ['Enter', 'Tab'].includes(ev.code);
      if (go && (waiting || (doneAt && Date.now() - doneAt < 250))) { ev.preventDefault(); return; } // 조합을 끝낸 키가 한 번 더 온다
      if (!mine()) return;
      if (go && !ev.shiftKey && cur.on >= 0) { ev.preventDefault(); if (!ev.repeat) take(cur.items[cur.on]); return; }
      if (cur.items && cur.items.length && !ev.isComposing && (ev.key === 'ArrowDown' || (ev.key === 'ArrowUp' && cur.on >= 0))) {
        ev.preventDefault(); const n = cur.items.length; cur.on = ev.key === 'ArrowDown' ? Math.min(cur.on + 1, n - 1) : cur.on - 1; draw(); return;
      }
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); return; }
      if (['Enter', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(ev.key)) close();
    });
    ta.addEventListener('mousedown', () => { if (mine()) close(); });
    ta.addEventListener('blur', () => { if (!waiting && mine()) setTimeout(() => { if (mine() && document.activeElement !== ta) close(); }, 0); });
    return {
      open, can: (i) => { const l = lineAt(i); return !!l && !HEAD.test(l.text); },
      /** 다른 분의 글이 들어온 뒤: 커서가 있는 줄이 그대로면 따라가고, 아니면 닫는다 */
      sync() { try { follow(); } catch (_) { close(); } }, // 여기서 난 오류가 글 합치기와 저장을 막지 않게 한다
    };
    function follow() { if (!mine()) return; const i = caretLine(); if ((lineAt(i) || {}).text === cur.text) { cur.line = i; place(); } else if ((lineAt(cur.line) || {}).text !== cur.text && !waiting) close(); }
  }
  window.WRAI = { attach, close };
})();
