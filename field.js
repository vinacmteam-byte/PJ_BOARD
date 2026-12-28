/* field.js : 모바일 현장 원클릭 모드 (R06)
   - 모바일(<=768px) 하단 엄지 퀵바(#mbar): 할 일 · 설계도서 · [+ 현장 등록] · LL 사례 · 요청함
   - 30초 현장 사진 등록 시트(#mfield):
     1) 설계도서 현장 검토의견 · 오류 (카메라 사진 자동 리사이즈 -> Drive 업로드 -> d_save)
     2) Lessons Learned 현장 사례 (카메라 사진 최대 4장 + 썸네일 자동 생성 -> ll_up_* -> ll_save)
   - PC 데스크톱(>768px)에서는 하단 바를 숨겨 기존 화면을 건드리지 않으며, window.openFieldQuick()으로 언제든 호출 가능 */
(function () {
  'use strict';

  const LAST_DS_KEY = 'decv_field_last_ds';
  const LAST_LL_KEY = 'decv_field_last_ll';
  const LL_DISCS = [
    ['ARCH', '건축'], ['STR', '구조'], ['CW', '커튼월 · 외장'], ['INT', '인테리어 · 마감'],
    ['MEP_M', '기계'], ['MEP_E', '전기'], ['MEP_P', '위생 · 배수'], ['FIRE', '소방'],
    ['LAND', '조경'], ['CIVIL', '토목'], ['TEMP', '가설'], ['MGMT', '현장운영'],
  ];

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

  function fileToBase64(blob) {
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

  /** 모바일 고해상도 카메라 사진을 최대 maxDim px JPEG로 자동 축소 (4G 현장 업로드 속도 최적화) */
  function resizeImage(file, maxDim, quality) {
    return new Promise((resolve) => {
      if (!file || !/^image\//i.test(file.type || '')) {
        resolve({ blob: file, width: 0, height: 0, name: file ? file.name : 'photo.jpg', mime: (file && file.type) || 'image/jpeg' });
        return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        let w = img.naturalWidth || img.width || 0;
        let ht = img.naturalHeight || img.height || 0;
        if (!w || !ht) {
          resolve({ blob: file, width: 0, height: 0, name: file.name || 'photo.jpg', mime: file.type || 'image/jpeg' });
          return;
        }
        const scale = Math.min(1, maxDim / Math.max(w, ht));
        const tw = Math.max(1, Math.round(w * scale));
        const th = Math.max(1, Math.round(ht * scale));
        const cv = document.createElement('canvas');
        cv.width = tw;
        cv.height = th;
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, tw, th);
        cv.toBlob((blob) => {
          const base = String(file.name || 'site_photo').replace(/\.[^.]+$/, '');
          resolve({
            blob: blob || file,
            width: tw,
            height: th,
            name: base + '.jpg',
            mime: 'image/jpeg',
          });
        }, 'image/jpeg', quality);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ blob: file, width: 0, height: 0, name: file.name || 'photo.jpg', mime: file.type || 'image/jpeg' });
      };
      img.src = url;
    });
  }

  async function uploadDesignPhoto(site, file, onMsg) {
    if (onMsg) onMsg('사진 최적화 중...');
    const opt = await resizeImage(file, 1600, 0.84);
    const b64 = await fileToBase64(opt.blob);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '');
    const fname = `현장사진_${stamp}_${opt.name}`;
    if (onMsg) onMsg('드라이브 업로드 준비 중...');
    const st = await api('d_up_start', {
      project: site,
      name: fname,
      mime: opt.mime,
      size: opt.blob.size,
      origin: location.origin,
    }, { flow: '현장 사진 업로드' });
    if (onMsg) onMsg('드라이브로 사진 전송 중...');
    const res = await api('d_up_chunk', {
      upload: st.upload,
      start: 0,
      data: b64,
    }, { flow: '현장 사진 업로드' });
    if (!res || !res.done) throw new Error('사진 업로드가 완료되지 않았습니다.');
    return res;
  }

  async function uploadLlPhoto(siteId, file, caption, onMsg) {
    if (onMsg) onMsg('사진 최적화 중...');
    const opt = await resizeImage(file, 1600, 0.84);
    const thumb = await resizeImage(file, 360, 0.72);
    const [b64, thumbB64] = await Promise.all([fileToBase64(opt.blob), fileToBase64(thumb.blob)]);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '');
    const fname = `ll_${stamp}_${opt.name}`;
    if (onMsg) onMsg('Lessons Learned 드라이브 전송 중...');
    const st = await api('ll_up_start', {
      site_id: siteId,
      name: fname,
      mime: 'image/jpeg',
      size: opt.blob.size,
      width: opt.width,
      height: opt.height,
      kind: 'PHOTO',
      caption: caption || '',
    }, { flow: '현장 사례 사진 업로드' });
    const res = await api('ll_up_chunk', {
      upload_id: st.upload_id,
      start: 0,
      data: b64,
      thumb_data: thumbB64,
    }, { flow: '현장 사례 사진 업로드' });
    if (!res || !res.done || !res.attachment) throw new Error('사례 사진 업로드에 실패했습니다.');
    return res.attachment;
  }

  function ensureBottomBar() {
    let bar = document.getElementById('mbar');
    if (bar) return bar;
    bar = h('nav', 'mbar');
    bar.id = 'mbar';
    bar.setAttribute('aria-label', '모바일 현장 빠른 메뉴');
    bar.hidden = true;

    const mk = (id, icon, label, cls, onClick) => {
      const b = h('button', 'mbar-btn' + (cls ? ' ' + cls : ''));
      b.type = 'button';
      b.id = id;
      b.append(h('span', 'mbar-ic', icon), h('span', 'mbar-lb', label));
      b.onclick = onClick;
      return b;
    };

    const bTodo = mk('mb-todo', '✓', '할 일', '', () => {
      if (typeof showHome === 'function') showHome();
      setTimeout(() => {
        const el = document.getElementById('today-mine') || document.getElementById('home');
        if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    });
    const bDs = mk('mb-ds', '📋', '도서', '', () => {
      if (typeof showDesign === 'function') showDesign();
    });
    const bAdd = mk('mb-add', '+', '현장 등록', 'mbar-fab', () => openFieldQuick());
    const bLl = mk('mb-ll', '💡', 'LL 사례', '', () => {
      if (typeof llShow === 'function') llShow();
    });
    const bReq = mk('mb-req', '✉', '요청함', '', () => {
      const rb = document.getElementById('reqbtn');
      if (rb) rb.click();
    });

    bar.append(bTodo, bDs, bAdd, bLl, bReq);
    document.body.append(bar);
    return bar;
  }

  function syncBottomBar() {
    const bar = ensureBottomBar();
    const gate = document.getElementById('authgate');
    const gateOpen = !!(gate && !gate.hidden);
    const authed = isAuthed() && !gateOpen;
    bar.hidden = !authed;
    document.body.classList.toggle('has-mbar', authed);
    if (!authed) return;

    const ext = isExternal();
    const bTodo = document.getElementById('mb-todo');
    const bDs = document.getElementById('mb-ds');
    const bLl = document.getElementById('mb-ll');
    const bReq = document.getElementById('mb-req');
    if (bTodo) bTodo.hidden = ext;
    if (bLl) bLl.hidden = ext;
    if (bReq) bReq.hidden = ext;

    const cur = typeof view !== 'undefined' ? view : 'home';
    if (bTodo) bTodo.setAttribute('aria-current', cur === 'home' || cur === 'board' ? 'page' : 'false');
    if (bDs) bDs.setAttribute('aria-current', cur === 'design' ? 'page' : 'false');
    if (bLl) bLl.setAttribute('aria-current', cur === 'lessons' ? 'page' : 'false');
  }

  async function ensureDesignSites() {
    if (typeof DS !== 'undefined' && Array.isArray(DS.recs) && DS.recs.length) {
      return DS.recs.filter((r) => r.kind === 'project').sort((a, b) => (a.id < b.id ? -1 : 1));
    }
    if (typeof loadDesign === 'function') {
      try { await loadDesign(); } catch (_) {}
    }
    if (typeof DS !== 'undefined' && Array.isArray(DS.recs)) {
      return DS.recs.filter((r) => r.kind === 'project').sort((a, b) => (a.id < b.id ? -1 : 1));
    }
    return [];
  }

  async function ensureLlSites() {
    if (typeof LL_STATE !== 'undefined' && Array.isArray(LL_STATE.sites) && LL_STATE.sites.length) {
      return LL_STATE.sites.filter((s) => s.status !== 'archived');
    }
    try {
      const r = await api('ll_sites', {}, { flow: '현장 목록 조회', bg: true });
      if (r && Array.isArray(r.sites)) {
        if (typeof LL_STATE !== 'undefined') LL_STATE.sites = r.sites;
        return r.sites.filter((s) => s.status !== 'archived');
      }
    } catch (_) {}
    return [];
  }

  async function openFieldQuick(initialMode) {
    if (!isAuthed()) return;
    const ext = isExternal();
    let mode = initialMode || (typeof view !== 'undefined' && view === 'lessons' && !ext ? 'll' : 'ds');
    if (ext) mode = 'ds';

    let dlg = document.getElementById('mfield');
    if (dlg) dlg.remove();
    dlg = h('dialog', 'mfield-dlg');
    dlg.id = 'mfield';
    dlg.setAttribute('aria-label', '현장 30초 빠른 등록');

    const head = h('div', 'mfield-hd');
    head.append(h('b', '', '현장 30초 빠른 등록'), h('span', 'grow'));
    const closeBtn = h('button', 'icon', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '닫기');
    closeBtn.onclick = () => dlg.close();
    head.append(closeBtn);

    const tabs = h('div', 'mfield-tabs');
    const tDs = h('button', '', '검토의견 · 오류 (도서)');
    tDs.type = 'button';
    const tLl = h('button', '', '현장 사례 (Lessons Learned)');
    tLl.type = 'button';
    if (ext) tLl.hidden = true;
    tabs.append(tDs, tLl);

    const body = h('div', 'mfield-body');
    const status = h('div', 'mfield-st');
    status.setAttribute('role', 'status');
    const foot = h('div', 'mfield-ft');
    const cancelBtn = h('button', '', '취소');
    cancelBtn.type = 'button';
    cancelBtn.onclick = () => dlg.close();
    const saveBtn = h('button', 'primary', '바로 등록');
    saveBtn.type = 'button';
    foot.append(cancelBtn, saveBtn);

    dlg.append(head, tabs, body, status, foot);
    document.body.append(dlg);
    dlg.showModal();
    dlg.addEventListener('click', (ev) => {
      if (ev.target === dlg) dlg.close();
    });

    let busy = false;
    let dsSites = [];
    let llSites = [];
    let pickedFiles = [];
    let activeForm = null;

    const setMsg = (txt, isErr) => {
      status.textContent = txt || '';
      status.className = 'mfield-st' + (isErr ? ' bad' : '');
    };

    const renderMode = () => {
      tDs.setAttribute('aria-pressed', String(mode === 'ds'));
      tLl.setAttribute('aria-pressed', String(mode === 'll'));
      body.replaceChildren();
      pickedFiles = [];
      setMsg('');

      if (mode === 'ds') {
        const siteSel = h('select');
        dsSites.forEach((s) => {
          const o = h('option', '', s.id + (s.data && s.data.name && s.data.name !== s.id ? ' · ' + s.data.name : ''));
          o.value = s.id;
          siteSel.append(o);
        });
        const savedSite = (typeof DS !== 'undefined' && DS.site) || localStorage.getItem(LAST_DS_KEY) || '';
        if (savedSite && dsSites.some((s) => s.id === savedSite)) siteSel.value = savedSite;

        const kindSel = h('select');
        [['comment', '검토의견'], ['issue', '오류 (불일치)']].forEach(([v, l]) => {
          const o = h('option', '', l); o.value = v; kindSel.append(o);
        });
        const priSel = h('select');
        [['A', 'A급 (중요)'], ['B', 'B급 (보통)'], ['C', 'C급 (경미)']].forEach(([v, l]) => {
          const o = h('option', '', l); o.value = v; priSel.append(o);
        });
        priSel.value = 'B';

        const locIn = h('input');
        locIn.type = 'text';
        locIn.placeholder = '예: A동 B1층 Grid X3-Y4';
        const titleIn = h('input');
        titleIn.type = 'text';
        titleIn.placeholder = '핵심 지적 · 확인 사항 한 줄 요약 (필수)';
        const memoIn = h('textarea');
        memoIn.rows = 3;
        memoIn.placeholder = '현장 확인 내용 및 설계사 요청 사항';

        const photoIn = h('input');
        photoIn.type = 'file';
        photoIn.accept = 'image/*';
        photoIn.setAttribute('capture', 'environment');
        photoIn.hidden = true;
        const photoBtn = h('button', 'mfield-cam', '📷 현장 사진 촬영 / 첨부 (선택)');
        photoBtn.type = 'button';
        const preview = h('div', 'mfield-previews');
        photoBtn.onclick = () => photoIn.click();
        photoIn.onchange = () => {
          const f = photoIn.files && photoIn.files[0];
          if (!f) return;
          pickedFiles = [f];
          preview.replaceChildren();
          const img = h('img', 'mfield-thumb');
          img.src = URL.createObjectURL(f);
          img.alt = f.name;
          const rm = h('button', 'icon', '삭제');
          rm.type = 'button';
          rm.onclick = () => { pickedFiles = []; photoIn.value = ''; preview.replaceChildren(); };
          const chip = h('div', 'mfield-pchip');
          chip.append(img, h('span', 'note', f.name), rm);
          preview.append(chip);
        };

        const row1 = h('div', 'mfield-row2');
        const g1 = h('label', 'mfield-fld'); g1.append(h('span', '', '현장'), siteSel);
        const g2 = h('label', 'mfield-fld'); g2.append(h('span', '', '구분'), kindSel);
        row1.append(g1, g2);

        const row2 = h('div', 'mfield-row2');
        const g3 = h('label', 'mfield-fld'); g3.append(h('span', '', '중요도'), priSel);
        const g4 = h('label', 'mfield-fld'); g4.append(h('span', '', '위치 (동·층·Grid)'), locIn);
        row2.append(g3, g4);

        const g5 = h('label', 'mfield-fld'); g5.append(h('span', '', '제목 *'), titleIn);
        const g6 = h('label', 'mfield-fld'); g6.append(h('span', '', '상세 내용'), memoIn);
        const g7 = h('div', 'mfield-fld'); g7.append(photoIn, photoBtn, preview);

        body.append(row1, row2, g5, g6, g7);
        activeForm = { siteSel, kindSel, priSel, locIn, titleIn, memoIn };
      } else {
        const siteSel = h('select');
        llSites.forEach((s) => {
          const o = h('option', '', (s.name || s.site_id) + ' (' + s.site_id.toUpperCase() + ')');
          o.value = s.site_id;
          siteSel.append(o);
        });
        const savedLl = localStorage.getItem(LAST_LL_KEY) || '';
        if (savedLl && llSites.some((s) => s.site_id === savedLl)) siteSel.value = savedLl;

        const typeSel = h('select');
        [['실패사례', '실패사례 (재발 방지)'], ['우수사례', '우수사례 (VE · 개선)']].forEach(([v, l]) => {
          const o = h('option', '', l); o.value = v; typeSel.append(o);
        });
        const discSel = h('select');
        LL_DISCS.forEach(([v, l]) => {
          const o = h('option', '', l); o.value = v; discSel.append(o);
        });

        const locIn = h('input');
        locIn.type = 'text';
        locIn.placeholder = '예: 지상 3층 슬래브 / 지하 주차장 램프';
        const titleIn = h('input');
        titleIn.type = 'text';
        titleIn.placeholder = '사례 제목 한 줄 요약 (필수)';
        const probIn = h('textarea');
        probIn.rows = 2;
        probIn.placeholder = '현장에서 발생한 문제 또는 확인 사항';
        const solIn = h('textarea');
        solIn.rows = 2;
        solIn.placeholder = '조치 결과 및 향후 프로젝트 적용 대책';

        const photoIn = h('input');
        photoIn.type = 'file';
        photoIn.accept = 'image/*';
        photoIn.multiple = true;
        photoIn.setAttribute('capture', 'environment');
        photoIn.hidden = true;
        const photoBtn = h('button', 'mfield-cam', '📷 현장 사진 촬영 / 첨부 (최대 4장)');
        photoBtn.type = 'button';
        const preview = h('div', 'mfield-previews');
        const redrawPre = () => {
          preview.replaceChildren();
          pickedFiles.forEach((f, idx) => {
            const img = h('img', 'mfield-thumb');
            img.src = URL.createObjectURL(f);
            img.alt = f.name;
            const rm = h('button', 'icon', '삭제');
            rm.type = 'button';
            rm.onclick = () => { pickedFiles.splice(idx, 1); redrawPre(); };
            const chip = h('div', 'mfield-pchip');
            chip.append(img, h('span', 'note', f.name), rm);
            preview.append(chip);
          });
        };
        photoBtn.onclick = () => photoIn.click();
        photoIn.onchange = () => {
          const add = Array.from(photoIn.files || []);
          for (const f of add) {
            if (pickedFiles.length >= 4) break;
            pickedFiles.push(f);
          }
          photoIn.value = '';
          redrawPre();
        };

        const row1 = h('div', 'mfield-row2');
        const g1 = h('label', 'mfield-fld'); g1.append(h('span', '', '현장'), siteSel);
        const g2 = h('label', 'mfield-fld'); g2.append(h('span', '', '구분'), typeSel);
        row1.append(g1, g2);

        const row2 = h('div', 'mfield-row2');
        const g3 = h('label', 'mfield-fld'); g3.append(h('span', '', '공종'), discSel);
        const g4 = h('label', 'mfield-fld'); g4.append(h('span', '', '위치'), locIn);
        row2.append(g3, g4);

        const g5 = h('label', 'mfield-fld'); g5.append(h('span', '', '제목 *'), titleIn);
        const g6 = h('label', 'mfield-fld'); g6.append(h('span', '', '문제 · 현황'), probIn);
        const g7 = h('label', 'mfield-fld'); g7.append(h('span', '', '조치 · 대책'), solIn);
        const g8 = h('div', 'mfield-fld'); g8.append(photoIn, photoBtn, preview);

        body.append(row1, row2, g5, g6, g7, g8);
        activeForm = { siteSel, typeSel, discSel, locIn, titleIn, probIn, solIn };
      }
    };

    tDs.onclick = () => { if (!busy && mode !== 'ds') { mode = 'ds'; renderMode(); } };
    tLl.onclick = () => { if (!busy && !ext && mode !== 'll') { mode = 'll'; renderMode(); } };

    saveBtn.onclick = async () => {
      if (busy || !activeForm) return;
      const title = activeForm.titleIn.value.trim();
      if (!title) {
        setMsg('제목을 입력해 주세요.', true);
        activeForm.titleIn.focus();
        return;
      }
      busy = true;
      saveBtn.disabled = true;
      cancelBtn.disabled = true;
      try {
        if (mode === 'ds') {
          const site = activeForm.siteSel.value;
          if (!site) throw new Error('현장을 선택해 주세요.');
          try { localStorage.setItem(LAST_DS_KEY, site); } catch (_) {}

          let photoNote = '';
          let photoExtra = {};
          if (pickedFiles.length) {
            const up = await uploadDesignPhoto(site, pickedFiles[0], (m) => setMsg(m));
            const fid = String(up.fileKey || '').replace(/^drive:/, '');
            photoNote = fid ? `\n[현장사진] https://drive.google.com/file/d/${fid}/view (${up.fileName})` : '';
            photoExtra = { fileKey: up.fileKey, fileName: up.fileName, size: up.size, fileType: up.fileType };
          }
          setMsg('설계도서 대장에 저장 중...');
          const memo = activeForm.memoIn.value.trim();
          const data = {
            title,
            priority: activeForm.priSel.value,
            certainty: '설계사 확인 필요',
            status: '미조치',
            floor: activeForm.locIn.value.trim(),
            commentKo: (memo || title) + photoNote,
            evidence: photoNote ? photoNote.trim() : '',
            createdBy: (typeof PERMS !== 'undefined' && PERMS && PERMS.name) || '',
            ...photoExtra,
          };
          const r = await api('d_save', { record: { id: '', project: site, kind: activeForm.kindSel.value, data } }, { flow: '현장 빠른 등록' });
          if (typeof DS !== 'undefined' && Array.isArray(DS.recs) && r && r.record) {
            DS.recs.push(r.record);
            if (typeof brdCacheSaveDs === 'function') brdCacheSaveDs();
            if (typeof view !== 'undefined' && view === 'design' && typeof renderDesign === 'function') renderDesign();
          }
          if (typeof setSave === 'function') setSave(`[현장 등록] ${site} : "${title}" 저장 완료`);
          dlg.close();
        } else {
          const siteId = activeForm.siteSel.value;
          if (!siteId) throw new Error('Lessons Learned 현장을 선택해 주세요.');
          try { localStorage.setItem(LAST_LL_KEY, siteId); } catch (_) {}

          const attIds = [];
          for (let i = 0; i < pickedFiles.length; i++) {
            const att = await uploadLlPhoto(siteId, pickedFiles[i], title, (m) => setMsg(`사진 ${i + 1}/${pickedFiles.length}: ${m}`));
            attIds.push(att.att_id);
          }
          setMsg('Lessons Learned 사례 저장 중...');
          const sections = [];
          const prob = activeForm.probIn.value.trim();
          const sol = activeForm.solIn.value.trim();
          if (prob) sections.push({ h: '현장 문제 · 현황', body: prob.split('\n').filter(Boolean) });
          if (sol) sections.push({ h: '조치 · 재발 방지 대책', body: sol.split('\n').filter(Boolean) });
          await api('ll_save', {
            item: {
              site_id: siteId,
              type: activeForm.typeSel.value,
              title,
              loc: activeForm.locIn.value.trim(),
              discipline: [activeForm.discSel.value],
              phase: 'CONST',
              severity: 'S3',
              sections,
              attachment_ids: attIds,
              status: 'published',
            },
          }, { flow: '현장 사례 빠른 등록' });
          if (typeof LL_STATE !== 'undefined') {
            LL_STATE.cases = null;
            LL_STATE.since = '';
          }
          if (typeof setSave === 'function') setSave(`[현장 사례] "${title}" 등록 완료 (사진 ${attIds.length}장)`);
          dlg.close();
          if (typeof view !== 'undefined' && view === 'lessons' && typeof llLoad === 'function') llLoad(true);
        }
      } catch (e) {
        setMsg((e && e.message) || '저장에 실패했습니다.', true);
      } finally {
        busy = false;
        saveBtn.disabled = false;
        cancelBtn.disabled = false;
      }
    };

    setMsg('현장 목록을 불러오는 중...');
    [dsSites, llSites] = await Promise.all([
      ensureDesignSites(),
      ext ? Promise.resolve([]) : ensureLlSites(),
    ]);
    renderMode();
  }

  window.openFieldQuick = openFieldQuick;
  window.syncMobileBar = syncBottomBar;

  const hook = () => {
    syncBottomBar();
    const obs = new MutationObserver(() => syncBottomBar());
    obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const gate = document.getElementById('authgate');
    if (gate) obs.observe(gate, { attributes: true, attributeFilter: ['hidden'] });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hook);
  else hook();
})();
