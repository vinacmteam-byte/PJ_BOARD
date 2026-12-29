/* coach.js : AI 일정 코치 (목표일 보정 · 일정 밸런싱 · 선후행 재정렬 + Before/After 간트 비교 & 1클릭 되돌리기 반영) */
(function () {
  'use strict';

  const MODES = [
    ['recover',  '목표일 준수 · 지연 보정'],
    ['balance',  '일정 밸런싱 (병목 완화)'],
    ['sequence', '선후행 · 순서 재정렬'],
    ['custom',   '직접 요청'],
  ];

  const COACH = {
    mode: 'recover',
    targetDate: '',
    scopePart: '',
    userNote: '',
    loading: false,
    result: null, // { summary, strategies, risks, changes, rawCount, ms, cost }
    checked: new Set(),
    baseRows: [],
    baseBuilt: null,
    baseRes: null,
    error: '',
  };

  function h(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function coachAllowed() {
    if (typeof EXTERNAL !== 'undefined' && EXTERNAL) return false;
    if (typeof project === 'undefined' || !project) return false;
    if (typeof ORDER === 'undefined' || !ORDER.length) return false;
    return true;
  }

  function safeIso(n) {
    return (typeof iso === 'function' && Number.isFinite(n)) ? iso(n) : '';
  }

  function safeDay(s) {
    return (typeof day === 'function' && s) ? day(s) : NaN;
  }

  function shortMd(isoStr) {
    if (!isoStr || isoStr.length < 10) return isoStr || '-';
    const p = isoStr.split('-');
    return `${Number(p[1])}/${Number(p[2])}`;
  }

  function fmtDeps(arr) {
    if (!Array.isArray(arr) || !arr.length) return '없음';
    return arr.map((d) => `${d.id} ${d.type || 'FS'}`).join(', ');
  }

  function applyChangesToRows(rows, changes, selectedSet) {
    const out = rows.map((r) => Object.assign({}, r));
    const idxById = new Map();
    out.forEach((r, i) => idxById.set(r.id, i));

    const moveQueue = [];
    for (const ch of changes) {
      if (selectedSet && !selectedSet.has(ch.id)) continue;
      const idx = idxById.get(ch.id);
      if (idx == null) continue;
      const r = out[idx];
      if (typeof canPart === 'function' && !canPart(r.part)) continue;
      if (ch.newS && ch.newE && ch.newS <= ch.newE) {
        let ns = ch.newS;
        let ne = ch.newE;
        if (typeof C !== 'undefined' && typeof safeDay(ns) === 'number' && !isNaN(safeDay(ns)) && !isNaN(safeDay(ne))) {
          ns = safeIso(C.next(safeDay(ns)));
          ne = r.status && String(r.status).indexOf('마일스톤') === 0 ? ns : safeIso(C.prev(safeDay(ne)));
          if (ne < ns) ne = ns;
        } else if (r.status && String(r.status).indexOf('마일스톤') === 0) {
          ne = ns;
        }
        // Only reset delay/move when dates actually changed so deps-only updates preserve baseline shift tracking
        if (ns !== r.s || ne !== r.e) {
          r.s = ns;
          r.e = ne;
          r.delay = 0;
          r.move = 0;
        }
      }
      if (Array.isArray(ch.newDeps)) {
        r.deps = ch.newDeps.map((d) => `${d.id} ${d.type || 'FS'}`).join('; ');
      }
      if (ch.moveBeforeId && idxById.has(ch.moveBeforeId) && ch.moveBeforeId !== ch.id) {
        moveQueue.push({ id: ch.id, beforeId: ch.moveBeforeId });
      }
    }

    // Apply row sequence reordering safely within same part
    for (const mv of moveQueue) {
      const fromIdx = out.findIndex((r) => r.id === mv.id);
      const toIdx = out.findIndex((r) => r.id === mv.beforeId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) continue;
      if (out[fromIdx].part !== out[toIdx].part) continue;
      const [item] = out.splice(fromIdx, 1);
      const insIdx = out.findIndex((r) => r.id === mv.beforeId);
      out.splice(insIdx >= 0 ? insIdx : out.length, 0, item);
    }

    return out;
  }

  function summarizeSchedule(built, res) {
    let maxE = -Infinity;
    let minS = Infinity;
    let lateCnt = 0;
    let pushCnt = 0;
    let leafCnt = 0;
    built.ORDER.forEach((id) => {
      const r = res[id];
      if (!r || r.grp) return;
      leafCnt++;
      if (Number.isFinite(r.s)) minS = Math.min(minS, r.s);
      if (Number.isFinite(r.e)) maxE = Math.max(maxE, r.e);
      if (r.late) lateCnt++;
      else if (r.endShift > 0) pushCnt++;
    });
    return {
      minS: Number.isFinite(minS) ? minS : TODAY,
      maxE: Number.isFinite(maxE) ? maxE : TODAY,
      lateCnt,
      pushCnt,
      riskCnt: lateCnt + pushCnt,
      leafCnt,
    };
  }

  function buildTaskPayload(built, res) {
    return built.ORDER.map((id) => {
      const t = built.T[id];
      const r = res[id];
      if (!t || !r) return null;
      return {
        id: t.id,
        part: t.part,
        name: t.name,
        owner: t.owner || '',
        status: t.status,
        isGroup: Boolean(r.grp),
        isMs: Boolean(t.kind === 'ms'),
        editable: typeof canPart === 'function' ? canPart(t.part) : true,
        s: safeIso(t.s),
        e: safeIso(t.e),
        forecastS: safeIso(r.s),
        forecastE: safeIso(r.e),
        dur: t.kind === 'ms' ? 0 : Number(r.D || r.dur || 1),
        late: Boolean(r.late),
        endShift: Number(r.endShift || 0),
        p: t.p || '',
        deps: (t.deps || []).map((d) => ({ id: d.id, type: d.type || 'FS' })),
      };
    }).filter(Boolean);
  }

  function renderDialog(dlg) {
    const body = dlg.querySelector('.coach-body');
    const foot = dlg.querySelector('.coach-foot');
    if (!body || !foot) return;
    body.replaceChildren();
    foot.replaceChildren();

    const baseSum = summarizeSchedule(COACH.baseBuilt, COACH.baseRes);

    // 1. Controls Panel
    const ctrl = h('div', 'coach-ctrl');
    const modesRow = h('div', 'coach-modes');
    modesRow.setAttribute('role', 'group');
    modesRow.setAttribute('aria-label', '조정 목표 선택');
    MODES.forEach(([k, lb]) => {
      const b = h('button', '', lb);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(COACH.mode === k));
      b.onclick = () => { COACH.mode = k; renderDialog(dlg); };
      modesRow.append(b);
    });

    const optRow = h('div', 'coach-opts');
    const tgtLabel = h('label', 'coach-fld');
    tgtLabel.append(h('span', '', '목표 완료일'));
    const tgtIn = h('input'); tgtIn.type = 'date'; tgtIn.value = COACH.targetDate;
    tgtIn.onchange = () => { COACH.targetDate = tgtIn.value; };
    tgtLabel.append(tgtIn);

    const partLabel = h('label', 'coach-fld');
    partLabel.append(h('span', '', '검토 범위'));
    const partSel = h('select');
    const oAll = h('option', '', '전체 파트'); oAll.value = ''; partSel.append(oAll);
    const seenParts = new Set();
    COACH.baseBuilt.ORDER.forEach((id) => {
      const p = COACH.baseBuilt.T[id]?.part;
      if (p && !seenParts.has(p)) {
        seenParts.add(p);
        const o = h('option', '', p); o.value = p; partSel.append(o);
      }
    });
    partSel.value = COACH.scopePart;
    partSel.onchange = () => { COACH.scopePart = partSel.value; };
    partLabel.append(partSel);

    const noteLabel = h('label', 'coach-fld coach-note-fld');
    noteLabel.append(h('span', '', '추가 요청 조건 (선택)'));
    const noteIn = h('input'); noteIn.type = 'text';
    noteIn.placeholder = '예: 목표일 내에 맞추고 적산 검토와 견적요청은 병행 착수로 전환';
    noteIn.value = COACH.userNote;
    noteIn.oninput = () => { COACH.userNote = noteIn.value; };
    noteLabel.append(noteIn);

    const bRun = h('button', 'primary coach-run', COACH.loading ? 'AI 분석 중...' : '✦ AI 일정 분석 · 제안 받기');
    bRun.type = 'button';
    bRun.disabled = COACH.loading;
    bRun.onclick = async () => {
      COACH.loading = true;
      COACH.error = '';
      renderDialog(dlg);
      try {
        const tasks = buildTaskPayload(COACH.baseBuilt, COACH.baseRes);
        const r = await api('pm_schedule_coach', {
          project,
          today: safeIso(TODAY),
          targetDate: COACH.targetDate,
          mode: COACH.mode,
          partFilter: COACH.scopePart,
          userNote: COACH.userNote,
          tasks,
        }, { flow: 'AI 일정 코치' });
        COACH.result = r;
        COACH.checked = new Set((r.changes || []).map((c) => c.id));
      } catch (e) {
        COACH.error = (e && e.message) || 'AI 일정 분석에 실패했습니다.';
      } finally {
        COACH.loading = false;
        if (dlg.isConnected && dlg.open) renderDialog(dlg);
      }
    };

    optRow.append(tgtLabel, partLabel, noteLabel, bRun);
    ctrl.append(modesRow, optRow);
    body.append(ctrl);

    if (COACH.error) {
      body.append(h('div', 'coach-err', COACH.error));
    }

    if (COACH.loading) {
      const ld = h('div', 'coach-empty');
      ld.append(h('b', '', '전체 공정 · 선후행 연결 · 지연 구간을 분석하는 중입니다...'), h('div', 'note', 'Claude Opus 5.6이 실행 가능한 조정안(순환 의존성 방지 포함)을 계산합니다. 보통 5~15초 걸립니다.'));
      body.append(ld);
      const bClose = h('button', '', '닫기'); bClose.type = 'button'; bClose.onclick = () => dlg.close();
      foot.append(h('span', 'grow'), bClose);
      return;
    }

    if (!COACH.result) {
      const em = h('div', 'coach-empty');
      em.append(
        h('b', '', `현재 "${project}" 일정 요약: 예상 완료 ${safeIso(baseSum.maxE)} · 기한 초과 ${baseSum.lateCnt}건 · 밀림 ${baseSum.pushCnt}건`),
        h('div', 'note', '위에서 조정 목표를 고르고 [✦ AI 일정 분석 · 제안 받기]를 누르면 당초 일정과 AI 조정 제안을 좌우 + 미니 간트로 나란히 비교할 수 있습니다. 반영한 뒤에도 [되돌리기(Ctrl+Z)]로 즉시 원복됩니다.')
      );
      body.append(em);
      const bClose = h('button', '', '닫기'); bClose.type = 'button'; bClose.onclick = () => dlg.close();
      foot.append(h('span', 'grow'), bClose);
      return;
    }

    // 2. Live What-If Simulation with currently checked proposals
    const resObj = COACH.result;
    const changes = Array.isArray(resObj.changes) ? resObj.changes : [];
    const simRows = applyChangesToRows(COACH.baseRows, changes, COACH.checked);
    const simBuilt = build(simRows);
    const simRes = computeOf(simBuilt.T, simBuilt.ORDER, TODAY);
    const simSum = summarizeSchedule(simBuilt, simRes);

    const endDiff = (typeof C !== 'undefined' && C.diff) ? C.diff(baseSum.maxE, simSum.maxE) : (simSum.maxE - baseSum.maxE);
    const diffLabel = endDiff === 0 ? '변동 없음' : (endDiff < 0 ? `${Math.abs(endDiff)}근무일 단축` : `+${endDiff}근무일 연장`);
    const riskDiff = simSum.riskCnt - baseSum.riskCnt;

    // 3. KPI Before / After Strip
    const kpis = h('div', 'coach-kpis');
    const mkKpi = (title, main, sub, cls) => {
      const c = h('div', 'coach-kpi ' + (cls || ''));
      c.append(h('span', 'note', title), h('b', 'mono', main), h('small', '', sub));
      return c;
    };
    kpis.append(
      mkKpi('예상 완료일 (당초 -> 조정)', `${shortMd(safeIso(baseSum.maxE))} -> ${shortMd(safeIso(simSum.maxE))}`, diffLabel, endDiff < 0 ? 'good' : endDiff > 0 ? 'warn' : ''),
      mkKpi('막힘 · 지연 (당초 -> 조정)', `${baseSum.riskCnt}건 -> ${simSum.riskCnt}건`, riskDiff < 0 ? `${Math.abs(riskDiff)}건 해소` : riskDiff > 0 ? `${riskDiff}건 증가` : '동일', riskDiff < 0 ? 'good' : riskDiff > 0 ? 'warn' : ''),
      mkKpi('선택된 조정 제안', `${COACH.checked.size} / ${changes.length}건`, resObj.cost != null ? `분석 ${Math.round((resObj.ms || 0) / 1000)}초 · $${resObj.cost}` : '', '')
    );
    body.append(kpis);

    // 4. AI Strategy Summary & Risks
    if (resObj.summary || (resObj.strategies && resObj.strategies.length) || (resObj.risks && resObj.risks.length)) {
      const sBox = h('div', 'coach-summary');
      if (resObj.summary) sBox.append(h('p', 'coach-stxt', resObj.summary));
      if (resObj.strategies && resObj.strategies.length) {
        const ul = h('div', 'coach-chips');
        resObj.strategies.forEach((st) => ul.append(h('span', 'coach-schip', st)));
        sBox.append(ul);
      }
      if (resObj.risks && resObj.risks.length) {
        const rDiv = h('div', 'coach-risks');
        resObj.risks.forEach((rk) => rDiv.append(h('div', '', '주의: ' + rk)));
        sBox.append(rDiv);
      }
      body.append(sBox);
    }

    // 5. Before / After Visual Comparison Table with Dual Mini-Gantt Bars
    if (!changes.length) {
      body.append(h('div', 'coach-empty', '현재 조건에서 추가로 변경할 실행 가능한 업무 제안이 없습니다. (이미 목표에 부합하거나 편집 가능한 미완료 업무가 적습니다)'));
    } else {
      // Compute shared timeline span across all changed tasks (before & after)
      let gMin = TODAY, gMax = TODAY + 30;
      changes.forEach((ch) => {
        const br = COACH.baseRes[ch.id];
        const sr = simRes[ch.id];
        if (br && Number.isFinite(br.s)) gMin = Math.min(gMin, br.s);
        if (br && Number.isFinite(br.e)) gMax = Math.max(gMax, br.e);
        if (sr && Number.isFinite(sr.s)) gMin = Math.min(gMin, sr.s);
        if (sr && Number.isFinite(sr.e)) gMax = Math.max(gMax, sr.e);
      });
      gMin -= 2; gMax += 3;
      const span = Math.max(7, gMax - gMin);
      const pct = (d) => Math.max(0, Math.min(100, ((d - gMin) / span) * 100));

      const tblWrap = h('div', 'coach-twrap');
      const tbl = h('table', 'coach-tbl');
      const thead = h('thead');
      const hr = h('tr');
      const thChk = h('th');
      const cbAll = h('input'); cbAll.type = 'checkbox';
      cbAll.checked = COACH.checked.size === changes.length;
      cbAll.title = '전체 선택/해제';
      cbAll.onchange = () => {
        COACH.checked = cbAll.checked ? new Set(changes.map((c) => c.id)) : new Set();
        renderDialog(dlg);
      };
      thChk.append(cbAll);
      hr.append(
        thChk,
        h('th', '', '업무'),
        h('th', '', '당초 일정 (예상 · 선행)'),
        h('th', '', 'AI 조정 제안 (일정 · 선행)'),
        h('th', '', `타임라인 비교 (${shortMd(safeIso(gMin))} ~ ${shortMd(safeIso(gMax))})`),
        h('th', '', '조정 유형 · 사유')
      );
      thead.append(hr);
      tbl.append(thead);

      const tb = h('tbody');
      changes.forEach((ch) => {
        const bt = COACH.baseBuilt.T[ch.id];
        const br = COACH.baseRes[ch.id];
        const st = simBuilt.T[ch.id];
        const sr = simRes[ch.id];
        if (!bt || !br) return;

        const isOn = COACH.checked.has(ch.id);
        const tr = h('tr', isOn ? 'on' : 'off');

        const tdChk = h('td');
        const cb = h('input'); cb.type = 'checkbox'; cb.checked = isOn;
        cb.setAttribute('aria-label', `${ch.id} 조정안 선택`);
        cb.onchange = () => {
          if (cb.checked) COACH.checked.add(ch.id);
          else COACH.checked.delete(ch.id);
          renderDialog(dlg);
        };
        tdChk.append(cb);

        const tdTask = h('td', 'coach-td-task');
        tdTask.append(
          h('div', 'coach-tid', `${bt.id} · ${bt.part}`),
          h('div', 'coach-tname', bt.name),
          bt.owner ? h('div', 'note', `담당: ${bt.owner}`) : document.createTextNode('')
        );

        const tdBefore = h('td', 'coach-td-date');
        tdBefore.append(
          h('div', 'mono', `${shortMd(safeIso(br.s))} ~ ${shortMd(safeIso(br.e))}`),
          h('div', 'note', `선행: ${fmtDeps(bt.deps)}`),
          br.late ? h('span', 'coach-pill bad', '기한 초과') : (br.endShift > 0 ? h('span', 'coach-pill warn', `밀림 +${br.endShift}일`) : document.createTextNode(''))
        );

        const tdAfter = h('td', 'coach-td-date');
        const simS = (isOn && sr && Number.isFinite(sr.s)) ? safeIso(sr.s) : (ch.newS || safeIso(br.s));
        const simE = (isOn && sr && Number.isFinite(sr.e)) ? safeIso(sr.e) : (ch.newE || safeIso(br.e));
        const showDeps = Array.isArray(ch.newDeps) ? fmtDeps(ch.newDeps) : fmtDeps(st ? st.deps : bt.deps);
        const depInfluenced = isOn && ch.newS && ch.newE && (simS !== ch.newS || simE !== ch.newE);
        tdAfter.append(
          h('div', 'mono coach-after-dt', `${shortMd(simS)} ~ ${shortMd(simE)}`),
          h('div', 'note', `선행: ${showDeps}`),
          depInfluenced ? h('span', 'coach-pill warn', `선행 영향 반영 (제안 ${shortMd(ch.newS)}~${shortMd(ch.newE)})`) : document.createTextNode(''),
          ch.moveBeforeId ? h('span', 'coach-pill info', `순서 -> ${ch.moveBeforeId} 앞`) : document.createTextNode('')
        );

        // Dual Mini-Gantt Bar (Upper: Before gray/red, Lower: After accent)
        const tdG = h('td', 'coach-td-gantt');
        const gBox = h('div', 'coach-gantt');
        const tdX = pct(TODAY);
        if (tdX > 0 && tdX < 100) {
          const tdLine = h('i', 'coach-tdline'); tdLine.style.left = `${tdX}%`;
          gBox.append(tdLine);
        }
        const bBar = h('span', 'coach-bar before' + (br.late ? ' late' : br.endShift > 0 ? ' push' : ''));
        bBar.style.left = `${pct(br.s)}%`;
        bBar.style.width = `${Math.max(2.5, pct(br.e + 1) - pct(br.s))}%`;
        bBar.title = `당초: ${safeIso(br.s)} ~ ${safeIso(br.e)}`;

        const aS = Number.isFinite(safeDay(simS)) ? safeDay(simS) : br.s;
        const aE = Number.isFinite(safeDay(simE)) ? safeDay(simE) : br.e;
        const aBar = h('span', 'coach-bar after' + (isOn ? '' : ' dim'));
        aBar.style.left = `${pct(aS)}%`;
        aBar.style.width = `${Math.max(2.5, pct(aE + 1) - pct(aS))}%`;
        aBar.title = `조정 결과: ${safeIso(aS)} ~ ${safeIso(aE)}`;
        gBox.append(bBar, aBar);
        tdG.append(gBox);

        const tdWhy = h('td', 'coach-td-why');
        tdWhy.append(h('span', 'coach-badge', ch.actionType || '일정 조정'), h('div', 'coach-reason', ch.reason || ''));

        tr.append(tdChk, tdTask, tdBefore, tdAfter, tdG, tdWhy);
        tb.append(tr);
      });
      tbl.append(tb);
      tblWrap.append(tbl);
      body.append(tblWrap);

      const leg = h('div', 'coach-leg note');
      const mkLeg = (cls, txt) => { const s = h('span'); s.append(h('i', 'coach-sw ' + cls), document.createTextNode(txt)); return s; };
      leg.append(mkLeg('before', '당초 일정 (위쪽)'), mkLeg('after', '조정 결과 (아래쪽)'), mkLeg('today', '오늘 기준선'));
      body.append(leg);
    }

    // 6. Footer Apply / Cancel
    const bClose = h('button', '', '닫기'); bClose.type = 'button'; bClose.onclick = () => dlg.close();
    const bApply = h('button', 'primary', `선택한 ${COACH.checked.size}건 일정표에 반영`);
    bApply.type = 'button';
    bApply.disabled = COACH.checked.size === 0;
    bApply.onclick = () => {
      const nextRows = applyChangesToRows(COACH.baseRows, changes, COACH.checked);
      const n = COACH.checked.size;
      fromRows(nextRows);
      changed();
      dlg.close();
      if (typeof setSave === 'function') {
        setSave(`AI 일정 코치 제안 ${n}건을 반영했습니다. 확인 후 [저장] 또는 [되돌리기(Ctrl+Z)]를 누르세요.`, true);
      }
    };
    foot.append(h('span', 'note', '반영 후에도 상단 [되돌리기(Ctrl+Z)]로 1클릭 원복되며 [저장] 전에는 서버에 기록되지 않습니다.'), h('span', 'grow'), bClose, bApply);
  }

  function openScheduleCoach() {
    if (!coachAllowed()) {
      if (typeof setSave === 'function') setSave('업무가 있는 사내 사업 일정표 화면에서 사용할 수 있습니다.', true);
      return;
    }
    COACH.baseRows = toRows();
    COACH.baseBuilt = build(COACH.baseRows);
    COACH.baseRes = computeOf(COACH.baseBuilt.T, COACH.baseBuilt.ORDER, TODAY);
    const sum = summarizeSchedule(COACH.baseBuilt, COACH.baseRes);
    COACH.targetDate = safeIso(sum.maxE);
    COACH.scopePart = (typeof partFilter !== 'undefined' && partFilter) ? partFilter : '';
    COACH.result = null;
    COACH.checked = new Set();
    COACH.error = '';
    COACH.loading = false;

    let dlg = document.getElementById('coach-dlg');
    if (dlg) dlg.remove();
    dlg = h('dialog', 'coach-dlg');
    dlg.id = 'coach-dlg';
    dlg.setAttribute('aria-label', 'AI 일정 코치');

    const hd = h('div', 'mfield-hd');
    hd.append(
      h('b', '', `✦ AI 일정 코치 · ${project}`),
      h('span', 'note', '전체 일정 밸런싱 · 지연공정 보정 · 선후행 재정렬 어드바이저'),
      h('span', 'grow')
    );
    const xb = h('button', 'icon', '✕'); xb.type = 'button'; xb.onclick = () => dlg.close();
    hd.append(xb);

    const body = h('div', 'coach-body');
    const foot = h('div', 'coach-foot');
    dlg.append(hd, body, foot);
    document.body.append(dlg);
    dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });
    renderDialog(dlg);
    dlg.showModal();
  }

  function bindCoachBtn() {
    const btn = document.getElementById('schedcoach');
    if (btn && !btn._bound) {
      btn._bound = true;
      btn.onclick = openScheduleCoach;
    }
    if (btn && typeof EXTERNAL !== 'undefined' && EXTERNAL) btn.hidden = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindCoachBtn);
  else bindCoachBtn();

  window.openScheduleCoach = openScheduleCoach;
})();
