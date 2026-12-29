/* weekly.js : 협업 주간업무보고(사진 포함 .xlsx 출력) · 현장별 공정 S-Curve · 주간 회의 안건 · 설계도서 엑셀 일괄 업로드 (R08) */
(function () {
  'use strict';

  const WR = {
    sub: 'report', // 'report' | 'scurve' | 'agenda'
    weeks: [],
    scurve: [],
    curWeek: '',
    report: null,
    sections: [],
    selKey: 'hq_const',
    photoCache: {}, // driveFileId -> dataUrl
    loading: false,
    scurveSite: 'all',
    scurveProj: '',
    agendaText: '',
    agendaCounts: null,
  };

  function h(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function isAuthed() {
    if (typeof hasAuth === 'function') return hasAuth();
    return typeof KEY !== 'undefined' && !!KEY;
  }

  function isExternal() {
    if (typeof EXTERNAL !== 'undefined' && EXTERNAL) return true;
    return !!(typeof PERMS !== 'undefined' && PERMS && PERMS.external);
  }

  function wrAllowed() {
    return isAuthed() && !isExternal();
  }

  function b64Download(b64, fileName, mime) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: mime || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800);
  }

  function resizePhoto(file, maxDim, quality) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const w = img.naturalWidth || img.width || 0;
        const ht = img.naturalHeight || img.height || 0;
        if (!w || !ht) return resolve({ blob: file, width: 0, height: 0, name: file.name || 'photo.jpg' });
        const sc = Math.min(1, maxDim / Math.max(w, ht));
        const tw = Math.max(1, Math.round(w * sc));
        const th = Math.max(1, Math.round(ht * sc));
        const cv = document.createElement('canvas');
        cv.width = tw; cv.height = th;
        cv.getContext('2d').drawImage(img, 0, 0, tw, th);
        cv.toBlob((blob) => {
          const base = String(file.name || 'site_photo').replace(/\.[^.]+$/, '');
          resolve({ blob: blob || file, width: tw, height: th, name: base + '.jpg' });
        }, 'image/jpeg', quality);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ blob: file, width: 0, height: 0, name: file.name || 'photo.jpg' });
      };
      img.src = url;
    });
  }

  function blobToB64(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const s = String(fr.result || '');
        const idx = s.indexOf(',');
        resolve(idx >= 0 ? s.slice(idx + 1) : s);
      };
      fr.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
      fr.readAsDataURL(blob);
    });
  }

  function wrSyncTab() {
    const tb = document.getElementById('tabWR');
    if (tb) tb.hidden = !wrAllowed();
    if (!wrAllowed() && typeof view !== 'undefined' && view === 'weekly') {
      document.body.classList.remove('weekly');
      if (typeof showHome === 'function') showHome();
    }
  }

  async function showWeekly(subTab) {
    if (!wrAllowed()) return;
    if (subTab) WR.sub = subTab;
    if (typeof view !== 'undefined') view = 'weekly';
    if (typeof llLbClose === 'function') llLbClose();
    document.body.classList.remove('home', 'design', 'lessons', 'admin');
    document.body.classList.add('weekly');
    if (typeof setTabs === 'function') setTabs();
    renderWeekly();
    if (!WR.weeks.length) {
      await loadWeeklyList();
    } else if (!WR.report && WR.curWeek) {
      await loadWeeklyDetail(WR.curWeek);
    } else {
      renderWeekly();
    }
  }

  async function loadWeeklyList(keepWeek) {
    WR.loading = true;
    renderWeekly();
    try {
      const r = await api('wr_list', {}, { flow: '주간보고 목록' });
      WR.weeks = Array.isArray(r.weeks) ? r.weeks : [];
      WR.scurve = Array.isArray(r.scurve) ? r.scurve : [];
      if (!keepWeek || !WR.weeks.some((w) => w.weekStart === keepWeek)) {
        WR.curWeek = WR.weeks.length ? WR.weeks[0].weekStart : '';
      } else {
        WR.curWeek = keepWeek;
      }
      if (WR.curWeek) {
        const d = await api('wr_get', { weekStart: WR.curWeek }, { flow: '주간보고 조회' });
        WR.report = d.report;
        WR.sections = Array.isArray(d.sections) ? d.sections : [];
        if (WR.sections.length && !WR.sections.some((s) => s.key === WR.selKey)) {
          WR.selKey = WR.sections[0].key;
        }
      } else {
        WR.report = null;
        WR.sections = [];
      }
    } catch (e) {
      if (typeof setSave === 'function') setSave('주간보고 불러오기 실패: ' + ((e && e.message) || ''), true);
    } finally {
      WR.loading = false;
      renderWeekly();
    }
  }

  async function loadWeeklyDetail(weekStart) {
    WR.curWeek = weekStart;
    WR.loading = true;
    renderWeekly();
    try {
      const d = await api('wr_get', { weekStart }, { flow: '주간보고 조회' });
      WR.report = d.report;
      WR.sections = Array.isArray(d.sections) ? d.sections : [];
      if (WR.sections.length && !WR.sections.some((s) => s.key === WR.selKey)) {
        WR.selKey = WR.sections[0].key;
      }
      WR.agendaText = '';
    } catch (e) {
      if (typeof setSave === 'function') setSave('주차 조회 실패: ' + ((e && e.message) || ''), true);
    } finally {
      WR.loading = false;
      renderWeekly();
    }
  }

  function renderWeekly() {
    const root = document.getElementById('wr-root');
    if (!root) return;
    root.replaceChildren();

    const wrap = h('div', 'wr-wrap');

    // Header + Sub-tabs
    const head = h('div', 'wr-head');
    const titleBox = h('div');
    titleBox.append(h('h2', '', '주간업무보고 · 공정 S-Curve · 회의 안건'), h('div', 'note', '여러 담당자가 파트 · 현장별로 동시 작성하고 사진이 포함된 DECV 표준 엑셀(.xlsx)로 즉시 출력합니다.'));
    const subTabs = h('div', 'tabs wr-subtabs');
    [['report', '협업 주간업무보고'], ['scurve', '공정 S-Curve · 진도 추이'], ['agenda', '주간 회의 안건']].forEach(([k, lb]) => {
      const b = h('button', '', lb);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(WR.sub === k));
      b.onclick = () => {
        WR.sub = k;
        renderWeekly();
      };
      subTabs.append(b);
    });
    head.append(titleBox, h('span', 'grow'), subTabs);
    wrap.append(head);

    if (WR.loading) {
      wrap.append(h('div', 'dbox note', '주간보고 데이터를 불러오는 중입니다...'));
      root.append(wrap);
      return;
    }

    if (WR.sub === 'report') renderReportTab(wrap);
    else if (WR.sub === 'scurve') renderScurveTab(wrap);
    else renderAgendaTab(wrap);

    root.append(wrap);
  }

  /* ==================== Sub-tab 1: 협업 주간업무보고 ==================== */
  function renderReportTab(wrap) {
    // Toolbar
    const bar = h('div', 'dbox wr-bar');
    const wSel = h('select');
    wSel.setAttribute('aria-label', '주간보고 주차 선택');
    if (!WR.weeks.length) {
      const o = h('option', '', '등록된 주차 없음'); o.value = ''; wSel.append(o);
    } else {
      WR.weeks.forEach((w) => {
        const o = h('option', '', `${w.weekStart} ~ ${w.weekEnd} (${w.doneSections}/${w.totalSections} 완료)`);
        o.value = w.weekStart;
        wSel.append(o);
      });
      wSel.value = WR.curWeek;
    }
    wSel.onchange = () => { if (wSel.value) loadWeeklyDetail(wSel.value); };

    const bNew = h('button', '', '+ 새 주차 생성 (전주 이관)');
    bNew.type = 'button';
    bNew.onclick = () => openCreateWeekModal();

    const bXlsx = h('button', 'primary', '엑셀 다운로드 (.xlsx · 사진 포함)');
    bXlsx.type = 'button';
    bXlsx.disabled = !WR.curWeek;
    bXlsx.onclick = async () => {
      bXlsx.disabled = true;
      bXlsx.textContent = '엑셀 생성 중 (사진 취합)...';
      try {
        const r = await api('wr_export_xlsx', { weekStart: WR.curWeek }, { flow: '주간보고 엑셀 생성' });
        b64Download(r.dataB64, r.fileName, r.mime);
        if (typeof setSave === 'function') setSave(`주간보고 엑셀을 내려받았습니다: ${r.fileName}`);
      } catch (e) {
        if (typeof setSave === 'function') setSave('엑셀 생성 실패: ' + ((e && e.message) || ''), true);
      } finally {
        bXlsx.disabled = false;
        bXlsx.textContent = '엑셀 다운로드 (.xlsx · 사진 포함)';
      }
    };

    const bAgenda = h('button', '', '회의 안건 보기');
    bAgenda.type = 'button';
    bAgenda.onclick = () => { WR.sub = 'agenda'; renderWeekly(); };

    const bRef = h('button', 'icon', '새로 고침');
    bRef.type = 'button';
    bRef.onclick = () => loadWeeklyList(WR.curWeek);

    const doneCnt = WR.sections.filter((s) => s.status === '완료').length;
    const progBadge = h('span', 'wr-pbadge', WR.sections.length ? `작성 완료 ${doneCnt} / ${WR.sections.length}` : '주차 없음');

    bar.append(h('span', 'note', '보고 주차'), wSel, progBadge, h('span', 'grow'), bNew, bAgenda, bXlsx, bRef);
    wrap.append(bar);

    if (!WR.report || !WR.sections.length) {
      const em = h('div', 'dbox');
      em.append(h('b', '', '아직 생성된 주간업무보고가 없습니다.'), h('div', 'note', '[+ 새 주차 생성]을 누르면 본사 6파트 + 현장 5곳 + 주요 미팅 양식이 자동 생성됩니다.'));
      wrap.append(em);
      return;
    }

    // 2-pane collaborative layout: Left section navigator + Right section editor
    const grid = h('div', 'wr-grid');
    const nav = h('div', 'dbox wr-nav');
    nav.append(h('div', 'wr-navh', '작성 섹션 (클릭하여 각자 파트 편집)'));

    const sec = WR.sections.find((s) => s.key === WR.selKey) || WR.sections[0];
    WR.selKey = sec.key;

    WR.sections.forEach((s) => {
      const item = h('button', 'wr-sitem' + (s.key === sec.key ? ' on' : ''));
      item.type = 'button';
      const top = h('div', 'wr-sitop');
      top.append(h('span', 'wr-sname', s.name), h('span', 'wr-sst ' + (s.status === '완료' ? 'ok' : ''), s.status));
      const meta = [];
      if (s.type === 'site' && s.progressPct != null) meta.push(`공정 ${s.progressPct}%`);
      if (s.photos && s.photos.length) meta.push(`사진 ${s.photos.length}`);
      if (s.updatedBy) meta.push(s.updatedBy);
      item.append(top, h('div', 'wr-smeta', meta.join(' · ') || '미작성'));
      item.onclick = () => { WR.selKey = s.key; renderWeekly(); };
      nav.append(item);
    });

    const ed = h('section', 'dbox wr-ed');
    const edHead = h('div', 'wr-edh');
    const edTitle = h('div');
    edTitle.append(
      h('h3', '', sec.name),
      h('div', 'note', `판 v${sec.version}${sec.updatedBy ? ` · 최근 저장: ${sec.updatedBy} (${sec.updatedAt})` : ''}`)
    );

    const stSel = h('select');
    stSel.setAttribute('aria-label', '섹션 작성 상태');
    [['작성중', '상태: 작성중'], ['완료', '상태: 작성 완료']].forEach(([v, l]) => {
      const o = h('option', '', l); o.value = v; stSel.append(o);
    });
    stSel.value = sec.status || '작성중';

    const bPull = h('button', '', '보드 실적 가져오기');
    bPull.type = 'button';
    bPull.title = '프로젝트 일정표의 최근 완료 · 2주 내 예정 · 지연 업무를 초안으로 불러옵니다';

    const bSave = h('button', 'primary', '이 섹션 저장');
    bSave.type = 'button';

    edHead.append(edTitle, h('span', 'grow'), bPull, stSel, bSave);
    ed.append(edHead);

    // Site progress inputs (only for site sections)
    let inEl = null, inEd = null, inTd = null, inPr = null, inPel = null, inPpr = null;
    if (sec.type === 'site') {
      const pbox = h('div', 'wr-progbox');
      const mkN = (lb, val, ph) => {
        const w = h('label', 'wr-pfld');
        const i = h('input'); i.type = 'number'; i.step = '0.01'; i.value = val != null ? String(val) : ''; i.placeholder = ph || '';
        w.append(h('span', '', lb), i);
        pbox.append(w);
        return i;
      };
      inEl = mkN('공기경과율 (%)', sec.elapsedPct, '예: 83.83');
      inEd = mkN('경과일', sec.elapsedDays, '예: 809');
      inTd = mkN('전체 공기(일)', sec.totalDays, '예: 965');
      inPr = mkN('실적 공정율 (%)', sec.progressPct, '예: 77.1');
      inPel = mkN('차주 예상 경과(%)', sec.planElapsedPct, '선택');
      inPpr = mkN('차주 예상 공정(%)', sec.planProgressPct, '선택');
      const gapSpan = h('div', 'wr-gap');
      const updGap = () => {
        const a = parseFloat(inEl.value), b = parseFloat(inPr.value);
        if (Number.isFinite(a) && Number.isFinite(b)) {
          const g = (b - a).toFixed(2);
          gapSpan.textContent = `공기 대비 진도 편차: ${Number(g) >= 0 ? '+' : ''}${g}%p`;
          gapSpan.className = 'wr-gap ' + (Number(g) < -5 ? 'bad' : Number(g) < 0 ? 'warn' : 'ok');
        } else {
          gapSpan.textContent = '공기경과율과 공정율을 입력하면 S-Curve 차트에 자동 반영됩니다.';
          gapSpan.className = 'wr-gap';
        }
      };
      inEl.oninput = updGap; inPr.oninput = updGap; updGap();
      ed.append(pbox, gapSpan);
    }

    // 2-column Actual vs Plan textareas
    const cols = h('div', 'wr-cols2');
    const taAct = h('textarea', 'wr-ta'); taAct.rows = 12; taAct.value = sec.actualText || ''; taAct.placeholder = '금주 실적을 입력하세요 (ㅇ 항목 / - 세부 내용)';
    const taPln = h('textarea', 'wr-ta'); taPln.rows = 12; taPln.value = sec.planText || ''; taPln.placeholder = '차주 계획을 입력하세요 (ㅇ 항목 / - 세부 내용)';
    const c1 = h('label', 'wr-tafld'); c1.append(h('span', '', '실   적 (금주)'), taAct);
    const c2 = h('label', 'wr-tafld'); c2.append(h('span', '', '계   획 (차주)'), taPln);
    cols.append(c1, c2);
    ed.append(cols);

    // Key Issues
    const taIss = h('textarea', 'wr-ta wr-ta-sm'); taIss.rows = 3; taIss.value = sec.issuesText || '';
    taIss.placeholder = '주요 현안 · 본사 지원 필요 사항 (입력 시 주간 회의 안건에 자동 취합됩니다)';
    const c3 = h('label', 'wr-tafld'); c3.append(h('span', '', '□ 주요 현안 (선택)'), taIss);
    ed.append(c3);

    // Photos (max 4, embedded directly into Excel .xlsx!)
    let localPhotos = (Array.isArray(sec.photos) ? sec.photos : []).map((p) => Object.assign({}, p));
    const phSec = h('div', 'wr-phsec');
    const phHead = h('div', 'wr-phhd');
    phHead.append(h('b', '', '□ 현장전경 및 공사 현황 사진 (최대 4장 · 엑셀 내보내기 시 자동 삽입)'), h('span', 'grow'));
    const phInput = h('input'); phInput.type = 'file'; phInput.accept = 'image/*'; phInput.multiple = true; phInput.hidden = true;
    const bPhAdd = h('button', '', '+ 사진 추가'); bPhAdd.type = 'button';
    bPhAdd.onclick = () => phInput.click();
    phHead.append(phInput, bPhAdd);

    const phGrid = h('div', 'wr-phgrid');
    const phMsg = h('div', 'note');

    function drawPhotos() {
      phGrid.replaceChildren();
      bPhAdd.disabled = localPhotos.length >= 4;
      if (!localPhotos.length) {
        phGrid.append(h('div', 'note', '등록된 현장 사진이 없습니다. [+ 사진 추가]로 올리면 엑셀 출력 시 4칸 격자에 자동 배치됩니다.'));
        return;
      }
      localPhotos.forEach((ph, idx) => {
        const card = h('div', 'wr-phcard');
        const imgBox = h('div', 'wr-phimg');
        if (WR.photoCache[ph.driveFileId]) {
          const im = h('img'); im.src = WR.photoCache[ph.driveFileId]; im.alt = ph.caption || ph.fileName;
          imgBox.append(im);
        } else {
          imgBox.textContent = '사진 불러오는 중...';
          api('wr_photo_get', { driveFileId: ph.driveFileId }, { flow: '주간보고 사진', bg: true }).then((res) => {
            if (res && res.dataB64) {
              WR.photoCache[ph.driveFileId] = `data:${res.mime || 'image/jpeg'};base64,${res.dataB64}`;
              if (imgBox.isConnected) {
                imgBox.replaceChildren();
                const im = h('img'); im.src = WR.photoCache[ph.driveFileId]; im.alt = ph.caption || ph.fileName;
                imgBox.append(im);
              }
            }
          }).catch(() => { if (imgBox.isConnected) imgBox.textContent = ph.fileName || '사진'; });
        }
        const capIn = h('input', 'wr-phcap');
        capIn.type = 'text';
        capIn.value = ph.caption || '';
        capIn.placeholder = `사진 ${idx + 1} 캡션 (예: 현장 전경)`;
        capIn.oninput = () => { ph.caption = capIn.value; };

        const acts = h('div', 'rowx');
        const rm = h('button', 'icon danger', '삭제'); rm.type = 'button';
        rm.onclick = () => { localPhotos.splice(idx, 1); drawPhotos(); };
        acts.append(h('span', 'note', `#${idx + 1}`), h('span', 'grow'), rm);

        card.append(imgBox, capIn, acts);
        phGrid.append(card);
      });
    }

    phInput.onchange = async () => {
      const files = Array.from(phInput.files || []).slice(0, Math.max(0, 4 - localPhotos.length));
      phInput.value = '';
      if (!files.length) return;
      bPhAdd.disabled = true;
      for (let i = 0; i < files.length; i++) {
        phMsg.textContent = `사진 ${i + 1}/${files.length} 최적화 및 드라이브 업로드 중...`;
        try {
          const opt = await resizePhoto(files[i], 1400, 0.84);
          const b64 = await blobToB64(opt.blob);
          const up = await api('wr_photo_upload', {
            weekStart: WR.curWeek,
            sectionKey: sec.key,
            name: opt.name,
            mime: 'image/jpeg',
            width: opt.width,
            height: opt.height,
            caption: opt.name.replace(/\.[^.]+$/, ''),
            data: b64,
          }, { flow: '주간보고 사진 업로드' });
          if (up && up.photo) {
            WR.photoCache[up.photo.driveFileId] = `data:image/jpeg;base64,${b64}`;
            localPhotos.push(up.photo);
            drawPhotos();
          }
        } catch (e) {
          phMsg.textContent = '사진 업로드 실패: ' + ((e && e.message) || '');
        }
      }
      phMsg.textContent = '사진을 추가했습니다. [이 섹션 저장]을 눌러 캡션과 함께 확정해 주세요.';
      bPhAdd.disabled = localPhotos.length >= 4;
    };

    drawPhotos();
    phSec.append(phHead, phGrid, phMsg);
    ed.append(phSec);

    bPull.onclick = async () => {
      bPull.disabled = true;
      try {
        const r = await api('wr_pull_board', { sectionKey: sec.key }, { flow: '보드 실적 취합' });
        if (r.actualDraft) taAct.value = (taAct.value.trim() ? taAct.value.trim() + '\n\n' : '') + r.actualDraft;
        if (r.planDraft) taPln.value = (taPln.value.trim() ? taPln.value.trim() + '\n\n' : '') + r.planDraft;
        if (r.issuesDraft) taIss.value = (taIss.value.trim() ? taIss.value.trim() + '\n' : '') + r.issuesDraft;
        if (typeof setSave === 'function') {
          const c = r.counts || {};
          setSave(`보드 업무 초안을 가져왔습니다 (완료 ${c.done || 0} · 예정 ${c.plan || 0} · 지연 ${c.overdue || 0}건)`);
        }
      } catch (e) {
        if (typeof setSave === 'function') setSave(e.message || '가져오기 실패', true);
      } finally {
        bPull.disabled = false;
      }
    };

    bSave.onclick = async () => {
      bSave.disabled = true;
      try {
        const pay = {
          weekStart: WR.curWeek,
          sectionKey: sec.key,
          baseVersion: sec.version,
          actualText: taAct.value,
          planText: taPln.value,
          issuesText: taIss.value,
          photos: localPhotos,
          status: stSel.value,
        };
        if (sec.type === 'site') {
          pay.elapsedPct = inEl.value;
          pay.elapsedDays = inEd.value;
          pay.totalDays = inTd.value;
          pay.progressPct = inPr.value;
          pay.planElapsedPct = inPel.value;
          pay.planProgressPct = inPpr.value;
        }
        const r = await api('wr_section_save', pay, { flow: '주간보고 저장' });
        const idx = WR.sections.findIndex((x) => x.key === sec.key);
        if (idx >= 0 && r.section) WR.sections[idx] = r.section;
        if (typeof setSave === 'function') setSave(`[${sec.name}] 주간보고 섹션을 저장했습니다.`);
        // Refresh week summary + S-Curve in background
        api('wr_list', {}, { flow: '주간보고 목록', bg: true }).then((lr) => {
          if (lr && Array.isArray(lr.weeks)) WR.weeks = lr.weeks;
          if (lr && Array.isArray(lr.scurve)) WR.scurve = lr.scurve;
        }).catch(() => {});
        renderWeekly();
      } catch (e) {
        if (typeof setSave === 'function') setSave((e && e.message) || '저장에 실패했습니다.', true);
        bSave.disabled = false;
      }
    };

    grid.append(nav, ed);
    wrap.append(grid);
  }

  function openCreateWeekModal() {
    let dlg = document.getElementById('wr-newdlg');
    if (dlg) dlg.remove();
    dlg = h('dialog', 'mfield-dlg');
    dlg.id = 'wr-newdlg';
    const hd = h('div', 'mfield-hd');
    hd.append(h('b', '', '새 주간업무보고 주차 생성'), h('span', 'grow'));
    const xb = h('button', 'icon', '✕'); xb.type = 'button'; xb.onclick = () => dlg.close();
    hd.append(xb);

    const body = h('div', 'mfield-body');
    const latest = WR.weeks[0];
    const nextMon = latest ? (() => {
      const d = new Date(latest.weekStart + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 7); return d.toISOString().slice(0, 10);
    })() : new Date().toISOString().slice(0, 10);
    const nextFri = (() => {
      const d = new Date(nextMon + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 4); return d.toISOString().slice(0, 10);
    })();

    const inS = h('input'); inS.type = 'date'; inS.value = nextMon;
    const inE = h('input'); inE.type = 'date'; inE.value = nextFri;
    const cbCopy = h('input'); cbCopy.type = 'checkbox'; cbCopy.checked = true; cbCopy.style.width = 'auto';

    const r1 = h('div', 'mfield-row2');
    const f1 = h('label', 'mfield-fld'); f1.append(h('span', '', '시작일 (월요일)'), inS);
    const f2 = h('label', 'mfield-fld'); f2.append(h('span', '', '종료일 (금요일)'), inE);
    r1.append(f1, f2);
    const f3 = h('label'); f3.style.display = 'inline-flex'; f3.style.alignItems = 'center'; f3.style.gap = '8px'; f3.style.fontSize = '13px';
    f3.append(cbCopy, document.createTextNode('이전 주차의 계획을 금주 실적 초안으로 자동 이관 (+경과일 7일 증가)'));
    const st = h('div', 'mfield-st');
    body.append(r1, f3, st);

    const ft = h('div', 'mfield-ft');
    const cBtn = h('button', '', '취소'); cBtn.type = 'button'; cBtn.onclick = () => dlg.close();
    const goBtn = h('button', 'primary', '주차 생성'); goBtn.type = 'button';
    goBtn.onclick = async () => {
      goBtn.disabled = true;
      try {
        const r = await api('wr_create_week', { weekStart: inS.value, weekEnd: inE.value, copyPrev: cbCopy.checked }, { flow: '새 주차 생성' });
        dlg.close();
        if (typeof setSave === 'function') setSave(`${r.weekStart} 주간업무보고를 생성했습니다.`);
        await loadWeeklyList(r.weekStart);
      } catch (e) {
        st.textContent = (e && e.message) || '생성에 실패했습니다.';
        st.className = 'mfield-st bad';
        goBtn.disabled = false;
      }
    };
    ft.append(cBtn, goBtn);
    dlg.append(hd, body, ft);
    document.body.append(dlg);
    dlg.showModal();
  }

  /* ==================== Sub-tab 2: 현장별 공정 S-Curve · 진도 추이 ==================== */
  function buildSvgLineChart({ labels, series, yMax = 100, todayIdx = -1, height = 250 }) {
    const W = 760, H = height, padL = 46, padR = 24, padT = 22, padB = 34;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const n = Math.max(1, labels.length);
    const xAt = (i) => padL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    const yAt = (v) => padT + plotH - (Math.max(0, Math.min(yMax, Number(v) || 0)) / yMax) * plotH;

    let svg = `<svg viewBox="0 0 ${W} ${H}" class="wr-svg" role="img" aria-label="공정율 S-Curve 차트">`;
    // Grid lines
    for (let g = 0; g <= 5; g++) {
      const val = Math.round((yMax / 5) * g);
      const y = yAt(val);
      svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--rule)" stroke-dasharray="${g === 0 ? '' : '3,3'}"/>`;
      svg += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${val}%</text>`;
    }
    // Today vertical line
    if (todayIdx >= 0 && todayIdx < n) {
      const tx = xAt(todayIdx);
      svg += `<line x1="${tx}" y1="${padT}" x2="${tx}" y2="${H - padB}" stroke="var(--late)" stroke-width="1.5" stroke-dasharray="4,3"/>`;
      svg += `<text x="${tx + 4}" y="${padT + 12}" font-size="10.5" font-weight="700" fill="var(--late)">오늘</text>`;
    }
    // X axis labels (skip if dense)
    const step = n > 10 ? Math.ceil(n / 8) : 1;
    labels.forEach((lb, i) => {
      if (i % step !== 0 && i !== n - 1) return;
      svg += `<text x="${xAt(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="var(--muted)">${lb}</text>`;
    });
    // Series lines + dots
    series.forEach((sr, sIdx) => {
      const pts = [];
      sr.values.forEach((v, i) => {
        if (v != null && Number.isFinite(Number(v))) pts.push({ x: xAt(i), y: yAt(v), v: Number(v), i });
      });
      if (!pts.length) return;
      const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
      svg += `<path d="${d}" fill="none" stroke="${sr.color}" stroke-width="${sr.width || 2.5}" ${sr.dash ? `stroke-dasharray="${sr.dash}"` : ''}/>`;
      pts.forEach((p, idx) => {
        svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${sr.color}" stroke="var(--surface)" stroke-width="1.5"><title>${sr.name} (${labels[p.i]}): ${p.v}%</title></circle>`;
        if (pts.length <= 8 || idx === pts.length - 1) {
          const dy = sIdx === 0 ? -9 : 15;
          svg += `<text x="${p.x.toFixed(1)}" y="${(p.y + dy).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="600" fill="${sr.color}">${p.v}%</text>`;
        }
      });
    });
    svg += '</svg>';
    return svg;
  }

  function renderScurveTab(wrap) {
    // Part A: Site Weekly Progress Series (from weekly_sections)
    const secA = h('section', 'dbox');
    const hdA = h('div', 'dsec');
    hdA.append(h('h3', '', '1. 현장별 주간 진도율 추이 (공기경과율 vs 실적 공정율)'), h('span', 'note', '주간업무보고에 입력된 현장 공정율 기준'));
    secA.append(hdA);

    if (!WR.scurve.length) {
      secA.append(h('div', 'note', '아직 누적된 현장 공정율 데이터가 없습니다.'));
    } else {
      // Comparison table of latest point per site
      const tbl = h('table', 'dt');
      const th = h('tr');
      ['현장명', '기준 주차', '공기경과율', '실적 공정율', '진도 편차', '전주 대비', '진도 막대'].forEach((t) => th.append(h('th', '', t)));
      const thead = h('thead'); thead.append(th); tbl.append(thead);
      const tbody = h('tbody');
      WR.scurve.forEach((site) => {
        const last = site.points[site.points.length - 1];
        const prev = site.points.length > 1 ? site.points[site.points.length - 2] : null;
        const gap = (last.elapsedPct != null && last.progressPct != null) ? (last.progressPct - last.elapsedPct) : null;
        const delta = (prev && prev.progressPct != null && last.progressPct != null) ? (last.progressPct - prev.progressPct) : null;
        const tr = h('tr');
        tr.style.cursor = 'pointer';
        tr.onclick = () => { WR.scurveSite = site.key; renderWeekly(); };
        const barCell = h('td');
        const barWrap = h('div', 'wr-pbar');
        const elMark = h('i', 'wr-pbar-el'); elMark.style.left = `${Math.min(100, last.elapsedPct || 0)}%`;
        const prFill = h('span', 'wr-pbar-pr'); prFill.style.width = `${Math.min(100, last.progressPct || 0)}%`;
        barWrap.append(prFill, elMark);
        barCell.append(barWrap);

        const gTd = h('td', 'mono ' + (gap != null && gap < -5 ? 'wr-bad' : gap != null && gap < 0 ? 'wr-warn' : 'wr-ok'),
          gap != null ? `${gap >= 0 ? '+' : ''}${gap.toFixed(2)}%p` : '-');
        const dTd = h('td', 'mono', delta != null ? `${delta >= 0 ? '+' : ''}${delta.toFixed(2)}%p` : '-');
        tr.append(
          h('td', '', site.name),
          h('td', 'mono', last.week),
          h('td', 'mono', last.elapsedPct != null ? `${last.elapsedPct}%` : '-'),
          h('td', 'mono', last.progressPct != null ? `${last.progressPct}%` : '-'),
          gTd,
          dTd,
          barCell
        );
        tbody.append(tr);
      });
      tbl.append(tbody);
      const tw = h('div', 'dtwrap'); tw.append(tbl);
      secA.append(tw);

      // Site selector chips + Dual-line SVG chart
      const chips = h('div', 'chips wr-schips');
      if (WR.scurveSite === 'all' || !WR.scurve.some((s) => s.key === WR.scurveSite)) {
        WR.scurveSite = WR.scurve[0].key;
      }
      WR.scurve.forEach((site) => {
        const b = h('button', '', site.name);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(WR.scurveSite === site.key));
        b.onclick = () => { WR.scurveSite = site.key; renderWeekly(); };
        chips.append(b);
      });
      secA.append(chips);

      const active = WR.scurve.find((s) => s.key === WR.scurveSite) || WR.scurve[0];
      const leg = h('div', 'wr-leg');
      leg.innerHTML = '<span><i style="background:#14213a;border-top:2px dashed #14213a"></i>공기경과율 (%)</span>'
        + '<span><i style="background:#2563eb"></i>실적 공정율 (%)</span>';
      const svgBox = h('div', 'wr-svgbox');
      const maxVal = Math.max(10, ...active.points.flatMap((p) => [Number(p.elapsedPct || 0), Number(p.progressPct || 0)]));
      const yMaxAuto = maxVal <= 15 ? 20 : maxVal <= 40 ? 50 : 100;
      svgBox.innerHTML = buildSvgLineChart({
        labels: active.points.map((p) => p.week.slice(5)),
        yMax: yMaxAuto,
        series: [
          { name: '공기경과율', color: '#475569', dash: '6,4', width: 2, values: active.points.map((p) => p.elapsedPct) },
          { name: '실적 공정율', color: '#2563eb', width: 3, values: active.points.map((p) => p.progressPct) },
        ],
      });
      secA.append(leg, svgBox);
    }
    wrap.append(secA);

    // Part B: PM Schedule Planned vs Actual Cumulative S-Curve
    const secB = h('section', 'dbox');
    const hdB = h('div', 'dsec');
    hdB.append(h('h3', '', '2. 사업 일정표 기반 계획 vs 실적 누적 S-Curve'), h('span', 'note', '프로젝트 일정표(종료일 · 완료일 기준) 자동 산출'));
    secB.append(hdB);

    const projs = (typeof PROJECTS !== 'undefined' && Array.isArray(PROJECTS)) ? PROJECTS : [];
    const validProjs = projs.filter((p) => {
      try { const s = projSummary(p); return s && s.n > 0; } catch (_) { return false; }
    });
    if (!validProjs.length) {
      secB.append(h('div', 'note', '업무가 등록된 사업이 없습니다.'));
    } else {
      if (!WR.scurveProj || !validProjs.includes(WR.scurveProj)) WR.scurveProj = validProjs[0];
      const pSel = h('select');
      pSel.setAttribute('aria-label', 'S-Curve 사업 선택');
      validProjs.forEach((p) => { const o = h('option', '', p); o.value = p; pSel.append(o); });
      pSel.value = WR.scurveProj;
      pSel.onchange = () => { WR.scurveProj = pSel.value; renderWeekly(); };
      const topRow = h('div', 'rowx'); topRow.style.marginBottom = '10px';
      topRow.append(h('span', 'note', '대상 사업'), pSel);
      secB.append(topRow);

      const s = projSummary(WR.scurveProj);
      const leaves = s.ids.filter((id) => s.R[id] && !s.R[id].grp).map((id) => ({ t: s.b.T[id], r: s.R[id] }));
      let minD = Infinity, maxD = -Infinity;
      leaves.forEach(({ r }) => {
        if (Number.isFinite(r.S)) minD = Math.min(minD, r.S);
        if (Number.isFinite(r.E)) maxD = Math.max(maxD, r.E);
        if (Number.isFinite(r.e)) maxD = Math.max(maxD, r.e);
      });
      if (Number.isFinite(minD) && Number.isFinite(maxD) && maxD >= minD) {
        const span = Math.max(7, maxD - minD);
        const stepDays = span > 180 ? 14 : 7;
        const buckets = [];
        for (let d = minD; d <= maxD; d += stepDays) buckets.push(d);
        if (buckets[buckets.length - 1] < maxD) buckets.push(maxD);
        const tot = leaves.length;
        const todayNum = typeof NOW !== 'undefined' ? NOW : Math.floor(Date.now() / 864e5);
        let todayIdx = -1;
        const planVals = [], actVals = [];
        buckets.forEach((bd, idx) => {
          if (todayIdx < 0 && bd >= todayNum) todayIdx = idx;
          const pCnt = leaves.filter(({ r }) => r.E <= bd).length;
          planVals.push(Number(((pCnt / tot) * 100).toFixed(1)));
          if (bd <= todayNum + stepDays) {
            const aCnt = leaves.filter(({ t, r }) => {
              if (r.st !== 'done') return false;
              const dd = t.doneDate && typeof day === 'function' ? day(t.doneDate) : r.e;
              return dd <= bd;
            }).length;
            actVals.push(Number(((aCnt / tot) * 100).toFixed(1)));
          } else {
            actVals.push(null);
          }
        });
        const legB = h('div', 'wr-leg');
        legB.innerHTML = '<span><i style="background:#64748b;border-top:2px dashed #64748b"></i>계획 누적 완료율 (%)</span>'
          + '<span><i style="background:#2e7d5b"></i>실적 누적 완료율 (%)</span>';
        const svgB = h('div', 'wr-svgbox');
        svgB.innerHTML = buildSvgLineChart({
          labels: buckets.map((bd) => (typeof iso === 'function' ? iso(bd).slice(5) : String(bd))),
          series: [
            { name: '계획 누적', color: '#64748b', dash: '6,4', width: 2, values: planVals },
            { name: '실적 누적', color: '#2e7d5b', width: 3, values: actVals },
          ],
          todayIdx,
        });
        secB.append(legB, svgB);
      }
    }
    wrap.append(secB);
  }

  /* ==================== Sub-tab 3: 주간 회의 안건 자동 정리 ==================== */
  function renderAgendaTab(wrap) {
    const box = h('section', 'dbox');
    const hd = h('div', 'dsec');
    hd.append(h('h3', '', '주간 회의 안건 자동 정리'), h('span', 'note', '주간보고 현안 · 현장 진도 편차 · 기한 초과 업무 · A급 오류 · 대기 협의를 자동 취합합니다'));
    const bGen = h('button', '', '최신 데이터 다시 취합'); bGen.type = 'button';
    const bAi = h('button', '', '✦ AI(Opus 5.6) 1페이지 회의록 정리'); bAi.type = 'button';
    const bCopy = h('button', 'primary', '회의 안건 복사'); bCopy.type = 'button';
    hd.append(h('span', 'grow'), bGen, bAi, bCopy);
    box.append(hd);

    const kpiRow = h('div', 'wr-agkpis');
    const ta = h('textarea', 'wr-ta wr-agta');
    ta.rows = 20;
    ta.setAttribute('aria-label', '주간 회의 안건');
    ta.value = WR.agendaText || '회의 안건을 취합하는 중입니다...';

    const drawCounts = () => {
      kpiRow.replaceChildren();
      const c = WR.agendaCounts;
      if (!c) return;
      [
        ['현장 공정 비교', `${c.siteGaps || 0}곳`],
        ['주간보고 현안', `${c.wrIssues || 0}건`],
        ['기한 초과 업무', `${c.overdue || 0}건`],
        ['미결 A급 오류', `${c.openAIssues || 0}건`],
        ['대기 협의 요청', `${c.waitRequests || 0}건`],
      ].forEach(([k, v]) => {
        const ch = h('span', 'wr-agchip');
        ch.append(h('span', 'note', k + ' '), h('b', 'mono', v));
        kpiRow.append(ch);
      });
    };

    const loadAgenda = async (useAi) => {
      bGen.disabled = true; bAi.disabled = true;
      ta.value = useAi ? 'Claude Opus 5.6이 핵심 의사결정 안건과 담당자별 액션아이템을 정리하는 중입니다...' : '최신 보드 · 주간보고 데이터를 집계하는 중입니다...';
      try {
        const r = await api('wr_meeting_agenda', { weekStart: WR.curWeek, useAi: !!useAi }, { flow: useAi ? 'AI 주간 회의 안건' : '주간 회의 안건' });
        WR.agendaText = r.text || '';
        WR.agendaCounts = r.counts || null;
        ta.value = WR.agendaText;
        drawCounts();
        if (typeof setSave === 'function') {
          setSave(r.aiPolished ? `AI 회의 안건을 정리했습니다 (비용 $${r.aiCost || 0})` : '주간 회의 안건을 자동 취합했습니다.');
        }
      } catch (e) {
        ta.value = '안건 생성 실패: ' + ((e && e.message) || '');
        if (typeof setSave === 'function') setSave(e.message || '안건 생성 실패', true);
      } finally {
        bGen.disabled = false; bAi.disabled = false;
      }
    };

    bGen.onclick = () => loadAgenda(false);
    bAi.onclick = () => loadAgenda(true);
    bCopy.onclick = () => {
      if (typeof copyText === 'function') copyText(ta.value, '주간 회의 안건을 복사했습니다. 회의록이나 Zalo에 바로 붙여 넣으세요.');
      else navigator.clipboard.writeText(ta.value);
    };

    drawCounts();
    box.append(kpiRow, ta);
    wrap.append(box);
    if (!WR.agendaText) loadAgenda(false);
  }

  /* ==================== 4. 설계도서 엑셀(.xlsx / .csv) 일괄 업로드 모달 ==================== */
  function openDesignExcelUpload(siteId, defaultKind) {
    if (!wrAllowed()) return;
    let dlg = document.getElementById('d-xls-dlg');
    if (dlg) dlg.remove();
    dlg = h('dialog', 'wr-xlsdlg');
    dlg.id = 'd-xls-dlg';
    dlg.setAttribute('aria-label', '설계도서 엑셀 일괄 업로드');

    const hd = h('div', 'mfield-hd');
    hd.append(h('b', '', `설계도서 엑셀 일괄 업로드 (${siteId})`), h('span', 'grow'));
    const xb = h('button', 'icon', '✕'); xb.type = 'button'; xb.onclick = () => dlg.close();
    hd.append(xb);

    const body = h('div', 'mfield-body');
    const bar = h('div', 'rowx'); bar.style.flexWrap = 'wrap'; bar.style.gap = '8px';
    const kSel = h('select');
    [['drawing', '도면목록 (drawing)'], ['issue', '오류대장 (issue)'], ['permit', '인허가 (permit)']].forEach(([v, l]) => {
      const o = h('option', '', l); o.value = v; kSel.append(o);
    });
    kSel.value = ['drawing', 'issue', 'permit'].includes(defaultKind) ? defaultKind : 'drawing';

    const bTpl = h('button', '', '표준 엑셀 양식 내려받기 (.xlsx)'); bTpl.type = 'button';
    bTpl.onclick = async () => {
      bTpl.disabled = true;
      try {
        const r = await api('d_excel_template', {}, { flow: '설계 양식 다운로드' });
        b64Download(r.dataB64, r.fileName, r.mime);
        if (typeof setSave === 'function') setSave('설계도서 표준 엑셀 양식을 내려받았습니다.');
      } catch (e) {
        if (typeof setSave === 'function') setSave(e.message || '양식 다운로드 실패', true);
      } finally { bTpl.disabled = false; }
    };

    const fIn = h('input'); fIn.type = 'file'; fIn.accept = '.xlsx,.csv';
    bar.append(h('span', 'note', '업로드 대상'), kSel, bTpl);

    const st = h('div', 'mfield-st', '1) 표준 양식을 내려받아 작성한 뒤 2) .xlsx 또는 .csv 파일을 선택하세요.');
    const tblBox = h('div', 'wr-xlsprev');
    body.append(bar, fIn, st, tblBox);

    const ft = h('div', 'mfield-ft');
    const cBtn = h('button', '', '닫기'); cBtn.type = 'button'; cBtn.onclick = () => dlg.close();
    const goBtn = h('button', 'primary', '선택 항목 일괄 등록'); goBtn.type = 'button'; goBtn.disabled = true;
    ft.append(cBtn, goBtn);

    dlg.append(hd, body, ft);
    document.body.append(dlg);
    dlg.showModal();
    dlg.addEventListener('click', (ev) => { if (ev.target === dlg) dlg.close(); });

    let parsedRows = [];

    const updateGo = () => {
      const n = parsedRows.filter((r) => r._chk).length;
      goBtn.disabled = n === 0;
      goBtn.textContent = n ? `선택 항목 일괄 등록 (${n}건)` : '선택 항목 일괄 등록';
    };

    fIn.onchange = async () => {
      const f = fIn.files && fIn.files[0];
      if (!f) return;
      st.textContent = '엑셀 파일을 분석 · 중복 검사하는 중...';
      st.className = 'mfield-st';
      tblBox.replaceChildren();
      parsedRows = [];
      updateGo();
      try {
        const b64 = await blobToB64(f);
        const r = await api('d_excel_parse', { project: siteId, kind: kSel.value, fileName: f.name, dataB64: b64 }, { flow: '설계 엑셀 분석' });
        parsedRows = (r.rows || []).map((row) => Object.assign({}, row, { _chk: row.state === 'ok' }));
        st.textContent = `총 ${r.total}행 분석 완료: 정상 ${r.validCount}건 · 중복 ${r.dupCount}건 · 오류 ${r.errorCount}건`;

        const t = h('table', 'dt');
        const tr0 = h('tr');
        ['', '행', '판정', '제목 / 항목', '세부 정보'].forEach((x) => tr0.append(h('th', '', x)));
        const thd = h('thead'); thd.append(tr0); t.append(thd);
        const tb = h('tbody');
        parsedRows.forEach((row) => {
          const tr = h('tr');
          const cb = h('input'); cb.type = 'checkbox'; cb.checked = row._chk; cb.disabled = row.state === 'error';
          cb.onchange = () => { row._chk = cb.checked; updateGo(); };
          const td0 = h('td'); td0.append(cb);
          const tagCls = row.state === 'ok' ? 'ok' : row.state === 'dup' ? 'chk' : 'warn';
          const tagLb = row.state === 'ok' ? '정상' : row.state === 'dup' ? '중복' : '오류';
          const d = row.data || {};
          const detail = row.errors && row.errors.length
            ? row.errors.join(', ')
            : [d.discipline, d.stage, d.number, d.revision, d.priority ? d.priority + '급' : '', d.category, d.status].filter(Boolean).join(' · ');
          const tdSt = h('td');
          const sp = h('span', 'dtag ' + tagCls, tagLb);
          tdSt.append(sp);
          tr.append(td0, h('td', 'mono', String(row.rowNo)), tdSt, h('td', '', d.title || '(제목 없음)'), h('td', 'note', detail));
          tb.append(tr);
        });
        t.append(tb);
        const tw = h('div', 'dtwrap'); tw.append(t);
        tblBox.append(tw);
        updateGo();
      } catch (e) {
        st.textContent = (e && e.message) || '엑셀 분석에 실패했습니다.';
        st.className = 'mfield-st bad';
      }
    };

    goBtn.onclick = async () => {
      const pick = parsedRows.filter((r) => r._chk);
      if (!pick.length) return;
      goBtn.disabled = true;
      st.textContent = `${pick.length}건 일괄 등록 중...`;
      try {
        const records = pick.map((r) => ({ id: '', project: r.project, kind: r.kind, data: r.data }));
        const res = await api('d_save_many', { records }, { flow: '설계 엑셀 일괄 등록' });
        const added = (res && Array.isArray(res.items)) ? res.items : [];
        if (typeof DS !== 'undefined' && Array.isArray(DS.recs)) {
          added.forEach((rec) => DS.recs.push(rec));
          if (typeof dFinalReset === 'function') dFinalReset();
          if (typeof brdCacheSaveDs === 'function') brdCacheSaveDs();
          if (typeof renderDesign === 'function') renderDesign();
        }
        if (typeof setSave === 'function') setSave(`[엑셀 일괄 업로드] ${siteId}에 ${added.length}건을 등록했습니다.`);
        dlg.close();
      } catch (e) {
        st.textContent = '일괄 등록 실패: ' + ((e && e.message) || '');
        st.className = 'mfield-st bad';
        goBtn.disabled = false;
      }
    };
  }

  window.showWeekly = showWeekly;
  window.wrSyncTab = wrSyncTab;
  window.openDesignExcelUpload = openDesignExcelUpload;
})();
