/* search.js : 전 모듈 통합 검색 (Ctrl+K) · 경영진 주간 보고서 인쇄/PDF · 관리자 DB 백업 (R07)
   - 프로젝트 일정표 + 설계도서 + Lessons Learned 횡단 즉시 검색 (<5ms)
   - 홈 화면 A4 경영진 주간 보고서 출력 (인쇄 / PDF 저장)
   - 관리자 1클릭 DB 전체 스냅샷 JSON 백업 (admin_backup_export) */
(function () {
  'use strict';

  const DS_KIND_KO = {
    project: '현장',
    drawing: '도면',
    issue: '오류',
    comment: '검토의견',
    permit: '인허가',
    submission: '제출도서',
    change: '변경이력',
    overview: '설계개요',
    coverage: '검토표',
    stage: '설계단계',
  };

  const DS_SUB_MAP = {
    project: 'overview',
    drawing: 'drawing',
    issue: 'issue',
    comment: 'issue',
    permit: 'permit',
    submission: 'submission',
    change: 'change',
    overview: 'overview',
    coverage: 'compare',
    stage: 'overview',
  };

  function isAuthed() {
    if (typeof hasAuth === 'function') return hasAuth();
    return typeof KEY !== 'undefined' && !!KEY;
  }

  function isExternal() {
    if (typeof EXTERNAL !== 'undefined' && EXTERNAL) return true;
    return !!(typeof PERMS !== 'undefined' && PERMS && PERMS.external);
  }

  function h(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  /* ==================== 1. 전 모듈 통합 검색 (Ctrl+K) ==================== */
  function collectAllItems() {
    const ext = isExternal();
    const out = [];

    // 1) PM 업무 (사내만)
    if (!ext && typeof PROJECTS !== 'undefined' && Array.isArray(PROJECTS) && typeof projSummary === 'function') {
      for (const p of PROJECTS) {
        let s;
        try { s = projSummary(p); } catch (_) { continue; }
        if (!s || !s.ids) continue;
        for (const id of s.ids) {
          const t = s.b && s.b.T && s.b.T[id];
          const r = s.R && s.R[id];
          if (!t) continue;
          const stKo = r && r.st === 'done' ? '완료' : (r && r.st === 'doing' ? '진행' : '예정');
          const sub = [p, t.part || '', t.owner || '담당 미정', stKo].filter(Boolean).join(' · ');
          const hay = [p, t.id, t.name, t.part, t.owner, t.note, stKo].join(' ').toLowerCase();
          out.push({
            cat: 'pm',
            badge: '업무',
            badgeCls: 'gs-b-pm',
            title: `${t.id} ${t.name || ''}`.trim(),
            sub,
            snippet: (t.note || '').slice(0, 120),
            hay,
            open: () => {
              if (typeof openTask === 'function') openTask(p, t.id);
              else if (typeof openCard === 'function') openCard(p);
            },
          });
        }
      }
    }

    // 2) 설계도서 기록
    if (typeof DS !== 'undefined' && Array.isArray(DS.recs)) {
      for (const rec of DS.recs) {
        if (!rec || rec._optTemp || !rec.kind || rec.kind === 'rule') continue;
        const d = rec.data || {};
        const kKo = DS_KIND_KO[rec.kind] || rec.kind;
        const title = d.title || d.name || d.metric || (rec.kind === 'stage' ? d.stage : rec.id);
        const cat = rec.kind === 'drawing' ? 'drw'
          : (rec.kind === 'issue' || rec.kind === 'comment') ? 'iss'
          : (rec.kind === 'permit' || rec.kind === 'submission') ? 'prm' : 'ds';
        const sub = [rec.project, kKo, d.discipline || '', d.revision || '', d.status || '', d.floor || ''].filter(Boolean).join(' · ');
        const extra = d.commentKo || d.notes || d.response || d.evidence || d.value || '';
        const hay = [rec.id, rec.project, kKo, title, d.number, d.revision, d.discipline, d.tower, d.floor, d.grid, d.status, extra].join(' ').toLowerCase();
        out.push({
          cat,
          badge: kKo,
          badgeCls: cat === 'iss' ? 'gs-b-iss' : (cat === 'drw' ? 'gs-b-drw' : 'gs-b-ds'),
          title: String(title || rec.id),
          sub,
          snippet: String(extra).slice(0, 120),
          hay,
          open: async () => {
            if (typeof showDesign === 'function') await showDesign();
            if (typeof dGo === 'function') {
              if (rec.kind === 'project') {
                dGo('site', rec.id, 'overview');
                return;
              }
              if (rec.kind === 'issue' || rec.kind === 'comment') {
                if (typeof DS !== 'undefined') DS.ik = rec.kind;
              }
              dGo('site', rec.project, DS_SUB_MAP[rec.kind] || 'overview');
            }
            if (rec.kind !== 'project' && typeof dForm === 'function') {
              setTimeout(() => dForm(rec.kind, rec, rec.project), 60);
            }
          },
        });
      }
    }

    // 3) Lessons Learned (사내만)
    if (!ext && typeof LL_STATE !== 'undefined') {
      const list = Array.isArray(LL_STATE.cases) && LL_STATE.cases.length
        ? LL_STATE.cases
        : (Array.isArray(LL_STATE.idxCases) ? LL_STATE.idxCases : []);
      for (const c of list) {
        if (!c || c.status === 'archived') continue;
        const sub = [String(c.site_id || '').toUpperCase(), 'Case ' + String(c.case_no || '').padStart(2, '0'), c.type || '', c.loc || ''].filter(Boolean).join(' · ');
        const hay = [c.case_id, c.site_id, c.title, c.type, c.loc, c.snippet, c.search_text, (c.discipline || []).join(' ')].join(' ').toLowerCase();
        out.push({
          cat: 'll',
          badge: 'LL 사례',
          badgeCls: 'gs-b-ll',
          title: String(c.title || c.case_id),
          sub,
          snippet: String(c.snippet || '').slice(0, 120),
          hay,
          open: () => {
            if (typeof llGo === 'function') llGo({ s: c.site_id, no: Number(c.case_no) || 1 });
          },
        });
      }
    }
    return out;
  }

  let gsDlg = null;

  function openGlobalSearch(initialQuery) {
    if (!isAuthed()) return;
    const gate = document.getElementById('authgate');
    if (gate && !gate.hidden) return;
    if (gsDlg && gsDlg.open) {
      const qi = gsDlg.querySelector('.gs-in');
      if (qi) { qi.focus(); qi.select(); }
      return;
    }
    if (gsDlg) gsDlg.remove();

    const ext = isExternal();
    const dlg = h('dialog', 'gs-dlg');
    dlg.id = 'gsearch';
    dlg.setAttribute('aria-label', '전체 통합 검색');
    gsDlg = dlg;

    const top = h('div', 'gs-top');
    const inp = h('input', 'gs-in');
    inp.type = 'search';
    inp.placeholder = ext
      ? '배정 현장 도면 · 오류 · 검토의견 · 인허가 검색...'
      : '사업 업무 · 도면 · 오류 · 인허가 · Lessons Learned 통합 검색...';
    inp.setAttribute('aria-label', '통합 검색어');
    if (initialQuery) inp.value = initialQuery;
    const cls = h('button', 'icon', 'Esc');
    cls.type = 'button';
    cls.onclick = () => dlg.close();
    top.append(h('span', 'gs-ic', '🔍'), inp, cls);

    const chips = h('div', 'gs-chips');
    const catDefs = ext
      ? [['all', '전체'], ['drw', '도면'], ['iss', '오류·의견'], ['prm', '인허가·제출']]
      : [['all', '전체'], ['pm', '업무'], ['drw', '도면'], ['iss', '오류·의견'], ['prm', '인허가·제출'], ['ll', 'Lessons Learned']];
    let curCat = 'all';
    const chipBtns = {};
    catDefs.forEach(([k, lb]) => {
      const b = h('button', '', lb);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(k === 'all'));
      b.onclick = () => {
        curCat = k;
        Object.keys(chipBtns).forEach((ck) => chipBtns[ck].setAttribute('aria-pressed', String(ck === k)));
        renderList();
        inp.focus();
      };
      chipBtns[k] = b;
      chips.append(b);
    });

    const listBox = h('div', 'gs-list');
    listBox.setAttribute('role', 'listbox');
    const foot = h('div', 'gs-foot');
    const stat = h('span', 'note', '');
    foot.append(stat, h('span', 'grow'), h('span', 'note', '↑↓ 이동 · Enter 열기 · Esc 닫기'));

    dlg.append(top, chips, listBox, foot);
    document.body.append(dlg);
    dlg.showModal();
    dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => { if (gsDlg === dlg) gsDlg = null; dlg.remove(); });

    let allItems = collectAllItems();
    let shown = [];
    let activeIdx = 0;

    // Ensure design / LL index is warm if not yet loaded
    if (typeof DS !== 'undefined' && !Array.isArray(DS.recs) && typeof loadDesign === 'function') {
      loadDesign().then(() => { if (dlg.open) { allItems = collectAllItems(); renderList(); } }).catch(() => {});
    }
    if (!ext && typeof LL_STATE !== 'undefined' && !LL_STATE.cases && !LL_STATE.idxCases) {
      api('ll_list', { mode: 'index' }, { flow: '통합 검색 색인', bg: true }).then((r) => {
        if (r && Array.isArray(r.cases)) {
          LL_STATE.idxCases = r.cases;
          if (dlg.open) { allItems = collectAllItems(); renderList(); }
        }
      }).catch(() => {});
    }

    function updateSel() {
      const nodes = listBox.querySelectorAll('.gs-row');
      nodes.forEach((n, idx) => {
        const on = idx === activeIdx;
        n.classList.toggle('on', on);
        n.setAttribute('aria-selected', String(on));
        if (on && n.scrollIntoView) n.scrollIntoView({ block: 'nearest' });
      });
    }

    function pick(item) {
      if (!item) return;
      dlg.close();
      try { item.open(); } catch (_) {}
    }

    function renderList() {
      const raw = inp.value.trim().toLowerCase();
      const terms = raw ? raw.split(/\s+/).filter(Boolean) : [];
      const filtered = allItems.filter((it) => {
        if (curCat !== 'all' && it.cat !== curCat) return false;
        if (!terms.length) return true;
        return terms.every((t) => it.hay.includes(t));
      });
      shown = filtered.slice(0, 40);
      activeIdx = 0;
      listBox.replaceChildren();
      stat.textContent = terms.length
        ? `검색 결과 ${filtered.length}건${filtered.length > 40 ? ' (상위 40건 표시)' : ''}`
        : `전체 ${filtered.length}건 중 최근 40건 (검색어를 입력하세요)`;

      if (!shown.length) {
        listBox.append(h('div', 'gs-empty', '일치하는 항목이 없습니다. 다른 키워드나 구분을 선택해 보세요.'));
        return;
      }

      shown.forEach((it, idx) => {
        const row = h('button', 'gs-row' + (idx === 0 ? ' on' : ''));
        row.type = 'button';
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', String(idx === 0));
        const head = h('div', 'gs-rh');
        head.append(h('span', 'gs-badge ' + it.badgeCls, it.badge), h('b', 'gs-ttl', it.title));
        const sub = h('div', 'gs-sub', it.sub);
        row.append(head, sub);
        if (it.snippet) row.append(h('div', 'gs-snip', it.snippet));
        row.onmouseenter = () => { activeIdx = idx; updateSel(); };
        row.onclick = () => pick(it);
        listBox.append(row);
      });
    }

    inp.oninput = renderList;
    inp.onkeydown = (ev) => {
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        if (shown.length) { activeIdx = (activeIdx + 1) % shown.length; updateSel(); }
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (shown.length) { activeIdx = (activeIdx - 1 + shown.length) % shown.length; updateSel(); }
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        if (shown[activeIdx]) pick(shown[activeIdx]);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        dlg.close();
      }
    };

    renderList();
    setTimeout(() => inp.focus(), 10);
  }

  /* ==================== 2. 경영진 주간 보고서 인쇄 / PDF ==================== */
  function openExecutiveReport() {
    if (!isAuthed() || isExternal()) return;
    if (typeof PROJECTS === 'undefined' || !PROJECTS.length || typeof projSummary !== 'function') {
      if (typeof setSave === 'function') setSave('보고서를 생성할 사업 데이터가 없습니다.', true);
      return;
    }
    const summaries = PROJECTS.map(projSummary);
    const todayStr = typeof iso === 'function' && typeof NOW !== 'undefined' ? iso(NOW) : new Date().toISOString().slice(0, 10);
    const actor = (typeof PERMS !== 'undefined' && PERMS && PERMS.name) || '관리자';

    let totTasks = 0, totDone = 0, totSoon = 0;
    const allOv = [], allWt = [], allUn = [];
    summaries.forEach((s) => {
      totTasks += s.n;
      totDone += s.done;
      allOv.push(...s.blk.overdue);
      allWt.push(...s.blk.waiting);
      allUn.push(...s.blk.unstarted);
      totSoon += s.open.filter((i) => s.R[i].e >= NOW && s.R[i].e <= NOW + 6).length;
    });
    const pctAll = totTasks ? Math.round((totDone / totTasks) * 100) : 0;
    const coreBlk = allOv.length + allWt.length + allUn.length;

    const projRowsHtml = summaries.map((s) => {
      const pct = s.n ? Math.round((s.done / s.n) * 100) : 0;
      const gapTxt = !s.ids.length ? '업무 없음'
        : s.gap > 0 ? `+${s.gap}일 지연` : (s.gap < 0 ? `${-s.gap}일 단축` : '정상');
      const gapCls = s.gap > 0 ? 'bad' : (s.gap < 0 ? 'ok' : '');
      const bCnt = s.blk.overdue.length + s.blk.waiting.length + s.blk.unstarted.length;
      const endTxt = s.ids.length && typeof fmtLong === 'function' ? fmtLong(s.fE) : '-';
      return `<tr>
        <td><b>${escHtml(s.p)}</b></td>
        <td><div class="bar"><i style="width:${pct}%"></i></div><span class="mono">${pct}%</span></td>
        <td class="mono">${s.done} / ${s.n}</td>
        <td class="mono">${escHtml(endTxt)}</td>
        <td class="${gapCls}">${escHtml(gapTxt)}</td>
        <td class="mono ${bCnt ? 'bad' : ''}">${bCnt}건</td>
      </tr>`;
    }).join('');

    const topBlk = allOv.concat(allUn, allWt)
      .sort((a, b) => (b.lateDays || 0) - (a.lateDays || 0) || (b.endShift || 0) - (a.endShift || 0))
      .slice(0, 15);
    const blkRowsHtml = topBlk.length
      ? topBlk.map((it) => `<tr>
          <td>${escHtml(it.p)}</td>
          <td class="mono">${escHtml(it.id)}</td>
          <td>${escHtml(it.name)}</td>
          <td>${escHtml(it.part)}</td>
          <td>${escHtml(it.owner || '미정')}</td>
          <td class="bad">${escHtml(it.delayLabel)}</td>
        </tr>`).join('')
      : '<tr><td colspan="6" class="empty">현재 기한 초과 및 막힌 업무가 없습니다.</td></tr>';

    // Design summary per site
    const dsSites = (typeof DS !== 'undefined' && Array.isArray(DS.recs))
      ? DS.recs.filter((r) => r.kind === 'project').sort((a, b) => (a.id < b.id ? -1 : 1))
      : [];
    const dsRowsHtml = dsSites.length
      ? dsSites.map((site) => {
          const recs = DS.recs.filter((r) => r.project === site.id && !r._optTemp);
          const drwN = recs.filter((r) => r.kind === 'drawing').length;
          const openIss = recs.filter((r) => (r.kind === 'issue' || r.kind === 'comment') && r.data && r.data.status !== '종결');
          const aCnt = openIss.filter((r) => r.data && r.data.priority === 'A').length;
          const prm = recs.filter((r) => r.kind === 'permit');
          const prmDone = prm.filter((r) => r.data && r.data.status === '승인').length;
          return `<tr>
            <td><b>${escHtml(site.id)}</b> ${escHtml(site.data && site.data.name && site.data.name !== site.id ? site.data.name : '')}</td>
            <td class="mono">${drwN}건</td>
            <td class="mono ${openIss.length ? 'warn' : ''}">${openIss.length}건${aCnt ? ` (A급 ${aCnt})` : ''}</td>
            <td class="mono">승인 ${prmDone} / ${prm.length}건</td>
          </tr>`;
        }).join('')
      : '<tr><td colspan="4" class="empty">등록된 설계도서 현장이 없습니다.</td></tr>';

    const docHtml = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>DECV 주간 프로젝트 보고서 (${escHtml(todayStr)})</title>
<style>
  @page { size: A4; margin: 14mm; }
  *{box-sizing:border-box}
  body{margin:0;padding:24px;font-family:"Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#18222d;background:#fff;font-size:12.5px;line-height:1.45}
  .no-print{display:flex;align-items:center;gap:8px;padding:10px 14px;background:#14213a;color:#fff;border-radius:8px;margin-bottom:18px}
  .no-print button{padding:7px 14px;border:1px solid #64748b;border-radius:6px;background:#fff;color:#14213a;font-weight:700;cursor:pointer}
  .no-print button.pri{background:#2563eb;border-color:#2563eb;color:#fff}
  .hdr{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2.5px solid #14213a;padding-bottom:10px;margin-bottom:16px}
  .hdr h1{margin:0;font-size:20px;color:#14213a}
  .hdr .meta{font-size:12px;color:#475569;text-align:right}
  .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:18px}
  .kpi{border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;background:#f8fafc}
  .kpi span{display:block;font-size:11px;color:#64748b}
  .kpi b{display:block;font-size:20px;margin-top:2px;color:#14213a}
  .kpi.bad b{color:#b3261e}
  h2{font-size:14px;color:#14213a;margin:16px 0 8px;border-left:4px solid #1f5f8b;padding-left:8px}
  table{width:100%;border-collapse:collapse;margin-bottom:12px;font-size:12px}
  th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:middle}
  th{background:#f1f5f9;font-weight:700;color:#334155}
  .mono{font-family:Consolas,monospace;white-space:nowrap}
  .bad{color:#b3261e;font-weight:700}
  .warn{color:#8a5000;font-weight:700}
  .ok{color:#2e7d5b;font-weight:700}
  .empty{text-align:center;color:#64748b;padding:12px}
  .bar{display:inline-block;width:72px;height:8px;background:#e2e8f0;border-radius:4px;overflow:hidden;vertical-align:middle;margin-right:6px}
  .bar i{display:block;height:100%;background:#1f5f8b}
  .foot{margin-top:16px;font-size:11px;color:#64748b;text-align:right;border-top:1px solid #e2e8f0;padding-top:8px}
  @media print { body{padding:0} .no-print{display:none!important} }
</style></head><body>
  <div class="no-print">
    <b>경영진 주간 보고서 미리 보기</b>
    <span style="flex:1"></span>
    <button type="button" class="pri" onclick="window.print()">인쇄 / PDF 저장</button>
    <button type="button" onclick="window.close()">닫기</button>
  </div>
  <div class="hdr">
    <div><h1>DECV CM팀 주간 프로젝트 종합 보고서</h1><div style="font-size:12px;color:#475569;margin-top:3px">대우건설 베트남법인 CM팀 · 전체 사업 일정 및 설계도서 현황</div></div>
    <div class="meta">기준일: <b>${escHtml(todayStr)}</b> (VN)<br>출력자: ${escHtml(actor)}</div>
  </div>
  <div class="kpis">
    <div class="kpi"><span>관리 사업 수</span><b>${summaries.length}개</b></div>
    <div class="kpi"><span>전체 업무 완료율</span><b>${pctAll}% (${totDone}/${totTasks})</b></div>
    <div class="kpi ${coreBlk ? 'bad' : ''}"><span>막힌 업무 (지남 · 대기 · 미시작)</span><b>${coreBlk}건</b></div>
    <div class="kpi"><span>7일 내 마감 예정</span><b>${totSoon}건</b></div>
  </div>
  <h2>1. 사업별 일정 진행 현황</h2>
  <table><thead><tr><th>사업명</th><th>진행률</th><th>완료 / 전체</th><th>완료 예정일</th><th>계획 대비</th><th>막힌 업무</th></tr></thead><tbody>${projRowsHtml}</tbody></table>
  <h2>2. 기한 초과 · 지연 주요 업무 (상위 ${topBlk.length}건)</h2>
  <table><thead><tr><th>사업</th><th>ID</th><th>업무명</th><th>파트</th><th>담당</th><th>지연 사유</th></tr></thead><tbody>${blkRowsHtml}</tbody></table>
  <h2>3. 현장별 설계도서 · 인허가 현황</h2>
  <table><thead><tr><th>현장</th><th>등록 도면</th><th>미결 오류 · 의견</th><th>인허가 승인</th></tr></thead><tbody>${dsRowsHtml}</tbody></table>
  <div class="foot">DECV 프로젝트 관리 보드 자동 생성 보고서 · ${escHtml(todayStr)}</div>
</body></html>`;

    const w = window.open('', '_blank', 'width=960,height=820');
    if (!w) {
      if (typeof setSave === 'function') setSave('팝업이 차단되어 보고서 창을 열지 못했습니다. 브라우저 팝업을 허용해 주세요.', true);
      return;
    }
    w.document.open();
    w.document.write(docHtml);
    w.document.close();
  }

  /* ==================== 3. 관리자 DB 전체 스냅샷 JSON 백업 ==================== */
  async function exportAdminBackup() {
    if (!isAuthed() || !window.PERMS || !window.PERMS.all) return;
    if (typeof setSave === 'function') setSave('DB 전체 스냅샷 백업을 생성하는 중...');
    try {
      const r = await api('admin_backup_export', {}, { flow: 'DB 전체 백업' });
      const txt = JSON.stringify(r, null, 2);
      const fname = `DECV_DB_백업_${r.today || new Date().toISOString().slice(0, 10)}.json`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json;charset=utf-8' }));
      a.download = fname;
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 600);
      const c = r.counts || {};
      if (typeof setSave === 'function') {
        setSave(`DB 백업 완료: ${fname} (사업 ${c.pm_projects || 0} · 업무 ${c.pm_tasks || 0} · 도서 ${c.design_records || 0} · LL ${c.ll_cases || 0}건)`);
      }
    } catch (e) {
      if (typeof setSave === 'function') setSave('DB 백업 실패: ' + ((e && e.message) || '오류'), true);
    }
  }

  window.openGlobalSearch = openGlobalSearch;
  window.openExecutiveReport = openExecutiveReport;
  window.exportAdminBackup = exportAdminBackup;

  // Global Ctrl+K / Cmd+K shortcut
  window.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k') {
      if (!isAuthed()) return;
      ev.preventDefault();
      openGlobalSearch();
    }
  });
})();
