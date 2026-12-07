/* DECV 프로젝트 관리 · 설계도서 관리 화면 (도면검토실 v2 이식, 2단계)
 * 현장 목록, 현장 종합현황, 인허가, 제출도서, 설계단계 Tracker, BD·TD·ED 출도 현황
 * index.html의 공용 함수(api, el, esc, $, setSave, iso, NOW, PERMS, view, setTabs, showHome)를 쓴다. */
const DS={recs:null,perm:null,err:'',page:'list',site:null,sub:'overview',track:'final',withRef:false,q:'',cat:'전체',ref:false,pq:'',pst:'전체',sq:'',sst:'전체'};
let EXTERNAL=false;
const D_STAGE_LIST=[['MP','MP','Master plan'],['CONCEPT','CONCEPT','Concept design'],['EP_ER','EP / ER','EP / ER 세부 구분 확인'],['BD','BD','Basic design'],['TD','TD','Technical design'],['TDFF','TDFF','TDFF 도서 · 범위 확인'],['ED','ED','Execution design'],['INTERIOR','INTERIOR','Interior design'],['EXTERIOR','EXTERIOR','Exterior special design'],['LANDSCAPE','LANDSCAPE','Landscape design']];
const D_ORDER=['MP','CONCEPT','EP_ER','BD','TD','ED'];
const D_PERMIT_ST=['계획','준비 중','접수','보완 요청','재접수','승인','해당 없음','확인 필요'];
const D_SUB_ST=['제출 예정','작성 중','접수','검토 중','보완 요청','재제출','검토 완료','확인 필요'];
const D_PERMIT_CAT=['도시계획·MP','투자·사업권','토지·LURC','건축 BD','TD·건축허가','소방·PCCC','환경·인프라','준공·사용승인','기타'];
const D_SUB_STAGE=['MP','CD','BD','TD','ED','인허가 승인본','착공용','변경설계','준공'];
const D_SUB_DISC=['ARCH','STR','MEP','PCCC','LANDSCAPE','INTERIOR','OTHER'];
const D_DONE=['승인','해당 없음','검토 완료'];

/* ---------- 도우미 ---------- */
const dToday=()=>iso(NOW);
function dPeriodEnd(p){let m=/^(\d{4})-(\d{2})$/.exec(p||'');if(m){const mo=+m[2];return mo>=1&&mo<=12?new Date(Date.UTC(+m[1],mo,0)).toISOString().slice(0,10):''}
  m=/^(\d{4})-Q([1-4])$/.exec(p||'');return m?new Date(Date.UTC(+m[1],+m[2]*3,0)).toISOString().slice(0,10):''}
const dPeriodLabel=s=>s?s.replace('-Q','년 Q').replace(/^(\d{4})-(\d{2})$/,'$1.$2'):'일정 미설정';
const dLimit=d=>d.targetDate||dPeriodEnd(d.targetPeriod||'');
const dLate=d=>{const l=dLimit(d);return !!l&&l<dToday()&&D_DONE.indexOf(d.status)<0};
const dStageDiff=d=>!!d.issueTargetPeriod&&!!d.finalTargetDate&&d.issueTargetPeriod!==d.finalTargetDate.slice(0,7);
const dCurStage=rows=>D_ORDER.filter(s=>rows.some(r=>r.data.stage===s&&r.data.finalCompletedDate)).pop()||'미확인';
const dStageName=id=>{const s=D_STAGE_LIST.find(x=>x[0]===id);return s?s[1]:id};
const dP=()=>DS.perm||PERMS||{};
/** ISO 시각 → 현지 'YYYY-MM-DD HH:mm' */
const dTime=iso=>{if(!iso)return '';const t=new Date(iso);if(isNaN(t))return String(iso).slice(0,16);const p=n=>String(n).padStart(2,'0');return t.getFullYear()+'-'+p(t.getMonth()+1)+'-'+p(t.getDate())+' '+p(t.getHours())+':'+p(t.getMinutes())};
const dStaff=()=>['관리자','설계파트'].indexOf(dP().role)>=0;
function dCan(kind,rec){const P=dP();if(dStaff())return true;
  if(kind==='drawing'||kind==='submission')return P.role==='외부 설계사';
  if(kind==='issue'||kind==='comment')return P.external?!!rec:true;
  return false}
/** 칸 단위 잠금: 등록된 도면은 덮어쓰지 않고, 외부 사용자는 회신만 */
function dLocked(kind,rec,k){
  if(kind==='drawing'&&rec)return true;
  if((kind==='issue'||kind==='comment')&&dP().external)return !(k==='response'||(k==='status'&&dP().role==='외부 설계사'));
  return false}
const D_EXT=['pdf','dwg','dxf','zip','png','jpg','jpeg','xlsx','xls','csv','docx','pptx'],D_MAX=2*1024*1024*1024,D_DIRECT_CHUNK=32*1024*1024,D_VIEW_MAX=60*1024*1024;
const D_ISSUE_ST=['미조치','설계사 확인','수정 예정','부분반영','재검토','종결','재발'],D_DESIGNER_ST=['설계사 확인','수정 예정','부분반영'];
const D_CERT=['확인된 불일치','오류 의심','설계사 확인 필요'],D_PRI={A:'A · 중대 영향',B:'B · 설계 조정',C:'C · 치수·표기'};
const D_SCOPES=['기둥·전단벽','보·슬래브','계단·코어·승강기','주차장·램프','레벨·단차','개구부','평면·단면·입면'];
const D_DRAW_STAGE=['미등록','MP','CD','BD','TD','ED','인허가 승인본','착공용','변경설계','준공'];
const D_DISC=['ARCH','STR','MEP','PCCC','OTHER'];
const dBy=(site,kind)=>(DS.recs||[]).filter(r=>r.project===site&&r.kind===kind);
const dRec=id=>(DS.recs||[]).find(r=>r.id===id);
const dSites=()=>(DS.recs||[]).filter(r=>r.kind==='project').sort((a,b)=>(a.data.referenceOnly?1:0)-(b.data.referenceOnly?1:0)||(a.id<b.id?-1:1));
const dImg=src=>!src?'':String(src).replace(/^\//,'');
function dTag(text,cls){return el('span','dtag '+(cls||''),esc(text==null||text===''?'-':text))}   // T002-B206: 값이 없으면 '-'
function dStCls(s){return s==='승인'||s==='검토 완료'||s==='종결'?'ok':['보완 요청','재접수','재제출','재발','A'].indexOf(s)>=0?'warn':['확인 필요','진행 중','부분반영','설계사 확인','수정 예정'].indexOf(s)>=0?'chk':s==='해당 없음'||s==='자료 부족'?'na':''}
function dBtn(text,cls,fn,title){const b=el('button',cls||'',esc(text));b.type='button';if(title)b.title=title;b.onclick=fn;return b}
function dCsv(name,head,rows){
  const q=v=>{v=v==null?'':String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const txt='﻿'+[head].concat(rows).map(r=>r.map(q).join(',')).join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'text/csv;charset=utf-8'}));a.download=name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}

/* ---------- 불러오기와 전환 ---------- */
function loadDesign(){
  if(DS.loading)return DS.loading;   // 같은 불러오기를 두 번 보내지 않는다
  DS.err='';$('design').innerHTML='<div class="dbox">설계도서를 불러오는 중</div>';
  return DS.loading=(async()=>{try{const d=await api('d_data');DS.recs=d.records;DS.perm=d.perm;DS.ver=d.version||'이전 버전'}catch(e){DS.recs=null;DS.err=e.message}finally{DS.loading=null}})();
}
async function showDesign(){
  if(D_ADMIN[DS.page])DS.page=DS.back&&!D_ADMIN[DS.back.page]?DS.back.page:'list';document.body.classList.remove('admin');
  view='design';document.body.classList.remove('home');document.body.classList.add('design');setTabs();
  if(!DS.recs)await loadDesign();renderDesign();if(typeof navPush==='function')navPush();
}
/** 관리자 화면 (오른쪽 위 관리자 메뉴에서 연다) */
const D_ADMIN={keys:'열쇠 관리',access:'접속 기록',aiuse:'AI 사용량'};
function showAdmin(page){
  if(!dP().all)return;
  if(!D_ADMIN[DS.page]){DS.back={view:view,page:DS.page||'list'};DS.keysAt=0;DS.keysP=null}   // T001-V1-03 · T001-V1R3-02 (받는 중 요청도 버림): 바깥에서 새로 들어오면 열쇠 목록을 새로 받는다
  else if(page===DS.page){DS.keysAt=0;DS.keysP=null}   // T001-V1R2-03 · T001-V1R3-02: 보고 있는 메뉴를 다시 누르면 새로 받는다 (원본과 같음)
  DS.page=page;view='design';document.body.classList.remove('home');document.body.classList.add('design','admin');
  $('tabPM').setAttribute('aria-pressed','false');$('tabDS').setAttribute('aria-pressed','false');renderDesign();$('design').scrollTop=0;
}
function adminBack(){const b=DS.back||{view:'home',page:'list'};document.body.classList.remove('admin');DS.page=b.page;
  if(b.view==='design')showDesign();else if(b.view==='board'){document.body.classList.remove('design');showBoard()}else{document.body.classList.remove('design');showHome()}}
/** 설계도서 → 프로젝트 일정표로 갈 때, 돌아올 자리를 기억 */
function dToPM(s,p){const pg=DS.page,st=DS.site,sub=DS.sub,ik=DS.ik,top=$('design').scrollTop;
  (DS.subOf=DS.subOf||{})[st]=sub;DS.topOf=DS.topOf||{};DS.topOf[st]=top;
  openCard(p)}
/** 2단 위치 바: 설계도서 › 현장 목록 · 단계 Tracker › 현장 ▾  ⇄ 일정표 */
function projOfSite(id){return typeof EXTERNAL!=='undefined'&&EXTERNAL||typeof siteOf!=='function'?[]:(typeof PROJECTS!=='undefined'?PROJECTS:[]).filter(p=>siteOf(p)===id)}
function dCrumb(P){const c=$('dcrumb'),r=$('dcrumbR');if(!c)return;c.innerHTML='';r.innerHTML='';
  if(D_ADMIN[DS.page]){c.append(el('b','','관리자'),el('span','csep','›'),el('span','',esc(D_ADMIN[DS.page])));return}
  const lk=(t,pg)=>{const b=el('button','clink',esc(t));b.type='button';if(DS.page===pg)b.style.fontWeight='700';b.onclick=()=>dGo(pg,null);return b};
  c.append(lk('현장 목록','list'),el('span','csep','·'),lk('단계 Tracker','track'));
  if(DS.page==='site'&&DS.site){const sites=(DS.recs||[]).filter(r=>r.kind==='project').sort((a,b)=>a.id<b.id?-1:1);
    const sel=el('select','projsel');sel.setAttribute('aria-label','현장 선택');sites.forEach(r=>{const o=el('option');o.value=r.id;o.textContent=r.id;sel.append(o)});sel.value=DS.site;
    sel.onchange=()=>{(DS.subOf=DS.subOf||{})[DS.site]=DS.sub;dGo('site',sel.value,(DS.subOf[sel.value])||'overview')};
    c.append(el('span','csep','›'),sel);
    const s=dRec(DS.site),pj=typeof projOfSite==='function'?projOfSite(DS.site):[];
    if(s&&!P.external)pj.forEach(p=>{const b=el('button','xlink','⇄ 일정표 '+esc(p));b.type='button';b.title='프로젝트 관리에서 '+p+' 일정표 열기';b.onclick=()=>dToPM(s,p);c.append(b)})}
  r.append(el('span','note',esc((P.name||'')+(P.org&&P.org!=='사내'?' ('+P.org+')':'')+' · '+(P.role||''))));
  r.append(dBtn('새로 고침','',async()=>{await loadDesign();renderDesign()},'서버: '+(DS.ver||'')));
}
function dGo(page,site,sub){DS.page=page;if(site!==undefined&&site!==null)DS.site=site;if(sub)DS.sub=sub;if(page==='site'&&DS.site)(DS.subOf=DS.subOf||{})[DS.site]=DS.sub;renderDesign();if(typeof navPush==='function')navPush();$('design').scrollTop=0}

/* ---------- 바깥 틀 ---------- */
function renderDesign(){
  const box=$('design');box.innerHTML='';
  const P=dP();
  if(D_ADMIN[DS.page]&&P.all){dCrumb(P);const nv=el('div','dnav dadmin');nv.append(dBtn('← 돌아가기','',()=>adminBack()),el('h2','','관리자 · '+D_ADMIN[DS.page]),el('span','grow'));
    const sw=el('div','tabs');Object.keys(D_ADMIN).forEach(k=>{const b=dBtn(D_ADMIN[k],'',()=>showAdmin(k));b.setAttribute('aria-pressed',String(DS.page===k));sw.append(b)});nv.append(sw);box.append(nv);
    return DS.page==='keys'?dKeysPage(box):DS.page==='access'?dAccessPage(box):dAiUsagePage(box)}
  dCrumb(P);
  if(DS.err){const e=el('div','dbox');e.append(el('div','why',esc(DS.err)));
    if(/준비/.test(DS.err)&&P.all)e.append(el('div','note','구글 시트 메뉴 "프로젝트 관리 → 설계도서 준비 (처음 한 번)"을 실행한 뒤 새로 고치세요.'));box.append(e);return}
  if(!(DS.recs||[]).length){box.append(dImportBox(true));return}
  if(DS.page==='track')dTrack(box);
  else if(DS.page==='site'&&dRec(DS.site))dSite(box);
  else{DS.page='list';dList(box)}
}
function dImportBox(empty){
  const ib=el('div','dbox');
  if(!dP().all){ib.append(el('div','note','아직 데이터가 없습니다. 관리자가 데이터를 가져오면 보입니다.'));return ib}
  ib.append(el('b','',empty?'기존 도면검토실 데이터 가져오기':'데이터 추가 가져오기'));
  ib.append(el('div','note','인계 자료의 02_data/records_20261202.json 파일을 고르세요. 이미 있는 ID는 건너뛰고, 가져온 기록마다 이력이 남습니다.'));
  const fi=el('input');fi.type='file';fi.accept='.json,application/json';fi.setAttribute('aria-label','가져올 JSON 파일');
  const out=el('div','note');out.setAttribute('role','status');
  const go=dBtn('가져오기',empty?'primary':'',async()=>{const f=fi.files&&fi.files[0];if(!f){out.textContent='파일을 고르세요.';return}
    let list;try{const j=JSON.parse(await f.text());list=Array.isArray(j)?j:j.records}catch(e){out.textContent='JSON 파일을 읽지 못했습니다.';return}
    if(!Array.isArray(list)){out.textContent='records 목록이 없는 파일입니다.';return}
    go.disabled=true;out.textContent=list.length+'건을 보내는 중';
    try{const r=await api('d_import',{records:list});await loadDesign();renderDesign();setSave('가져오기: 새로 '+r.added+'건, 건너뜀 '+r.skipped+'건')}
    catch(e){go.disabled=false;out.textContent='가져오지 못했습니다: '+e.message}});
  const row=el('div','rowx');row.append(fi,go);ib.append(row,out);return ib;
}

/* ---------- 현장 목록 ---------- */
function dSiteStats(site){
  const pm=dBy(site,'permit'),sb=dBy(site,'submission'),st=dBy(site,'stage'),iss=dBy(site,'issue').concat(dBy(site,'comment'));
  const t=dToday();const cand=[];
  pm.concat(sb).forEach(r=>{const l=dLimit(r.data);if(l&&l>=t&&D_DONE.indexOf(r.data.status)<0)cand.push({d:l,label:r.data.title,per:!r.data.targetDate&&r.data.targetPeriod})});
  st.forEach(r=>{if(!r.data.finalCompletedDate&&r.data.finalTargetDate&&r.data.finalTargetDate>=t)cand.push({d:r.data.finalTargetDate,label:dStageName(r.data.stage)+' 최종 목표'})});
  cand.sort((a,b)=>a.d<b.d?-1:1);
  return {pm,sb,st,iss,draw:dBy(site,'drawing'),
    ok:pm.filter(r=>r.data.status==='승인').length,supp:pm.filter(r=>['보완 요청','재접수'].indexOf(r.data.status)>=0).length,
    late:pm.concat(sb).filter(r=>dLate(r.data)).length,open:iss.filter(r=>r.data.status!=='종결').length,
    wait:sb.filter(r=>['접수','검토 중','재제출'].indexOf(r.data.status)>=0).length,
    diff:st.filter(r=>dStageDiff(r.data)).length,cur:dCurStage(st),next:cand[0]||null};
}
function dKpis(items){const g=el('div','dkpis');items.forEach(([k,v,sub,cls,fn])=>{const n=el(fn?'button':'div','kpi '+(cls||''));if(fn){n.type='button';n.onclick=fn}n.append(el('span','',esc(k)),el('b','c',esc(String(v))));if(sub)n.append(el('span','dsub',esc(sub)));g.append(n)});return g}
function dList(box){
  const sites=dSites();
  const all=sites.map(s=>dSiteStats(s.id));const sum=k=>all.reduce((a,x)=>a+x[k],0);
  const hero=el('div','dhero');hero.append(el('h2','','도서에서 승인까지, 현장별로 이어지는 하나의 기준'),el('div','note','설계단계 · 인허가 · 도면검토를 함께 추적합니다.'));box.append(hero);
  box.append(dKpis([['인허가 보완 대기',sum('supp'),'보완 요청·재접수 항목',sum('supp')?'warn':''],['목표 기한 경과',sum('late'),'월·분기 목표는 말일 기준',sum('late')?'bad':''],
    ['미해결 검토의견',sum('open'),'실제 등록된 오류·의견',sum('open')?'warn':''],['승인서 확인 완료',sum('ok'),'승인 증빙을 확인한 건수','']]));
  const fb=el('div','dfilter');
  const q=el('input');q.type='search';q.placeholder='현장명, 위치, 검토 과제 검색';q.value=DS.q;q.setAttribute('aria-label','현장 검색');q.oninput=()=>{DS.q=q.value;draw()};
  const cs=el('select');cs.setAttribute('aria-label','현장 유형');['전체','복합개발','공동주택','신도시','인프라'].forEach(c=>{const o=el('option');o.value=c;o.textContent=c;cs.append(o)});cs.value=DS.cat;cs.onchange=()=>{DS.cat=cs.value;draw()};
  const rl=el('label','note');const rc=el('input');rc.type='checkbox';rc.checked=DS.ref;rc.onchange=()=>{DS.ref=rc.checked;draw()};rl.append(rc,document.createTextNode(' 참고 현장 포함'));
  fb.append(q,cs,rl);box.append(fb);
  const g=el('div','dgrid');box.append(g);
  function draw(){
    g.innerHTML='';const qq=DS.q.trim().toLowerCase();
    sites.forEach((s,i)=>{const d=s.data;
      if(d.referenceOnly&&!DS.ref)return;
      if(DS.cat!=='전체'&&d.category!==DS.cat)return;
      if(qq&&![s.id,d.name,d.subtitle,d.location,d.focus,d.description].join(' ').toLowerCase().includes(qq))return;
      const x=all[i];const c=el('button','dcard dsite');c.type='button';c.onclick=()=>dGo('site',s.id,'overview');
      const im=el('div','dimg');if(d.image){const img=el('img');img.src=dImg(d.image);img.alt=(d.name||s.id)+' 조감도';img.loading='lazy';img.onerror=()=>{im.textContent='현장 이미지 등록 예정';img.remove()};im.append(img)}else im.textContent='현장 이미지 등록 예정';
      c.append(im);
      const h3=el('h3');h3.append(document.createTextNode(d.name||s.id),el('span','mono',esc(s.id)));if(d.referenceOnly)h3.append(dTag('참고 현장','na'));c.append(h3);
      c.append(el('div','note',esc([d.subtitle,d.location].filter(Boolean).join(' · '))));
      const ch=el('div','dchips');ch.append(dTag('인허가 '+x.pm.length),dTag('보완 '+x.supp,x.supp?'warn':''),dTag('등록도서 '+x.draw.length),dTag('미해결 의견 '+x.open,x.open?'warn':''),dTag('현재 '+x.cur));c.append(ch);
      c.append(el('div','dnext',esc(x.next?'다음 '+(x.next.per?dPeriodLabel(x.next.d.slice(0,7)):x.next.d)+' · '+x.next.label:'다음 목표 일정 설정 필요')));
      if(x.diff)c.append(el('div','dflag',esc('출도 시점과 최종 목표가 다른 단계 '+x.diff+'건 · 확인 필요')));
      g.append(c)});
    if(!g.children.length)g.append(el('div','dbox note','조건에 맞는 현장이 없습니다.'));
  }
  draw();
  if(dP().all)box.append(dImportBox(false));
}

/* ---------- 현장 ---------- */
function dSite(box){
  const s=dRec(DS.site),d=s.data,x=dSiteStats(s.id);
  const hd=el('div','dsitehead');
  const ht=el('div');ht.append(el('div','deyebrow','DESIGN COORDINATION / '+esc(s.id)),el('h2','',esc(d.name||s.id)),el('div','note',esc([d.subtitle,d.focus].filter(Boolean).join(' · '))));
  const bs=el('div','dbase');const bd=d.baselineDrawing&&dRec(d.baselineDrawing);
  bs.append(el('span','note','지정 기준본'),el('b','',esc(d.baselineStage&&d.baselineStage!=='미등록'?d.baselineStage+(d.baselineDate?' · '+d.baselineDate:''):'미설정')),el('span','note',esc(bd?bd.data.title:'기준도서 연결 필요')));
  hd.append(ht,el('span','grow'),bs);box.append(hd);
  const tg=el('div','tabs dsub');
  const cnt=k=>dBy(s.id,k).length;
  [['overview','종합현황'],['permit','인허가 ('+x.pm.length+')'],['submission','제출도서 ('+x.sb.length+')'],['drawing','도면·기준본 ('+x.draw.length+')'],['compare','건축·구조 비교'],
   ['issue','오류·검토의견 ('+x.open+')'],['change','변경 이력 ('+cnt('change')+')'],['ovw','설계개요 ('+cnt('overview')+')'],['req','AI 검토 요청']].forEach(([k,l])=>{const b=dBtn(l,'',()=>dGo('site',s.id,k));b.setAttribute('aria-pressed',String(DS.sub===k));tg.append(b)});
  tg.append(dBtn('인쇄','',()=>window.print(),'현장 종합현황 인쇄'));
  box.append(tg);
  if(DS.sub==='permit')return dLedger(box,s,'permit');
  if(DS.sub==='submission')return dLedger(box,s,'submission');
  if(DS.sub==='drawing')return dDrawings(box,s);
  if(DS.sub==='compare')return dCompare(box,s);
  if(DS.sub==='issue')return dIssues(box,s);
  if(DS.sub==='change')return dChanges(box,s);
  if(DS.sub==='ovw')return dOverviewItems(box,s);
  if(DS.sub==='req')return dReview(box,s);
  dOverview(box,s,x);
}
function dOverview(box,s,x){
  const d=s.data,wrap=el('div','dov');
  // 왼쪽: 현장 개요
  const L=el('section','dbox dleft');
  const lh=el('div','dsec');lh.append(el('h3','','현장 개요'));if(dStaff())lh.append(dBtn('수정','icon',()=>dForm('project',s,s.id)));L.append(lh);
  const im=el('div','dimg big');if(d.image){const img=el('img');img.src=dImg(d.image);img.alt=(d.name||s.id)+' 조감도';img.onerror=()=>{im.textContent='현장 이미지 등록 필요';img.remove()};im.append(img)}else im.textContent='현장 이미지 등록 필요';
  L.append(im);if(d.imageCaption)L.append(el('div','note dcap',esc(d.imageCaption)));
  const tb=el('dl','dinfo');
  [['사업내용',d.subtitle||d.description],['위치',d.location],['사업방식',d.method],['발주처',d.client],['사업규모',d.scale],['세대수',d.units],['대지면적',d.area],['연면적',d.gfa],['설계사',d.designer],['사업 일정',d.period]].forEach(([k,v])=>{if(!v&&['세대수','대지면적','연면적','설계사'].indexOf(k)>=0)return;tb.append(el('dt','',esc(k)),el('dd','',esc(v||'기본개요 추가 입력 필요')))});
  L.append(tb);
  if(d.source)L.append(el('div','note',esc('기본개요 출처: '+d.source+' · 사업계획 수치이며 승인도면 검증값과 별도 관리')));
  const cur=el('div','dcur');cur.append(el('span','note','자료상 최종 완료 단계'),el('b','',esc(x.cur)),el('span','note','단계 Tracker의 완료일 기재 기준 · 관청 승인 확정과 구분'));L.append(cur);
  if(d.notes)L.append(el('div','note',esc(d.notes)));
  // 오른쪽
  const R=el('div','dright');
  R.append(el('h3','dsech','설계·인허가 핵심 현황'));
  R.append(dKpis([['확인된 인허가 승인',x.ok+'건','승인서·승인번호 확인',''],['미해결 인허가 보완',x.supp+'건','접수·보완 회신 추적',x.supp?'warn':''],
    ['도서 검토 대기',x.wait+'건','등록된 제출 관리 단위',''],['미해결 오류·의견',x.open+'건','수정도면 확인 후 종결',x.open?'warn':'',()=>dGo('site',s.id,'issue')]]));
  // 인허가 마일스톤
  const ms=el('section','dbox');const mh=el('div','dsec');mh.append(el('h3','','인허가 마일스톤'),el('span','note','계획과 실제 승인일 구분'),el('span','grow'),dBtn('전체 '+x.pm.length+'건','icon',()=>dGo('site',s.id,'permit')));ms.append(mh);
  const pl=x.pm.slice().sort((a,b)=>(dLimit(a.data)||'9')<(dLimit(b.data)||'9')?-1:1);
  if(!pl.length)ms.append(el('div','note','인허가 목표 일정 등록 필요'));
  else{const tl=el('ol','dtl');pl.slice(0,8).forEach(r=>{const p=r.data,li=el('li','dtli '+dStCls(p.status)),it=el('button');it.type='button';it.onclick=()=>dForm('permit',r,s.id);
    const when=p.approvedDate||p.targetDate||(p.targetPeriod?dPeriodLabel(p.targetPeriod):'');
    it.append(el('span','dtwhen'+(when?'':' none'),esc(when||'일정 미설정')),el('span','dttitle',esc(p.title)));
    const ft=el('span','dtfoot');ft.append(dTag(p.status,dStCls(p.status)),el('small','',esc(p.approvedDate?'승인 '+p.approvedDate:'승인일 미확인')));it.append(ft);
    li.append(el('i','dtdot'),it);tl.append(li)});ms.append(tl)}
  R.append(ms);
  // 인허가 현안
  const is=el('section','dbox');const ih=el('div','dsec');ih.append(el('h3','','인허가 현안 및 조치사항'),el('span','grow'));if(dCan('permit'))ih.append(dBtn('항목 추가','icon',()=>dForm('permit',null,s.id)));is.append(ih);
  const open=pl.filter(r=>D_DONE.indexOf(r.data.status)<0);
  if(!open.length)is.append(el('div','note','미해결 인허가 항목이 없습니다.'));
  else is.append(dTable(['관리 항목','확인·보완 내용','목표 / 담당','상태'],open.slice(0,6).map(r=>{const p=r.data;return {rec:r,cells:[
    [p.title,p.category],[p.supplement||p.preconditions||p.notes||'선행조건·보완 내용 입력 필요'],[p.targetDate||dPeriodLabel(p.targetPeriod),p.owner||'담당 미지정'],[dTag(p.status,dStCls(p.status)),dLate(p)?el('small','late','기한 경과'):'']]}}),r=>dForm('permit',r,s.id)));
  if(open.length>6)is.append(dBtn('나머지 '+(open.length-6)+'건 보기','icon',()=>dGo('site',s.id,'permit')));
  R.append(is);
  // 제출도서
  const sb=el('section','dbox');const sh=el('div','dsec');sh.append(el('h3','','설계도서 제출·검토 계획'),el('span','grow'));if(dCan('submission'))sh.append(dBtn('도서 계획 추가','icon',()=>dForm('submission',null,s.id)));sb.append(sh);
  if(!x.sb.length)sb.append(el('div','note','제출도서 계획을 등록합니다.'));
  else sb.append(dTable(['제출·검토 도서','단계 / Revision','목표','상태'],x.sb.map(r=>{const p=r.data;return {rec:r,cells:[[p.title,p.discipline],[(p.stage||'-')+' · '+(p.revision||'-')],[p.targetDate||dPeriodLabel(p.targetPeriod)],[dTag(p.status,dStCls(p.status)),dLate(p)?el('small','late','기한 경과'):'']]}}),r=>dForm('submission',r,s.id)));
  R.append(sb);
  // 단계별 일정 대조
  const sg=el('section','dbox');const gh=el('div','dsec');gh.append(el('h3','','단계별 일정 대조'),el('span','note','출도 완료와 최종 완료·승인은 서로 다른 기록'),el('span','grow'),dBtn('단계 Tracker','icon',()=>dGo('track',null)));sg.append(gh);
  const st=D_STAGE_LIST.map(z=>x.st.find(r=>r.data.stage===z[0])).filter(Boolean);
  sg.append(dTable(['단계','출도','최종 목표','최종 완료·승인','증빙'],st.map(r=>{const p=r.data;return {rec:r,cells:[
    [dStageName(p.stage),p.scope||''],[p.issueState==='완료'?'출도 완료 '+(p.issuedPeriod?dPeriodLabel(p.issuedPeriod):'(날짜 미기재)'):p.issueState==='예정'?'출도 예정 '+dPeriodLabel(p.issueTargetPeriod):p.issueState],
    [p.finalTargetDate||'-',dStageDiff(p)?el('small','warn','범위 확인 필요'):''],[p.finalCompletedDate||'-',p.completionType&&p.finalCompletedDate?p.completionType:''],[dTag(p.verification,p.verification==='증빙 미확인'?'chk':'ok')]]}}),r=>dForm('stage',r,s.id)));
  R.append(sg);
  wrap.append(L,R);box.append(wrap);
}
/** 표: cells의 각 칸은 [첫 줄, 둘째 줄] (문자열 또는 요소) */
function dTable(head,rows,onOpen){
  const w=el('div','dtwrap');const t=el('table','dt');const th=el('thead');const tr=el('tr');head.forEach(h=>tr.append(el('th','',esc(h))));th.append(tr);t.append(th);
  const tb=el('tbody');rows.forEach(r=>{const row=el('tr');if(onOpen){row.tabIndex=0;row.onclick=e=>onOpen(r.rec,e);row.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();onOpen(r.rec,e)}}}
    r.cells.forEach(c=>{const td=el('td');(Array.isArray(c)?c:[c]).forEach((v,i)=>{if(v==null||v==='')return;if(typeof v==='string'||typeof v==='number')td.append(el(i?'small':'div','',esc(String(v))));else td.append(v)});row.append(td)});tb.append(row)});
  t.append(tb);w.append(t);return w;
}

/* ---------- 인허가 · 제출도서 대장 ---------- */
function dLedger(box,s,kind){
  const isP=kind==='permit',all=dBy(s.id,kind);
  const ban=el('div','dbox dban');ban.append(el('b','',isP?'접수·보완·재접수·승인과 선행조건을 하나의 이력으로 관리':'단계별 제출도서와 실제 등록 파일을 연결'),
    el('div','note',isP?'자료의 완료 표기는 "확인 필요"로 등록했습니다. 승인일·번호·기관·증빙 확인 후 승인 처리합니다.':'출도·접수·검토 완료를 구분합니다. 검토 완료에는 연결 파일과 검토 근거가 필요합니다.'));box.append(ban);
  const fb=el('div','dfilter');
  const q=el('input');q.type='search';q.placeholder='제목·기관·담당자·보완사항 검색';q.setAttribute('aria-label','관리 항목 검색');q.value=isP?DS.pq:DS.sq;
  const sel=el('select');sel.setAttribute('aria-label','조치 상태 필터');['전체','미완료','기한 경과'].concat(isP?D_PERMIT_ST:D_SUB_ST).forEach(v=>{const o=el('option');o.value=v;o.textContent=v;sel.append(o)});sel.value=isP?DS.pst:DS.sst;
  fb.append(q,sel,el('span','grow'));
  fb.append(dBtn('CSV','',()=>dCsv(s.id+'_'+(isP?'인허가':'제출도서')+'_'+dToday()+'.csv',
    isP?['ID','항목','분야','상태','목표','목표일','기관','담당','접수일','승인일','승인번호','보완 요청','선행조건','회신','메모']:['ID','도서명','단계','공종','Revision','상태','목표','목표일','검토자','접수일','관련 인허가','검토 범위','메모'],
    filt().map(r=>{const p=r.data;return isP?[r.id,p.title,p.category,p.status,p.targetPeriod,p.targetDate,p.authority,p.owner,p.submittedDate,p.approvedDate,p.approvalNumber,p.supplement,p.preconditions,p.response,p.notes]
      :[r.id,p.title,p.stage,p.discipline,p.revision,p.status,p.targetPeriod,p.targetDate,p.reviewer,p.submittedDate,(dRec(p.permitId)||{data:{}}).data.title||'',p.scope,p.notes]}))));
  if(dCan(kind))fb.append(dBtn(isP?'+ 인허가 등록':'+ 제출도서 등록','primary',()=>dForm(kind,null,s.id)));
  box.append(fb);
  const tw=el('div');box.append(tw);
  function filt(){const qq=(isP?DS.pq:DS.sq).trim().toLowerCase(),st=isP?DS.pst:DS.sst;
    return all.filter(r=>{const p=r.data;
      if(st==='미완료'&&D_DONE.indexOf(p.status)>=0)return false;if(st==='기한 경과'&&!dLate(p))return false;
      if(st!=='전체'&&st!=='미완료'&&st!=='기한 경과'&&p.status!==st)return false;
      return !qq||[r.id,p.title,p.category,p.authority,p.owner,p.reviewer,p.supplement,p.preconditions,p.notes,p.scope].join(' ').toLowerCase().includes(qq)})
      .sort((a,b)=>(dLimit(a.data)||'9')<(dLimit(b.data)||'9')?-1:1)}
  function draw(){tw.innerHTML='';const list=filt();
    if(!list.length){tw.append(el('div','dbox note',all.length?'검색 조건에 맞는 항목이 없습니다.':(isP?'등록된 인허가 항목이 없습니다.':'제출도서 계획을 등록합니다.')));return}
    tw.append(dTable(isP?['인허가 / 관리 항목','기관 / 담당','계획 / 목표','접수 / 승인','보완 / 선행조건','상태 / 근거']:['도서명 / 관리번호','단계 / 공종 / Rev','계획 / 목표','접수 / 검토','검토 범위','상태 / 근거'],
      list.map(r=>{const p=r.data,late=dLate(p),n=(p.drawingIds||[]).length;
        const tgt=[p.targetDate||dPeriodLabel(p.targetPeriod),late?el('small','late','기한 경과 · 실적 확인'):(p.targetDate?'지정일 기준':'월·분기 계획 기준')];
        const stc=[dTag(p.status,dStCls(p.status)),n+'개 도서 연결',p.reportedState||(p.checkedDate?'확인 '+p.checkedDate:'증빙 확인 전')];
        return {rec:r,cells:isP?[[el('small','mono',esc(r.id)),p.title,p.category],[p.authority||'기관 확인 필요',p.owner||'담당 미지정'],tgt,
          [p.submittedDate?'접수 '+p.submittedDate:'접수일 미입력',p.approvedDate?'승인 '+p.approvedDate+(p.approvalNumber?' · '+p.approvalNumber:''):'승인일 미확인'],[p.supplement||p.preconditions||'-',p.replyDue?'회신기한 '+p.replyDue:''],stc]
          :[[el('small','mono',esc(r.id)),p.title,p.transmittal||'제출번호 미기재'],[(p.stage||'-')+' · '+(p.discipline||'-')+' · '+(p.revision||'-')],tgt,[p.submittedDate?'접수 '+p.submittedDate:'접수일 미입력',p.reviewer||''],[p.scope||'-'],stc]}}),
      r=>dForm(kind,r,s.id)));
    tw.append(el('div','note dfoot','월 단위 목표는 해당 월 말일, 분기 목표는 분기 말일에 기한을 비교합니다. 정확한 목표일을 입력하면 지정일을 우선합니다.'));
  }
  q.oninput=()=>{if(isP)DS.pq=q.value;else DS.sq=q.value;draw()};sel.onchange=()=>{if(isP)DS.pst=sel.value;else DS.sst=sel.value;draw()};
  draw();
}

/* ---------- 단계 Tracker ---------- */
function dTrack(box){
  const tg=el('div','dfilter');
  const m=el('div','tabs');[['final','단계별 최종 완료·승인'],['issue','BD·TD·ED 출도 현황']].forEach(([k,l])=>{const b=dBtn(l,'',()=>{DS.track=k;renderDesign()});b.setAttribute('aria-pressed',String(DS.track===k));m.append(b)});
  const rl=el('label','note');const rc=el('input');rc.type='checkbox';rc.checked=DS.withRef;rc.onchange=()=>{DS.withRef=rc.checked;renderDesign()};rl.append(rc,document.createTextNode(' B1CC4 등 참고 현장 포함'));
  tg.append(m,rl,el('span','grow'));
  const sites=dSites().filter(s=>DS.withRef||!s.data.referenceOnly);
  const cell=(site,stage)=>dBy(site,'stage').find(r=>r.data.stage===stage);
  tg.append(dBtn('CSV','',()=>{
    if(DS.track==='final')dCsv('단계별_최종완료승인_'+dToday()+'.csv',['현장','단계','최종 목표일','최종 완료·승인일','완료·승인 유형','증빙','범위 확인'],
      sites.flatMap(s=>D_STAGE_LIST.map(z=>{const r=cell(s.id,z[0]);const p=r?r.data:{};return [s.id,z[1],p.finalTargetDate,p.finalCompletedDate,p.completionType,p.verification,dStageDiff(p)?'확인 필요':'']})));
    else dCsv('BD_TD_ED_출도현황_'+dToday()+'.csv',['현장','BD 상태','BD 시점','TD 상태','TD 시점','ED 상태','ED 시점'],
      sites.map(s=>[s.id].concat(...['BD','TD','ED'].map(z=>{const r=cell(s.id,z);const p=r?r.data:{};return [p.issueState,p.issueState==='완료'?p.issuedPeriod:p.issueTargetPeriod]}))));
  }));
  box.append(tg);
  box.append(el('div','note dfoot','출도 완료와 최종 완료·승인은 서로 다른 기록입니다. 두 값이 다르면 대상 Revision·공구를 확인하고, 어느 한 값을 임의로 최종값으로 채택하지 않습니다.'+(dStaff()?' 칸을 누르면 수정할 수 있습니다.':'')));
  const w=el('div','dtwrap');const t=el('table','dt dtrack');box.append(w);w.append(t);
  const head=el('tr');
  if(DS.track==='final'){
    head.append(el('th','','STAGE / 단계'));sites.forEach(s=>{const th=el('th');const a=dBtn(s.id,'dlink',()=>dGo('site',s.id,'overview'));th.append(a);head.append(th)});
    const th=el('thead');th.append(head);t.append(th);const tb=el('tbody');t.append(tb);
    const r1=el('tr');r1.append(el('th','',esc('현재 단계')));sites.forEach(s=>{const td=el('td');td.append(el('b','',esc(dCurStage(dBy(s.id,'stage')))),el('small','','완료일 기재 기준'));r1.append(td)});tb.append(r1);
    const r2=el('tr');r2.append(el('th','',esc('다음 목표')));sites.forEach(s=>{const td=el('td');const nx=dBy(s.id,'stage').filter(r=>!r.data.finalCompletedDate&&r.data.finalTargetDate).sort((a,b)=>a.data.finalTargetDate<b.data.finalTargetDate?-1:1)[0];
      if(nx)td.append(el('b','',esc(dStageName(nx.data.stage))),el('small','',esc(nx.data.finalTargetDate)));else td.append(el('small','','목표일 미등록'));r2.append(td)});tb.append(r2);
    D_STAGE_LIST.forEach(z=>{const tr=el('tr');const h=el('th');h.append(el('b','',esc(z[1])),el('small','',esc(z[2])));tr.append(h);
      sites.forEach(s=>{const r=cell(s.id,z[0]);const td=el('td','dcell');
        if(!r){td.append(el('small','','-'));tr.append(td);return}
        const p=r.data;const g=el('div','dkv2');g.append(el('span','','목표'),el('b','',esc(p.finalTargetDate||'-')),el('span','','완료'),el('b','',esc(p.finalCompletedDate||'-')));td.append(g);
        if(p.finalCompletedDate||p.verification!=='증빙 미확인')td.append(el('small',p.verification==='증빙 미확인'?'chk':'ok',esc(p.verification)));
        if(dStageDiff(p))td.append(el('small','warn','범위 확인 필요'));
        if(dStaff()){td.tabIndex=0;td.classList.add('dclick');td.onclick=()=>dForm('stage',r,s.id);td.onkeydown=e=>{if(e.key==='Enter')dForm('stage',r,s.id)}}
        tr.append(td)});tb.append(tr)});
  }else{
    ['Project','BD 도면 출도(예정)','TD 도면 출도(예정)','ED 도면 출도(예정)'].forEach(h=>head.append(el('th','',esc(h))));
    const th=el('thead');th.append(head);t.append(th);const tb=el('tbody');t.append(tb);
    sites.forEach(s=>{const tr=el('tr');const h=el('th');h.append(dBtn(s.id,'dlink',()=>dGo('site',s.id,'overview')),el('small','',esc(s.data.subtitle||'')));tr.append(h);
      ['BD','TD','ED'].forEach(z=>{const r=cell(s.id,z);const td=el('td','dcell');const p=r?r.data:{issueState:'미등록'};
        td.append(el('b','',esc(p.issueState==='완료'?'출도 완료':p.issueState==='예정'?'출도 예정':p.issueState)));
        td.append(el('small','',esc(p.issueState==='완료'?(p.issuedPeriod?dPeriodLabel(p.issuedPeriod):'날짜 미기재'):p.issueState==='예정'?dPeriodLabel(p.issueTargetPeriod):'')));
        if(p.issueState==='예정'&&p.issueTargetPeriod&&dPeriodEnd(p.issueTargetPeriod)<dToday())td.append(el('small','late','출도 목표 경과 · 실적 확인'));
        if(dStageDiff(p))td.append(el('small','warn','최종 목표와 월 차이'));
        if(r&&dStaff()){td.tabIndex=0;td.classList.add('dclick');td.onclick=()=>dForm('stage',r,s.id);td.onkeydown=e=>{if(e.key==='Enter')dForm('stage',r,s.id)}}
        tr.append(td)});tb.append(tr)});
  }
}

/* ---------- 파일 올리기 · 받기 ---------- */
const DFILES={};
const dHasFile=r=>String(r.data.fileKey||'').indexOf('drive:')===0;
const dLegacy=r=>!!r.data.fileKey&&!dHasFile(r);
const dViewable=r=>/pdf|image/.test(r.data.fileType||'')||/\.(pdf|png|jpe?g)$/i.test(r.data.fileName||'');
const dSize=n=>!n?'':n>=1048576?(n/1048576).toFixed(1)+'MB':Math.max(1,Math.round(n/1024))+'KB';
function dB64(blob){return new Promise((ok,no)=>{const fr=new FileReader();fr.onload=()=>ok(String(fr.result).split(',')[1]||'');fr.onerror=()=>no(new Error('파일을 읽지 못했습니다.'));fr.readAsDataURL(blob)})}
function dCheckFile(file){
  const ext=(file.name.split('.').pop()||'').toLowerCase();
  if(D_EXT.indexOf(ext)<0)throw new Error('PDF, CAD(DWG·DXF), ZIP, 이미지, Excel·Word·PowerPoint, CSV 파일을 올릴 수 있습니다.');
  if(!file.size)throw new Error('빈 파일은 올릴 수 없습니다.');
  if(file.size>D_MAX)throw new Error('파일당 2GB까지 올릴 수 있습니다. 더 큰 도서는 "드라이브에서 가져오기"나 원본 링크로 등록합니다.');
}
/** 드라이브에 직접 한 조각 보내기 (XHR: 진행률 표시) */
function dPut(url,blob,start,total,type,onp){return new Promise((ok,no)=>{
  const x=new XMLHttpRequest();x.open('PUT',url);x.setRequestHeader('Content-Range','bytes '+start+'-'+(start+blob.size-1)+'/'+total);
  x.upload.onprogress=e=>{if(onp)onp((start+e.loaded)/total)};
  x.onload=()=>ok(x);x.onerror=()=>{const e=new Error('드라이브 직접 연결이 막혔습니다.');e.net=true;no(e)};x.send(blob)})}
/** 1순위: 브라우저 → 드라이브 직접 (32MB 조각, 중계 없음). 막히면 2순위: Apps Script 중계 (8MB 조각, 300MB까지) */
async function dUpload(site,file,onp,folder){
  dCheckFile(file);
  const st=await api('d_up_start',{project:site,name:file.name,size:file.size,origin:location.origin,folder:folder||''});
  let pos=0,direct=!!st.url&&location.protocol==='https:';onp&&onp(0,direct?'직접':'중계');
  while(direct&&pos<file.size){
    const end=Math.min(file.size,pos+D_DIRECT_CHUNK);let x;
    for(let t=0;;t++){try{x=await dPut(st.url,file.slice(pos,end),pos,file.size,file.type,p=>onp&&onp(p,'직접'));break}
      catch(e){if(pos===0&&t===0){direct=false;break}if(t>=2)throw new Error('올리는 중 연결이 끊겼습니다. 다시 시도하세요.');await new Promise(z=>setTimeout(z,2000*(t+1)))}}
    if(!direct)break;
    if(x.status===200||x.status===201){const f=JSON.parse(x.responseText||'{}');onp&&onp(1,'직접');
      return {done:true,fileKey:'drive:'+f.id,fileName:f.name||file.name,size:Number(f.size||file.size),fileType:f.mimeType||file.type}}
    if(x.status!==308)throw new Error('드라이브가 거절했습니다 ('+x.status+').');
    const m=/bytes=0-(\d+)/.exec(x.getResponseHeader('Range')||'');pos=m?Number(m[1])+1:end;
  }
  if(file.size>(st.relayMax||300*1048576))throw new Error('이 브라우저에서는 드라이브 직접 올리기가 막혀 300MB까지만 올릴 수 있습니다. 큰 파일은 "드라이브에서 가져오기"로 등록하세요.');
  pos=0;
  for(;;){
    const end=Math.min(file.size,pos+st.chunk),b64=await dB64(file.slice(pos,end));let r;
    for(let t=0;;t++){try{r=await api('d_up_chunk',{upload:st.upload,start:pos,data:b64});break}
      catch(e){if(t>=2||/세션|권한|위치|조각|300MB/.test(e.message))throw e;await new Promise(z=>setTimeout(z,1500*(t+1)))}}
    if(r.done){onp&&onp(1,'중계');return r}
    pos=typeof r.next==='number'&&r.next>0?r.next:end;onp&&onp(pos/file.size,'중계');
  }
}
const dDriveView=r=>dHasFile(r)?'https://drive.google.com/file/d/'+r.data.fileKey.slice(6)+'/view':'';
const dIsBundle=r=>!!r&&Array.isArray(r.data.files)&&r.data.files.length>0;
/** 묶음 안 파일 하나를 도면처럼 다루기 */
function dFileRec(rec,i){const f=rec.data.files[i];return {id:rec.id+'#'+i,_rid:rec.id,_i:i,project:rec.project,kind:'drawing',
  data:{title:rec.data.title+' › '+f.name.replace(/\.[^.]+$/,''),fileKey:'drive:'+f.id,fileName:f.name,size:f.size,fileType:f.type,discipline:rec.data.discipline,stage:rec.data.stage,revision:rec.data.revision,floor:rec.data.floor,tower:rec.data.tower}}}
function dAnyRec(id){if(!id)return null;const k=String(id).split('#');const r=dRec(k[0]);if(!r)return null;return k.length>1&&dIsBundle(r)&&r.data.files[+k[1]]?dFileRec(r,+k[1]):r}
/* T001-U16: 같은 파일을 받는 중에 또 부르면 새로 받지 않고 진행 중인 것을 함께 기다린다 (실패하면 지워서 다시 받을 수 있게)
   T001-V1-04: 함께 기다리는 쪽도 진행 알림을 받는다 (알림 목록, 붙을 때 마지막 진행값을 바로 한 번) */
function dFetchFile(rec,onp){
  const c=DFILES[rec.id];
  if(c&&c.onps){if(onp){c.onps.push(onp);if(c.last)onp.apply(null,c.last)}return c}
  if(c)return Promise.resolve(c);
  const onps=onp?[onp]:[];let p;
  p=dFetchFile0(rec,function(){p.last=arguments;onps.forEach(f=>f.apply(null,p.last))});p.onps=onps;
  DFILES[rec.id]=p;p.catch(()=>{if(DFILES[rec.id]===p)delete DFILES[rec.id]});return p;
}
async function dFetchFile0(rec,onp){
  const ask=st=>api('d_dl',{record:rec._rid||rec.id,file:rec._i,start:st});
  const dec=d=>{const bin=atob(d),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u};
  const first=await ask(0);const total=first.total||1;const parts=[];let got=0;
  if(first.data){parts[0]=dec(first.data);got=parts[0].length}
  onp&&onp(Math.min(1,got/total));
  if(!first.done&&first.data){const size=parts[0].length,starts=[];for(let p=size;p<total;p+=size)starts.push(p);
    let next=0;const work=async()=>{while(next<starts.length){const i=next++;let r;
      for(let t=0;;t++){try{r=await ask(starts[i]);break}catch(e){if(t>=2)throw e;await new Promise(z=>setTimeout(z,1500))}}
      parts[i+1]=dec(r.data||'');got+=parts[i+1].length;onp&&onp(Math.min(1,got/total))}};
    await Promise.all([work(),work(),work(),work()])}   // 4개씩 동시에 받는다
  const blob=new Blob(parts,{type:rec.data.fileType||'application/octet-stream'});
  return DFILES[rec.id]={url:URL.createObjectURL(blob),name:rec.data.fileName||rec.id,blob:blob};
}
/** 화면 아래 진행 표시 */
function dProg(t){let b=document.getElementById('dprog');if(!b){b=el('div','dprog');b.id='dprog';b.setAttribute('role','status');document.body.append(b)}
  if(t==null){b.remove();return}b.textContent=t}
/** 원본 열기(PDF·이미지는 새 탭) 또는 내려받기 */
async function dOpen(rec,save){
  if(!dHasFile(rec)){if(rec.data.sourceUrl){window.open(rec.data.sourceUrl,'_blank','noopener');return}
    throw new Error(dLegacy(rec)?'이전 앱의 원본 파일이 아직 이관되지 않았습니다. 설계파트가 파일을 연결해야 합니다.':'연결된 원본 파일이 없습니다.')}
  const w=!save&&dViewable(rec)?window.open('','_blank'):null;
  if(w)w.document.write('<p style="font:16px sans-serif;padding:24px">원본을 불러오는 중입니다.</p>');
  const nm=rec.data.fileName||rec.data.title||'';dProg(nm+' 받는 중 0%'+(rec.data.size?' · '+dSize(rec.data.size):''));
  try{const f=await dFetchFile(rec,p=>{const t=nm+' 받는 중 '+Math.round(p*100)+'%'+(rec.data.size?' · '+dSize(rec.data.size):'');dProg(t);setSave(t)});dProg(null);setSave('원본을 불러왔습니다.');
    if(w)w.location.href=f.url;else{const a=document.createElement('a');a.href=f.url;a.download=f.name;document.body.append(a);a.click();a.remove()}}
  catch(e){dProg(null);if(w)w.close();setSave(e.message,true);throw e}
}
function dFileCell(r){
  if(dIsBundle(r))return el('small','',esc('도서 묶음 · 파일 '+r.data.files.length+'개 · '+dSize(r.data.files.reduce((a,f)=>a+(f.size||0),0))));
  if(dHasFile(r))return el('small','',esc((r.data.fileName||'원본 파일')+' · '+dSize(r.data.size)));
  if(dLegacy(r))return el('small','warn','원본 파일 이관 필요');
  if(r.data.sourceUrl)return el('small','','외부 원본 링크');
  return el('small','warn','파일 미연결');
}
const dDrawLabel=id=>{const r=dRec(id);return r?r.data.title+' · '+(r.data.revision||'-'):''};

/* ---------- 삭제 (설계파트) ---------- */
async function dDeleteMany(ids,done){
  if(!ids.length||DS.deleting)return;   // T002-B203: 삭제 요청 중에 또 누르면 같은 삭제를 다시 보내지 않는다
  const names=ids.slice(0,5).map(id=>{const r=dRec(id);return '· '+(r?dRecName(r.kind,r.data)||id:id)}).join('\n');
  // T004: confirm 대신 창 (uiAsk). 답을 기다리는 동안 다른 삭제가 시작됐거나 기록이 이미 지워졌으면 그만큼 빼고 진행
  if(!await uiAsk(ids.length+'건을 삭제합니다.\n'+names+(ids.length>5?'\n외 '+(ids.length-5)+'건':'')+'\n\n삭제 이력은 남고, 앱이 올리거나 복사한 파일은 드라이브 휴지통으로 이동합니다(30일 안 복구 가능).\n다른 기록이 연결한 도면은 삭제되지 않습니다.',{ok:'삭제',danger:true}))return;
  if(DS.deleting)return;ids=ids.filter(id=>dRec(id));if(!ids.length)return;
  // 15건씩 나눠 보내고 진행을 보여 준다
  const all={deleted:[],blocked:[],trashed:0};DS.deleting=true;dWinRefresh();
  try{for(let i=0;i<ids.length;i+=15){setSave('삭제 중 '+Math.min(ids.length,i+15)+' / '+ids.length);
      const r=await api('d_delete',{ids:ids.slice(i,i+15)});all.deleted.push(...r.deleted);all.blocked.push(...r.blocked);all.trashed+=r.trashed}}
  catch(e){setSave(dErrMsg(e),true)}
  finally{DS.deleting=false;dWinRefresh()}
  const gone=new Set(all.deleted);DS.recs=DS.recs.filter(x=>!gone.has(x.id));
  if(all.deleted.length||all.blocked.length)setSave('삭제 '+all.deleted.length+'건'+(all.trashed?' · 파일 '+all.trashed+'개 휴지통':'')+(all.blocked.length?' · 삭제 안 됨 '+all.blocked.length+'건':''),!!all.blocked.length);
  if(all.blocked.length)await uiNote('삭제하지 못한 항목\n\n'+all.blocked.slice(0,15).map(b=>{const x=dRec(b.id);return '· '+(x?dRecName(x.kind,x.data):b.id)+': '+b.reason}).join('\n'));
  if(all.deleted.length)done&&done();
}
const dErrMsg=e=>/알 수 없는 설계도서 요청/.test(e.message)&&!/서버 버전/.test(e.message)?'서버(Apps Script)가 이 기능이 없는 이전 버전입니다. 배포 관리 → 연필 → 새 버전 → 배포를 확인하세요.':e.message;

/* ---------- 공용 목록 화면 ---------- */
function dListTab(box,s,c){
  if(c.banner){const b=el('div','dbox dban');b.append(el('b','',esc(c.banner[0])));if(c.banner[1])b.append(el('div','note',esc(c.banner[1])));box.append(b)}
  const fb=el('div','dfilter');const st=DS['f_'+c.key]||(DS['f_'+c.key]={q:'',f:'전체'});
  const q=el('input');q.type='search';q.placeholder=c.ph;q.value=st.q;q.setAttribute('aria-label',c.ph);fb.append(q);
  let sel=null;if(c.filters){sel=el('select');sel.setAttribute('aria-label','필터');c.filters.forEach(v=>{const o=el('option');o.value=v;o.textContent=v;sel.append(o)});sel.value=st.f;fb.append(sel)}
  if(c.sorts){if(st.s==null)st.s=0;const so=el('select');so.setAttribute('aria-label','정렬');c.sorts.forEach(([l],i)=>{const o=el('option');o.value=i;o.textContent='정렬: '+l;so.append(o)});so.value=st.s;so.onchange=()=>{st.s=+so.value;draw()};fb.append(so)}
  fb.append(el('span','grow'));
  if(c.extra)c.extra.forEach(b=>fb.append(b));
  if(c.csv)fb.append(dBtn('CSV','',()=>dCsv(s.id+'_'+c.csv[0]+'_'+dToday()+'.csv',c.csv[1],list().map(c.csv[2]))));
  if(c.add&&dCan(c.kind))fb.append(dBtn(c.add,'primary',()=>dForm(c.kind,null,s.id)));
  box.append(fb);
  const canDel=dStaff()&&c.kind!=='project',picked=new Set();let selBar=null,selAll=null,delBtn=null;
  let anchor=-1,clr=null;
  if(canDel){selBar=el('div','dselbar');const l=el('label','note');selAll=el('input');selAll.type='checkbox';l.append(selAll,document.createTextNode(' 보이는 항목 전체 선택'));
    delBtn=dBtn('선택 삭제','danger',()=>dDeleteMany([...picked],()=>{picked.clear();renderDesign()}));delBtn.disabled=true;
    clr=dBtn('선택 해제','',()=>{picked.clear();draw()});clr.hidden=true;
    selBar.append(l,delBtn,clr,el('small','note dselhint','체크 칸을 누른 채 위아래로 끌면 여러 줄 선택 · Shift+클릭은 범위 선택 · 선택 중에는 줄을 눌러도 열리지 않고 선택만 바뀝니다'));box.append(selBar);
    selAll.onchange=()=>{list().forEach(r=>selAll.checked?picked.add(r.id):picked.delete(r.id));draw()}}
  const upd=()=>{if(!canDel)return;delBtn.disabled=!picked.size;delBtn.textContent=picked.size?'선택 삭제 ('+picked.size+')':'선택 삭제';clr.hidden=!picked.size;tw.classList.toggle('dpicking',picked.size>0);
    const L=list();selAll.checked=L.length>0&&L.every(r=>picked.has(r.id))};
  const tw=el('div');box.append(tw);
  function list(){const qq=st.q.trim().toLowerCase();
    return dBy(s.id,c.kind).filter(r=>(!c.match||c.match(r,st.f))&&(!qq||[r.id].concat(c.text(r)).join(' ').toLowerCase().includes(qq))).sort(c.sorts?c.sorts[st.s||0][1]:c.sort||((a,b)=>a.created<b.created?1:-1))}
  function draw(){tw.innerHTML='';const L=list();
    if(!L.length){const e=el('div','dbox');if(dBy(s.id,c.kind).length)e.append(el('div','note','검색 조건에 맞는 항목이 없습니다.'));else{e.append(el('b','',esc(c.empty[0])),el('div','note',esc(c.empty[1])))}tw.append(e);return}
    const boxes={},trs={};
    const setPick=(id,on)=>{on?picked.add(id):picked.delete(id);if(boxes[id])boxes[id].checked=on;if(trs[id])trs[id].classList.toggle('dpk',on)};
    const range=(a,b,on)=>{for(let i=Math.min(a,b);i<=Math.max(a,b);i++)setPick(L[i].id,on)};
    const ck=(r,i)=>{const lb=el('label','dck');const x=el('input');x.type='checkbox';x.checked=picked.has(r.id);x.setAttribute('aria-label',r.id+' 선택');boxes[r.id]=x;lb.append(x);
      x.onkeydown=e=>e.stopPropagation();x.onchange=()=>{setPick(r.id,x.checked);anchor=i;upd()};
      lb.onclick=e=>{e.stopPropagation();if(e.detail)e.preventDefault()};   // 마우스는 아래 pointerdown이 처리, 키보드(Space)는 그대로
      lb.onpointerdown=e=>{if(e.button)return;e.preventDefault();
        if(e.shiftKey&&anchor>=0){range(anchor,i,picked.has(L[anchor].id));upd();return}
        const on=!picked.has(r.id);setPick(r.id,on);anchor=i;upd();let last=i;document.body.classList.add('ddrag');
        const mv=ev=>{const n=document.elementFromPoint(ev.clientX,ev.clientY);const tr=n&&n.closest('tr[data-i]');if(!tr||!tw.contains(tr))return;const k=+tr.dataset.i;if(k===last)return;range(i,k,on);last=k;upd()};
        const up=()=>{document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);document.body.classList.remove('ddrag')};
        document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up)};
      return lb};
    const open=(rec,e)=>{if(canDel&&picked.size){const i=L.indexOf(rec);if(e&&e.shiftKey&&anchor>=0)range(anchor,i,true);else{setPick(rec.id,!picked.has(rec.id));anchor=i}upd();return}dForm(c.kind,rec,s.id)};
    tw.append(dTable((canDel?['']:[]).concat(c.cols),L.map((r,i)=>({rec:r,cells:(canDel?[[ck(r,i)]]:[]).concat(c.row(r))})),open));
    if(canDel){[...tw.querySelectorAll('tbody tr')].forEach((tr,i)=>{tr.dataset.i=i;trs[L[i].id]=tr;tr.classList.toggle('dpk',picked.has(L[i].id));const td=tr.firstChild;if(td)td.classList.add('dckc')});upd()}
    if(c.foot)tw.append(el('div','note dfoot',esc(c.foot)))}
  q.oninput=()=>{st.q=q.value;draw()};if(sel)sel.onchange=()=>{st.f=sel.value;draw()};draw();
}

/* ---------- 도면 · 기준본 ---------- */
function dDrawings(box,s){
  const legacy=dBy(s.id,'drawing').filter(dLegacy).length;
  dListTab(box,s,{key:'drw',kind:'drawing',add:'+ 도면 등록',ph:'도면명·번호·공종·층 검색',extra:dStaff()?[dBtn('드라이브에서 가져오기','',()=>dDriveImport(s.id))]:null,
    banner:['새 Revision은 별도로 등록합니다. 이전 도면은 덮어쓰지 않습니다.','파일당 2GB · 이미 드라이브에 있는 도서는 "드라이브에서 가져오기"로 올리지 않고 바로 등록 · PDF·이미지는 바로 열람, CAD·ZIP은 보관 및 내려받기'+(legacy?' · 이전 앱에서 옮긴 도면 '+legacy+'건은 원본 파일 이관 필요':'')],
    filters:['전체'].concat(D_DISC,['파일 이관 필요']),
    match:(r,f)=>f==='전체'||(f==='파일 이관 필요'?dLegacy(r):r.data.discipline===f),
    text:r=>[r.data.title,r.data.number,r.data.discipline,r.data.stage,r.data.floor,r.data.tower,r.data.fileName],
    sort:(a,b)=>(a.data.date||'')<(b.data.date||'')?1:-1,
    csv:['도면목록',['ID','공종','도면번호','도면명','단계','Revision','발행일','날짜 구분','동','층','파일','원본 링크'],r=>{const d=r.data;return [r.id,d.discipline,d.number,d.title,d.stage,d.revision,d.date,d.dateNote,d.tower,d.floor,d.fileName,d.sourceUrl]}],
    cols:['공종 / 도면번호','도면명 / 파일','층·동','단계 / Revision','발행일'],
    row:r=>{const d=r.data,base=s.data.baselineDrawing===r.id;const t=el('div','',esc(d.title));if(base)t.append(document.createTextNode(' '),dTag('기준본','ok'));
      return [[d.discipline,d.number||'번호 미확인'],[t,dFileCell(r)],[[d.tower,d.floor].filter(Boolean).join(' ')||'-'],[(d.stage||'-')+' · '+(d.revision||'-')],[d.date||'-',d.dateNote==='도면 발행일'?'':d.dateNote]]},
    empty:['첫 기준도면을 등록합니다','건축도면과 구조도면을 공종·단계·Revision별로 구분합니다.']});
}

/** 드라이브에서 가져오기: 올리지 않고 드라이브 안에서 복사·등록. T004: 공통 창 틀, [선택한 파일 등록] = 머리줄 저장 자리 (Ctrl+S · Ctrl+Enter 도 같음) */
function dDriveImport(site){
  if(dWinBusy())return;
  const gen=++D_WIN.gen;let files=[],M='bundle',s0='';
  const ctl=uiWin({id:'dform',title:'드라이브에서 가져오기',saveText:'선택한 파일 등록',onSave:()=>doImport(),isDirty:()=>snapD()!==s0,onClose:dWinClosed});ctl._gen=gen;ctl._h.title='';
  const dlg=ctl.body;
  dlg.append(el('div','dbox note','파일을 다시 올리지 않습니다. 드라이브 안에서 현장 폴더로 복사한 뒤 도면으로 등록하므로 수백 MB도 몇 초면 끝납니다. '+
    '다른 계정의 폴더는 먼저 vinacmteam@gmail.com에 "뷰어"로 공유하세요. 링크를 비우면 이 현장 폴더에 직접 넣어 둔 파일 중 미등록 파일을 보여 줍니다.'));
  const row=el('div','dfilter');const li=el('input');li.type='url';li.placeholder='드라이브 폴더 또는 파일 링크 (비우면 현장 폴더)';li.setAttribute('aria-label','드라이브 링크');li.style.flex='1 1 420px';
  const go=dBtn('목록 불러오기','',()=>load());row.append(li,go);dlg.append(row);
  const mode=el('div','dmode');
  [['bundle','도서 묶음 1건으로 등록 (추천)','폴더를 도서 1권처럼 등록하고, 안의 파일은 기록 안에서 목록으로 보고 받습니다.'],['each','파일마다 도면 1건씩 등록','도면 한 장씩 Revision을 따로 관리할 때만 씁니다.']].forEach(([v,l,d])=>{
    const w=el('label','dmodeopt');const r=el('input');r.type='radio';r.name='dimpmode';r.value=v;r.checked=v===M;r.onchange=()=>{M=v;bt.disabled=M!=='bundle';bw.style.display=M==='bundle'?'':'none';[...tw.querySelectorAll('.dimpname')].forEach(x=>x.disabled=M==='bundle')};
    w.append(r,el('span','',' <b>'+esc(l)+'</b><br><small class="note">'+esc(d)+'</small>'));mode.append(w)});
  const bw=el('label','dff wide');const bt=el('input');bt.setAttribute('aria-label','묶음 이름');bw.append(el('span','dfl','묶음 이름 (도서명) <i>*</i>'),bt);
  dlg.append(mode);
  const com=el('div','dfm');com.append(bw);const C={};
  const fld=(k,l,node)=>{const w=el('label','dff');w.append(el('span','dfl',esc(l)),node);com.append(w);C[k]=node};
  const sel=(a,v)=>{const se=el('select');a.forEach(x=>{const o=el('option');o.value=x;o.textContent=x;se.append(o)});se.value=v;return se};
  const pj=dRec(site);
  fld('discipline','공종 (공통)',sel(D_DISC,'ARCH'));fld('stage','설계단계 (공통)',sel(D_DRAW_STAGE,pj&&D_DRAW_STAGE.indexOf(pj.data.baselineStage)>=0?pj.data.baselineStage:'TD'));
  const rv=el('input');rv.value='미확인';fld('revision','Revision (공통)',rv);
  const dt=el('input');dt.type='date';fld('date','도면 발행일 / 접수일 (공통)',dt);
  fld('dateNote','날짜 구분',sel(['도면 발행일','접수일 (발행일 미확인)'],'접수일 (발행일 미확인)'));
  const tw=el('div');const msg=el('div','why');msg.setAttribute('role','status');
  dlg.append(tw,com,msg);
  /* 고친 것 = 사람이 바꾼 링크 · 묶음 이름 · 공통 칸 · 등록 방식 (목록이 채운 묶음 이름은 빼고). 등록한 뒤에는 기준을 다시 잡는다 */
  function snapD(){return JSON.stringify([li.value.trim(),bt.dataset.auto?'':bt.value,M].concat(Object.keys(C).map(k=>C[k].value)))}
  s0=snapD();
  const live=()=>ctl._gen===gen&&ctl.dlg.open;
  async function load(){msg.textContent='목록을 불러오는 중';tw.innerHTML='';go.disabled=true;
    try{const r=await api('d_drive_list',{project:site,link:li.value.trim()});if(!live())return;files=r.files||[];msg.textContent='';if(!bt.value||bt.dataset.auto){bt.value=r.folderName||'';bt.dataset.auto='1'}
      const hd=el('div','note');hd.append(document.createTextNode(r.source+' · 미등록 파일 '+files.length+'개'+(r.limited?' (최대 300개까지 표시)':'')+' · '));
      const a=el('a','','현장 폴더 열기');a.href=r.siteUrl;a.target='_blank';a.rel='noopener';hd.append(a);tw.append(hd);
      if(!files.length){tw.append(el('div','dbox note','가져올 파일이 없습니다. 이미 등록된 파일은 목록에서 빠집니다.'));return}
      const t=el('table','dt');const th=el('tr');['','파일','크기 / 수정일','등록 이름 (파일마다 등록할 때)'].forEach(x=>th.append(el('th','',esc(x))));const thd=el('thead');thd.append(th);t.append(thd);
      const tb=el('tbody');files.forEach((f,i)=>{const tr=el('tr');const c=el('input');c.type='checkbox';c.checked=true;c.setAttribute('aria-label',f.name);f.chk=c;
        const nm=el('input','dimpname');nm.value=f.name.replace(/\.[^.]+$/,'');nm.setAttribute('aria-label','등록 이름 (파일마다 등록할 때)');nm.style.width='100%';nm.disabled=M==='bundle';f.nm=nm;
        const td0=el('td');td0.append(c);const td1=el('td');td1.append(el('div','',esc(f.name)),el('small','',esc(f.path||'')));const td2=el('td');td2.append(el('div','',esc(dSize(f.size))),el('small','',esc(f.modified)));
        const td3=el('td');td3.append(nm);f.st=el('small');td3.append(f.st);tr.append(td0,td1,td2,td3);tb.append(tr)});
      t.append(tb);const w=el('div','dtwrap dimplist');w.append(t);tw.append(w)}
    catch(e){if(live())msg.textContent=e.message}finally{go.disabled=false}}
  async function doImport(){
    if(!files.length)return {ok:false,error:'먼저 "목록 불러오기"로 등록할 파일을 불러오세요.',field:go};
    if(!C.date.value)return {ok:false,error:'도면 발행일 / 접수일을 입력하세요.',field:C.date};
    const pick=files.filter(f=>f.chk.checked&&!f.done);if(!pick.length)return {ok:false,error:'등록할 파일을 고르세요.'};
    if(M==='bundle')return doBundle(pick);
    let ok=0,bad=0;const why=[];
    for(let i=0;i<pick.length;i++){const f=pick[i];msg.textContent=(i+1)+' / '+pick.length+' 등록 중: '+f.name;f.st.textContent='등록 중';f.st.className='';
      try{const r=await api('d_drive_import',{project:site,item:{id:f.id,title:f.nm.value.trim(),discipline:C.discipline.value,stage:C.stage.value,revision:C.revision.value.trim(),date:C.date.value,dateNote:C.dateNote.value}});
        DS.recs.push(r.record);f.done=true;f.chk.disabled=true;f.st.textContent='등록됨 '+r.record.id;f.st.className='ok';ok++}
      catch(e){f.st.textContent=e.message;f.st.className='warn';bad++;if(why.indexOf(e.message)<0)why.push(e.message)}}
    /* T004 fix2 (V1R2-05): 실패가 있으면 띠에 실패 수와 이유. 전부 실패 = 실패로 돌려줌 (창 그대로, 성공 문구 없음). 일부 실패 = 성공 · 실패 건수 함께 */
    const whyT=why.slice(0,3).join(' / ')+(why.length>3?' 외 '+(why.length-3)+'가지':'');
    if(!ok){msg.textContent='등록 0건, 실패 '+bad+'건 (줄 아래 사유 확인).';setSave('드라이브 도면 등록 실패 '+bad+'건',true);
      return {ok:false,error:'등록하지 못했습니다. 실패 '+bad+'건: '+whyT}}
    msg.textContent='등록 '+ok+'건'+(bad?', 실패 '+bad+'건 (줄 아래 사유 확인)':'')+'. 닫으면 도면 목록에 반영됩니다.';
    DS.formRender=true;s0=snapD();
    if(bad){setSave('드라이브에서 도면 '+ok+'건을 등록했습니다. 실패 '+bad+'건',true);ctl.setStatus('일부 실패','bad');ctl.showBand('등록 '+ok+'건, 실패 '+bad+'건: '+whyT,'bad')}
    else setSave('드라이브에서 도면 '+ok+'건을 등록했습니다.');
    return true}
  bt.oninput=()=>{delete bt.dataset.auto};
  /** 묶음: 폴더 만들기 → 파일마다 드라이브 안에서 복사 → 기록 1건 저장 */
  async function doBundle(pick){
    const title=bt.value.trim();if(!title)return {ok:false,error:'묶음 이름을 입력하세요.',field:bt};
    const got=[];let folderId='',bad=0;
    try{
      for(let i=0;i<pick.length;i++){const f=pick[i];msg.textContent='드라이브 안에서 복사 '+(i+1)+' / '+pick.length+': '+f.name;f.st.textContent='복사 중';f.st.className='';
        try{if(f.inSite){got.push({id:f.id,name:f.name,size:f.size,type:f.type,path:f.path||''});f.st.textContent='현장 폴더 파일 그대로 사용'}
          else{if(!folderId){const b=await api('d_bundle_folder',{project:site,title:title});folderId=b.folderId}
            const r=await api('d_bundle_copy',{project:site,folderId:folderId,id:f.id,path:f.path||''});got.push(r.file);f.st.textContent='복사됨'}
          f.st.className='ok'}
        catch(e){f.st.textContent=e.message;f.st.className='warn';bad++}}
      if(!got.length)throw new Error('복사된 파일이 없어 등록하지 않았습니다.');
      msg.textContent='묶음 기록 저장 중';
      const data={title:title,discipline:C.discipline.value,stage:C.stage.value,revision:C.revision.value.trim(),date:C.date.value,dateNote:C.dateNote.value,files:got,notes:'드라이브에서 가져옴 · 파일 '+got.length+'개'+(bad?' (실패 '+bad+'개 제외)':'')};
      if(folderId)data.folderId=folderId;
      const r=await api('d_save',{record:{id:'',project:site,kind:'drawing',data:data}});DS.recs.push(r.record);
      pick.forEach(f=>{if(f.st.className==='ok'){f.done=true;f.chk.disabled=true}});
      msg.textContent='도서 묶음 1건 등록 (파일 '+got.length+'개'+(bad?', 실패 '+bad+'개':'')+'). 닫으면 도면 목록에 반영됩니다.';
      setSave('도서 묶음 "'+title+'"을(를) 등록했습니다.');DS.formRender=true;s0=snapD();return true}
    catch(e){msg.textContent=e.message;return {ok:false,error:e.message}}}
  load();
}

/* ---------- 건축 · 구조 비교 + 층별 검토표 ---------- */
function dCompare(box,s){
  const draws=dBy(s.id,'drawing').filter(r=>r.data.discipline!=='OTHER').sort((a,b)=>(a.data.date||'')<(b.data.date||'')?1:-1);
  const pick=dsc=>(draws.find(r=>r.data.discipline===dsc&&dHasFile(r))||draws.find(r=>r.data.discipline===dsc)||{}).id||'';
  const C=DS.cmp&&DS.cmp.site===s.id?DS.cmp:(DS.cmp={site:s.id,L:pick('ARCH'),R:pick('STR')});
  const ban=el('div','dbox dban');ban.append(el('b','','같은 층과 Grid를 기준으로 건축과 구조를 대조합니다.'),
    el('div','note','동일 층·Grid·축척·기준레벨을 먼저 확인합니다. 두 화면을 각각 이동·확대하며 대조합니다. 자동 CAD 중첩·치수 추출·AI 오류 검출은 하지 않습니다.'));box.append(ban);
  const fb=el('div','dfilter');
  const mk=(side,label)=>{const w=el('label','dpick');w.append(el('span','dfl',esc(label)));const se=el('select');const o0=el('option');o0.value='';o0.textContent='비교할 도면을 선택합니다';se.append(o0);
    draws.forEach(r=>{if(dIsBundle(r)){const g=el('optgroup');g.label=(r.data.discipline||'-')+' · '+r.data.title+' · '+(r.data.revision||'-')+' (묶음)';r.data.files.forEach((f,i)=>{const o=el('option');o.value=r.id+'#'+i;o.textContent=f.name;g.append(o)});se.append(g);return}
      const o=el('option');o.value=r.id;o.textContent=(r.data.discipline||'-')+' · '+r.data.title+' · '+(r.data.revision||'-')+(dHasFile(r)?'':' (파일 없음)');se.append(o)});se.value=C[side];se.onchange=()=>{C[side]=se.value};w.append(se);return w};
  fb.append(mk('L','왼쪽 (건축)'),mk('R','오른쪽 (구조 또는 수정본)'));
  const view=el('div','dcmp');
  if(!dP().external){const ml=el('label','note');const mc=el('input');mc.type='checkbox';mc.checked=DS.cmpDrive!==false;mc.onchange=()=>{DS.cmpDrive=mc.checked};ml.append(mc,document.createTextNode(' 드라이브 미리보기로 열기 (큰 파일 빠름)'));fb.append(ml)}
  fb.append(dBtn('나란히 열기','primary',()=>show()));
  const preset=()=>{const a=dRec(String(C.L).split('#')[0]),b=dRec(String(C.R).split('#')[0]);const P={};[a,b].forEach(r=>{if(!r)return;if(r.data.discipline==='ARCH'&&!P.archId)P.archId=r.id;if(r.data.discipline==='STR'&&!P.strId)P.strId=r.id});P.floor=(a&&a.data.floor)||(b&&b.data.floor)||'';P.tower=(a&&a.data.tower)||(b&&b.data.tower)||'';return P};
  if(dStaff())fb.append(dBtn('이 비교를 검토표에 기록','',()=>dForm('coverage',null,s.id,preset())));
  if(dCan('issue'))fb.append(dBtn('불일치 기록','',()=>dForm('issue',null,s.id,preset())));
  box.append(fb,view);
  async function pane(id){const p=el('div','dpane');const r=dAnyRec(id);
    if(!r){p.append(el('div','dempty','비교할 도면을 선택합니다.'));return p}
    const h=el('div','dpanehead');h.append(el('b','',esc(r.data.title)),el('span','note',esc((r.data.discipline||'-')+' · '+(r.data.stage||'-')+' · '+(r.data.revision||'-')+' · '+(r.data.floor||'층 미지정'))),el('span','grow'),dBtn('원본 열기','icon',()=>dOpen(r).catch(()=>{})));p.append(h);
    const body=el('div','dempty');p.append(body);
    if(!dHasFile(r)){body.textContent=r.data.sourceUrl?'외부 링크는 원본 열기로 검토합니다.':dLegacy(r)?'원본 파일 이관 필요':'연결된 파일이 없습니다.';return p}
    if(!dViewable(r)){body.textContent='CAD·ZIP 등은 화면에서 볼 수 없습니다. 원본 열기로 내려받아 확인합니다.';return p}
    if(!dP().external&&DS.cmpDrive!==false){const fr=el('iframe','dframe');fr.src='https://drive.google.com/file/d/'+r.data.fileKey.slice(6)+'/preview';fr.title=r.data.title;fr.allow='autoplay';body.replaceWith(fr);return p}
    if((r.data.size||0)>D_VIEW_MAX){body.textContent='';body.append(el('div','',esc('파일이 '+dSize(r.data.size)+'라 앱으로 받는 데 시간이 걸립니다.')),dBtn('그래도 불러오기','',async()=>{const q=el('div','dempty');p.replaceChild(q,body);await load(q)}));return p}
    await load(body);return p;
    async function load(body){
    body.textContent='원본을 불러오는 중';
    try{const f=await dFetchFile(r,x=>{body.textContent='원본을 불러오는 중 '+Math.round(x*100)+'%'});
      const fr=el(/pdf/.test(r.data.fileType||'')||/\.pdf$/i.test(r.data.fileName||'')?'iframe':'img','dframe');fr.src=f.url;fr.title=r.data.title;if(fr.tagName==='IMG')fr.alt=r.data.title;body.replaceWith(fr)}
    catch(e){body.textContent=e.message}}}
  async function show(){view.innerHTML='';const a=el('div','dpane'),b=el('div','dpane');view.append(a,b);a.replaceWith(await pane(C.L));view.children[1].replaceWith(await pane(C.R))}
  view.append(el('div','note dfoot','두 도면을 고른 뒤 "나란히 열기"를 누릅니다. 두 파일을 선택한 사실만으로 검토 완료 처리하지 않습니다.'));
  // 층별 검토표
  const cov=dBy(s.id,'coverage'),done=cov.filter(r=>r.data.status==='검토 완료').length;
  const hd=el('div','dsec dsecgap');hd.append(el('h3','','층별 검토표'),el('span','note',esc('완료 '+done+' / 등록 '+cov.length+' · 전체 대상 등록 전 전체 검토율로 간주하지 않습니다.')));box.append(hd);
  dListTab(box,s,{key:'cov',kind:'coverage',add:'+ 검토단위 등록',ph:'동·층·검토 범위 검색',filters:['전체','미검토','진행 중','검토 완료','자료 부족'],
    match:(r,f)=>f==='전체'||r.data.status===f,text:r=>[r.data.tower,r.data.floor,r.data.scope,r.data.evidence,r.data.reviewer],
    sort:(a,b)=>((a.data.tower||'')+(a.data.floor||''))<((b.data.tower||'')+(b.data.floor||''))?-1:1,
    cols:['동·층 / 검토 범위','건축도면','구조도면','상태','근거 / 확인자'],
    row:r=>{const d=r.data;return [[[d.tower,d.floor].filter(Boolean).join(' '),d.scope],[dDrawLabel(d.archId)||'미연결'],[dDrawLabel(d.strId)||'미연결'],[dTag(d.status,dStCls(d.status))],[d.evidence||'미검증',[d.reviewer,d.reviewedDate].filter(Boolean).join(' · ')]]},
    empty:['전체 검토 범위부터 등록합니다','층별·부재별 검토단위를 만들고 대응 건축·구조 도면을 연결합니다. 검토 근거가 있는 항목만 완료로 표시합니다.']});
}

/* ---------- 오류 · 검토의견 ---------- */
function dGoIssues(s,k){DS.ik=k;dGo('site',s.id,'issue')}
function dIssues(box,s){
  const k=DS.ik||'issue';
  const tw0=el('div','dikwrap'),tg=el('div','tabs');tw0.append(tg);[['issue','오류대장'],['comment','검토의견']].forEach(([v,l])=>{const n=dBy(s.id,v).length;const b=dBtn(l+' ('+n+')','',()=>{DS.ik=v;renderDesign()});b.setAttribute('aria-pressed',String(k===v));tg.append(b)});box.append(tw0);
  const ext=dP().external;
  dListTab(box,s,{key:k,kind:k,add:k==='issue'?'+ 오류 등록':'+ 의견 등록',ph:'동, 층, Grid, 검토의견 검색',
    banner:['종결에는 수정도면, 확인 Revision, 반영 근거, 확인자와 확인일이 모두 필요합니다. 재발한 항목은 같은 ID로 이어갑니다.',
      ext?'외부 사용자는 회신'+(dP().role==='외부 설계사'?'과 조치 상태(설계사 확인 · 수정 예정 · 부분반영)':'')+'만 작성할 수 있습니다. 줄을 눌러 회신을 남기세요.':'설계사 회신만으로 종결하지 않습니다. 수정도면에서 실제 반영을 확인한 뒤 종결합니다.'],
    filters:['전체','미해결'].concat(D_ISSUE_ST,['A급','B급','C급']),
    match:(r,f)=>f==='전체'||(f==='미해결'?r.data.status!=='종결':/급$/.test(f)?r.data.priority===f[0]:r.data.status===f),
    text:r=>{const d=r.data;return [d.title,d.tower,d.floor,d.grid,d.commentKo,d.commentEn,d.response,d.archValue,d.strValue]},
    sorts:[['중요도순',(a,b)=>((a.data.status==='종결')-(b.data.status==='종결'))||((a.data.priority||'Z')<(b.data.priority||'Z')?-1:(a.data.priority||'Z')>(b.data.priority||'Z')?1:0)||(a.id<b.id?-1:1)],
      ['최근 등록순',(a,b)=>a.created<b.created?1:a.created>b.created?-1:0],['오래된 등록순',(a,b)=>a.created<b.created?-1:a.created>b.created?1:0],['최근 수정순',(a,b)=>a.updated<b.updated?1:a.updated>b.updated?-1:0]],
    csv:[k==='issue'?'오류대장':'검토의견',['ID','제목','동','층','Grid','중요도','확인 상태','조치 상태','건축도면','구조도면','건축 내용','구조 내용','검토의견(한)','검토의견(영)','영향·확인 요청','설계사 회신','회신자','회신일','수정 확인 도면','확인 Revision','검증 근거','확인자','확인일','등록 일시','등록자','최종 수정','수정자'],
      r=>{const d=r.data;return [r.id,d.title,d.tower,d.floor,d.grid,d.priority,d.certainty,d.status,dDrawLabel(d.archId),dDrawLabel(d.strId),d.archValue,d.strValue,d.commentKo,d.commentEn,d.impact,d.response,d.responseBy,d.responseDate,dDrawLabel(d.evidenceDrawing),d.verifiedRevision,d.evidence,d.verifiedBy,d.verifiedDate,dTime(r.created),d.createdBy||'',dTime(r.updated),d.updatedBy||'']}],
    cols:['ID / 제목','위치','중요도 · 확인 상태','조치 상태','관련 도면','회신','등록'],
    row:r=>{const d=r.data;return [[el('small','mono',esc(r.id)),d.title],[[d.tower,d.floor].filter(Boolean).join(' ')||'위치 미지정',d.grid?'Grid '+d.grid:''],[dTag(D_PRI[d.priority]||d.priority||'-',d.priority==='A'?'warn':''),d.certainty],
      [dTag(d.status,dStCls(d.status)),d.verifiedRevision?'확인 '+d.verifiedRevision:''],[d.archId?dDrawLabel(d.archId):'ARCH 미연결',d.strId?dDrawLabel(d.strId):'STR 미연결'],
      [d.response?(d.response.length>60?d.response.slice(0,60)+'…':d.response):'미회신',d.responseBy?d.responseBy+(d.responseDate?' · '+d.responseDate:''):''],
      [dTime(r.created)||'-',[d.createdBy,r.updated&&r.updated!==r.created?'수정 '+dTime(r.updated).slice(5):''].filter(Boolean).join(' · ')]]},
    empty:[k==='issue'?'아직 등록된 오류가 없습니다':'아직 등록된 검토의견이 없습니다','실제 도면에서 확인한 사항을 등록합니다. 등록 0건은 오류 없음이나 검토 완료를 의미하지 않습니다.']});
}

/* ---------- 변경 이력 · 설계개요 ---------- */
function dChanges(box,s){
  dListTab(box,s,{key:'chg',kind:'change',add:'+ 변경 등록',ph:'변경 항목·값·위치 검색',
    banner:['이전 값과 변경 값, 그리고 영향을 받는 도면을 기록합니다.','MP → BD → TD → 인허가 승인본 → 착공용 → 변경설계. 근거 도면과 영향 범위를 함께 남깁니다.'],
    text:r=>{const d=r.data;return [d.title,d.before,d.after,d.tower,d.floor,d.fromRevision,d.toRevision,d.evidence,d.impact]},
    csv:['변경이력',['ID','변경 항목','이전 값','변경 값','이전 Revision','변경 Revision','동','층·Grid','근거','영향'],r=>{const d=r.data;return [r.id,d.title,d.before,d.after,d.fromRevision,d.toRevision,d.tower,d.floor,d.evidence,d.impact]}],
    cols:['항목 / 위치','이전 값','변경 값','비교 Revision','근거 / 영향'],
    row:r=>{const d=r.data;return [[d.title,[d.tower,d.floor].filter(Boolean).join(' ')],[d.before],[el('b','',esc(d.after||''))],[(d.fromRevision||'')+' → '+(d.toRevision||'')],[d.evidence,d.impact]]},
    empty:['변경사항을 누적 기록합니다','이전 값과 변경 값, 근거 도면과 영향 범위를 함께 남깁니다.']});
}
function dOverviewItems(box,s){
  dListTab(box,s,{key:'ovr',kind:'overview',add:'+ 개요 항목 등록',ph:'항목·값·근거 검색',
    banner:['도면에서 확인한 수치만 등록합니다.','권장 항목: 대지면적 · GFA · 동별 면적 · 층수 · 세대수·타입별 세대수 · 주차(차량/EV/오토바이/자전거) · 층고 · 천장고 · 슬래브 두께'],
    text:r=>{const d=r.data;return [d.metric,d.value,d.unit,d.tower,d.floor,d.source,d.revision,d.notes]},
    sort:(a,b)=>(a.data.metric||'')<(b.data.metric||'')?-1:1,
    csv:['설계개요',['ID','항목','값','단위','동','층·타입','근거','Revision','메모'],r=>{const d=r.data;return [r.id,d.metric,d.value,d.unit,d.tower,d.floor,d.source,d.revision,d.notes]}],
    cols:['항목','도면 확인 값','동 · 층 / 타입','근거','Revision'],
    row:r=>{const d=r.data;return [[d.metric],[el('b','mono',esc((d.value||'')+(d.unit?' '+d.unit:'')))],[[d.tower,d.floor].filter(Boolean).join(' ')||'-'],[d.source,d.notes],[d.revision||'-']]},
    empty:['설계개요를 도면 근거와 함께 정리합니다','현재 기준도면에서 확인한 값과 출처를 등록합니다. 참고 수치는 자동 입력하지 않습니다.']});
}

/* ---------- AI 검토 요청서 + 결과 가져오기 ---------- */
/* ---------- AI 검토 메뉴: 종류마다 목적·읽는 순서·판단 기준·출력이 다르다 ----------
   근거 (2026-12-03 확인): 건설법 135/2025/QH15 (2026-07-01 시행), 시행령 217/2026/NĐ-CP,
   소방법 55/2024/QH15 + 시행령 105/2025/NĐ-CP, QCVN 04:2021 (개정 01:2026은 2026-12-15 시행),
   QCVN 06:2022 + 개정 1:2023, QCVN 13:2018 (일부는 QCVN 07-11:2025로 대체) */
const D_STAGE_AI={
  'MP':'배치·규모 검토 단계: 상세 누락은 지적하지 말고 규모·지표·배치만 본다.',
  'CONCEPT':'계획 단계: 상세 누락은 지적하지 말고 규모·지표·배치·동선만 본다.',
  'BD':'기본설계(TKCS 수준): 주요 치수·구조 시스템·피난 계획·지표가 맞는지 본다. 상세·마감 누락은 C로만 적는다.',
  'TD':'기술설계(TKKT 수준): 도면 간 정합, 구조 부재 크기, 설비 경로, 피난·방화 상세까지 본다.',
  'ED':'실시설계(TKBVTC 수준): 시공·물량 산출이 가능한 수준인지 본다. 상세·일람표·사양 누락은 정식 지적 대상이다.'};
const D_RV=[
 {k:'permit',t:'인허가 지표 정합성',d:'승인된 지표·도서와 지금 도면이 맞는지',need:'개요표·면적표, 배치도, 기준층·지하층 평면, 단면, 승인 도서 사본',out:['issue','overview'],
  role:'인허가 담당',why:'2026-07-01부터 사업 승인 뒤 설계는 국가기관 심사 대신 발주처가 자체 심사하고 나중에 사후 점검을 받는다. 승인된 지표·도서에서 벗어난 설계를 먼저 걸러 사업 조정이나 허가 조정 리스크를 막는 것이 목적이다.',
  steps:['개요표·면적표에서 지표 값을 모두 뽑는다 (도면번호·쪽 기록).','[승인 기준값]이 있으면 항목마다 나란히 놓고 차이를 계산한다. 없으면 도면 안의 표끼리, 표와 평면끼리 비교한다.','배치도에서 건축선·이격거리·출입구·소방차 진입로 표기를 확인한다.','단면에서 건물 높이와 층수, 지하층 수를 확인한다.'],
  check:['대지면적, 건축면적, 건폐율(mật độ xây dựng), 용적률(hệ số sử dụng đất), 연면적(지상·지하 구분)','층수(지상·지하), 건물 높이, 기준층 층고','세대수·타입별 세대수, 상업·공용 면적, 계획 인구','주차대수(자동차·오토바이·EV)와 주차 면적','기능 배치 변경(용도 추가·삭제), 지하층 수 변경'],
  ref:['단위세대 사용면적 25㎡ 이상 (QCVN 04:2021 2.2.4)','주차 면적: 4세대당 25㎡ 이상이면서 세대 사용면적 100㎡당 20㎡ 이상, 세대당 오토바이·자전거 6㎡ 이상 (QCVN 04:2021)','건물 높이는 계획 지반고 기준, 옥상 안테나·피뢰침·태양광 등은 제외 (QCVN 04:2021 1.4.10)'],
  rule:'규모·지표·용도·층수·높이 차이는 permitImpact를 "인허가 조정 검토 필요"로 적어라. 승인 값이 없으면 "기준값 없음"이라고 쓰고 도면 안의 불일치만 지적하라.'},
 {k:'pair',t:'건축·구조 정합성',d:'같은 층의 건축과 구조가 맞는지',need:'같은 동·층의 건축 평면과 구조 평면, 기둥·보 일람표, 단면',out:['issue'],
  role:'건축·구조 협업 검토자',why:'시공 단계의 재작업과 설계변경 비용은 건축·구조 불일치에서 가장 많이 생긴다. 도면 글자·기호·표처럼 AI가 정확히 읽는 정보로 불일치를 잡는다.',
  steps:['각 도면의 Grid 이름과 Grid 간 치수 문자열을 표로 뽑는다.','구조 평면의 부재 기호(C1, W2, B3 등)를 뽑고 일람표의 크기와 맞춘다.','건축 평면의 벽·코어·샤프트 위치를 Grid 기준으로 적고 구조 평면과 비교한다.','레벨 표기(FFL·SSL·단차)를 층별로 표로 만들어 비교한다.'],
  check:['Grid 이름·간격이 두 도면에서 같은지','기둥·전단벽 위치와 일람표 크기','보 춤이 천장고·문·창 높이와 간섭하는지 (보 하부 레벨이 적혀 있는 곳만)','슬래브 단차·레벨 표기 (욕실·발코니·기계실)','계단·코어·승강기 샤프트 크기와 위치','설비 샤프트·슬래브 개구부가 구조 평면에 있는지','지하 램프 위치와 구조 슬래브 경사 표기'],
  ref:[],
  rule:'축척으로 길이를 재서 판단하지 마라. 도면에 적힌 치수·레벨·기호로만 비교하라. 마감선과 구조체선 차이는 오류로 단정하지 마라. 구조 안전성 판단은 구조설계자 확인 사항이다. 구조 부재 위치·크기 변경이 필요해 보이면 permitImpact에 "설계 조정"을 적어라.'},
 {k:'quality',t:'도서 기본 품질',d:'목록·번호·Revision·참조·도장',need:'도면 목록(Index)과 그 도면 세트 전체',out:['issue'],
  role:'도서 관리 담당',why:'제출·심사·승인 도서는 목록, 표제란, 승인 도장이 서로 맞아야 효력이 생긴다. 번호·Revision 혼선은 잘못된 도면으로 시공·견적하는 사고로 이어진다.',
  steps:['도면 목록을 표로 옮긴다 (번호, 제목, Revision, 날짜).','각 쪽의 표제란을 읽어 같은 표를 만든다.','두 표를 맞춰 누락·중복·불일치를 찾는다.','상세 참조 기호를 모아 가리키는 도면·상세 번호가 세트 안에 있는지 확인한다.'],
  check:['목록 대비 누락·중복 도면','표제란 도면번호·Revision·발행일과 목록의 일치','상세 참조 기호가 가리키는 도면·상세가 있는지','도면 안 치수 합계·소계 불일치','범례·약어 누락, 한·영·베트남어 제목 불일치','심사·승인 도서라면 쪽마다 심사(thẩm định)·승인 도장과 서명이 있는지, 도장 날짜가 맞는지'],
  ref:[],rule:'도장 유무는 도면에 보이는 것만 적고, 법적 효력 판단은 하지 마라.'},
 {k:'change',t:'Revision 변경 추적',d:'이전 판과 새 판의 차이, 인허가·공사비 영향',need:'같은 도면의 이전 Revision과 새 Revision (같은 범위)',out:['change'],
  role:'변경계약·설계변경 담당',why:'변경 내용을 빠짐없이 기록해야 변경계약과 공사비 정산의 근거가 된다. 일부 변경은 사업 조정이나 허가 조정 대상이 될 수 있다.',
  steps:['두 판의 도면 목록과 Revision 표를 먼저 비교해 바뀐 쪽을 찾는다.','클라우드·Revision 표기가 있는 곳을 모두 기록한다.','표기가 없는 쪽도 표제란, 치수, 실명, 일람표 숫자를 비교해 숨은 변경을 찾는다.','변경마다 영향 범주를 하나 고른다.'],
  check:['평면 배치·실 구성·용도 변경','면적·치수·레벨·층고 변경','구조 부재(기둥·벽·보·슬래브) 변경','외장·마감·사양 변경','세대 타입·세대수 변경','피난 계단·방화구획·소방 설비 변경','클라우드·Revision 표에 없는 숨은 변경'],
  ref:[],
  rule:'impact는 "인허가: …, 공사비: 증가/감소/불확실, 공기: …" 형식으로 써라. 규모·용도·층수·높이·주요 구조·피난 방식이 바뀌면 인허가에 "조정 검토 필요"를 적어라. 이전 판이 없으면 변경 추적을 하지 말고 그 사실만 요약에 적어라.'},
 {k:'follow',t:'기존 의견 반영 확인',d:'미해결 의견이 수정됐는지',need:'설계사가 보낸 최신 수정 도면',out:['followup'],
  role:'검토의견 종결 담당',why:'설계사 회신만 믿고 종결하면 같은 오류가 다음 단계로 넘어간다. 도면에서 실제 반영 여부를 확인한다.',
  steps:['아래 미해결 항목의 위치(동·층·Grid)를 먼저 찾아간다.','해당 위치의 값을 읽어 의견 내용과 비교한다.','반영됐더라도 주변에 새로 생긴 문제가 있는지 본다.'],
  check:['항목마다 반영 / 부분반영 / 미반영 / 재발 / 확인 불가 판정','판정 근거(도면번호·Revision·원본 파일·쪽·위치)'],
  ref:[],rule:'기존 ID를 그대로 써라. 첨부에 해당 위치가 없으면 "확인 불가"로 적어라. 종결 판단은 사람이 한다.'},
 {k:'cost',t:'견적 착수 전 도서 완성도',d:'물량·단가를 못 뽑는 곳, 견적 질의',need:'마감표, 창호표, 상세도, 평면, 사양서',out:['comment'],
  role:'적산·견적 담당',why:'견적은 도서 수준만큼 정확하다. 물량을 못 뽑거나 사양이 열려 있는 곳을 미리 질의해 두면 입찰 후 추가 요구와 변경 분쟁이 줄어든다.',
  steps:['공종별로(골조, 조적·미장, 방수, 마감, 창호·커튼월, 금속, 설비, 전기, 조경) 물량 산출에 필요한 도면이 있는지 표로 만든다.','마감표의 실명과 평면 실명을 맞춘다.','창호표 기호·수량과 평면 기호 개수를 맞춘다.','사양이 열린 항목을 찾는다.'],
  check:['마감표 실별 마감과 평면 실명 일치','"동등 이상(tương đương)", 브랜드만 지정, 두께·등급·규격 누락','창호표 수량·규격과 평면 개수 불일치','상세가 없어 물량 산출이 안 되는 부위 (방수 범위, 외장 하지, 단열)','도면 간 사양 충돌 (평면 지시와 사양서)','공급 범위 불명확 (발주처 지급, 별도 공사, 임차인 공사)'],
  ref:[],rule:'각 항목을 설계사에게 보낼 견적 질의(RFI) 문장으로 써라. impact에 공사비 영향(증가·감소·불확실)과 영향 공종을 적어라.'},
 {k:'mep',t:'MEP·천장고·주차장',d:'보·덕트와 천장고, 램프·주차 치수',need:'건축 평면·단면, 설비·전기 평면, 구조 보 배치, 지하 주차 평면',out:['issue'],
  role:'MEP 조정 검토자',why:'천장고 부족과 주차장 유효높이 부족은 준공 직전에 드러나 큰 재시공이 된다. 표기된 레벨로 미리 계산한다.',
  steps:['단면·천장 평면에서 층고, 보 하부 레벨, 천장 레벨을 뽑는다.','설비 평면에서 덕트·배관 크기와 높이 표기를 뽑는다.','층고 - 보 춤 - 설비 - 천장 마감으로 남는 높이를 계산한다 (적힌 값만 사용).','지하층의 램프 경사·폭, 주차 칸 크기, 램프·통로 유효높이 표기를 뽑는다.'],
  check:['보 하부 + 덕트·배관 + 천장 마감으로 계획 천장고가 확보되는지','설비 샤프트 크기·위치의 층간 연속성','스프링클러·소방 배관과 천장 배치','전기실·기계실·PS·EPS 공간','주차장 유효높이, 램프 경사, 주차 칸 크기','EV 충전 구역 위치와 구획'],
  ref:['주차 칸 최소 5.0m × 2.3m, 장애인용 폭 3.5m (QCVN 13:2018)','램프 횡경사 6% 이하, 보행자 겸용 램프는 보도 폭 0.8m 이상 (QCVN 13:2018)','EV 주차·충전 구역 규정 신설: QCVN 04:2021 개정 01:2026, 2026-12-15 시행. 충전 구역 사이 2m 이상 또는 높이 2m 이상 불연 벽'],
  rule:'계산에 쓴 값의 출처를 모두 적어라. 값이 하나라도 없으면 계산하지 말고 "설계사 확인 필요"로 적어라.'},
 {k:'pccc',t:'소방·피난 사전 점검',d:'소방 심사에서 자주 걸리는 항목',need:'기준층·지하층·옥상 평면, 피난 계단 상세, 배치도(소방차 진입), 소방 설비 계통도',out:['comment'],
  role:'소방(PCCC) 인허가 준비 담당',why:'소방 심사 대상 건물은 설계 검증과 소방 심사를 받아야 하고, 피난·방화 방식이 바뀌면 다시 심사받아야 한다. 심사 전에 자주 지적되는 항목을 미리 걸러 보완 요청 횟수를 줄인다.',
  steps:['건물 소방 높이(소방차 도로 면에서 최상층 창 하단까지)와 층수, 용도를 먼저 정리한다.','층마다 피난 계단 수·종류·위치와 계단까지의 경로를 확인한다.','방화구획 경계와 방화문·방화셔터 표기를 확인한다.','배치도에서 소방차 도로·작업 공간과 진입 개구부를 확인한다.','지하층 피난·배연과 주차장 구획을 확인한다.'],
  check:['층별 피난 계단 수와 서로 떨어진 배치, 계단 폭과 문 방향','피난 계단 형식(N1·N2·N3 등) 표기와 가압·배연 설비 표기','방화구획 면적 표기, 방화문·방화셔터 등급 표기','소방차 도로·작업 공간, 소방관 진입 개구부','소방용 승강기, 지하층 별도 피난 계단','스프링클러·옥내소화전·화재감지·배연 계통 표기 누락','EV 주차·충전 구역의 방화 구획'],
  ref:['적용 기준 판(QCVN 06)은 처음 의견·심사를 받은 판을 따르는 것이 원칙이다. 어느 판 기준인지 도면에서 확인되면 적어라.','소방 높이 정의: 소방차 접근 도로 최저면에서 최상층 외벽 창 하단까지 (QCVN 04:2021)'],
  rule:'QCVN 06 조항 번호와 수치를 단정하지 마라. 기준 위반이 의심되면 "QCVN 06 관련 조항 확인 필요"로 적고, 도면에서 읽은 사실만 쓴다. 피난·방화 방식 변경이 보이면 permitImpact를 "소방 재심사 검토 필요"로 적어라.'},
 {k:'overview',t:'설계개요 추출',d:'개요표 값을 관리대장으로 옮기기',need:'개요표·면적표, 단위세대 면적표',out:['overview'],
  role:'자료 정리 담당',why:'판단 없이 도면의 개요 수치를 그대로 옮겨 단계별 비교의 기준값을 만든다. 가장 빠르고 저렴한 검토다.',
  steps:['개요표·면적표를 찾아 항목을 그대로 옮긴다.','같은 항목이 여러 곳에 있으면 모두 적고 값이 다르면 요약에 적는다.'],
  check:['대지·건축면적, 연면적(지상·지하), 건폐율, 용적률','동별 층수·높이','세대수·타입별 세대수·전용면적','주차대수(차량·오토바이·EV)'],
  ref:[],rule:'판단하지 말고 옮기기만 하라. 값이 다르면 둘 다 overview로 적고 source에 위치를 구분해 적어라.'}
];
const D_PI='"permitImpact":"없음|설계 조정|인허가 조정 검토 필요|소방 재심사 검토 필요|확인 필요"';
const D_OUT_FMT={
 issue:'{"kind":"issue","title":"","priority":"A|B|C","certainty":"확인된 불일치|오류 의심|설계사 확인 필요","tower":"","floor":"","grid":"","archRef":"도면번호·Rev·원본 파일·쪽","strRef":"비교 도면번호·Rev·원본 파일·쪽 또는 기준값 출처","archValue":"읽은 값","strValue":"비교 값","basis":"판단 근거(기준·규정 또는 도면 간 비교)",'+D_PI+',"commentKo":"","commentEn":"","impact":""}',
 comment:'{"kind":"comment","title":"","priority":"A|B|C","certainty":"오류 의심|설계사 확인 필요","tower":"","floor":"","grid":"","archRef":"근거 도면·쪽","basis":"",'+D_PI+',"commentKo":"","commentEn":"","impact":""}',
 overview:'{"kind":"overview","metric":"항목명","value":"","unit":"","tower":"","floor":"층 또는 타입","source":"도면번호·원본 파일·쪽·위치","revision":""}',
 change:'{"kind":"change","title":"변경 항목","before":"","after":"","fromRevision":"","toRevision":"","tower":"","floor":"","evidence":"도면번호·원본 파일·쪽·위치",'+D_PI+',"impact":"인허가: … / 공사비: 증가|감소|불확실 / 공기: …"}',
 followup:'{"kind":"followup","id":"기존 ID","result":"반영|부분반영|미반영|재발|확인 불가","revision":"확인한 Revision","evidence":"도면번호·원본 파일·쪽·위치"}'};
function dReqText(s,opt){
  const d=s.data,bd=d.baselineDrawing&&dRec(d.baselineDrawing),sel=D_RV.filter(r=>opt.types.indexOf(r.k)>=0);
  if(!sel.length)return '';
  const draws=dBy(s.id,'drawing').filter(r=>r.data.discipline!=='OTHER').sort((a,b)=>(a.data.date||'')<(b.data.date||'')?1:-1);
  const open=dBy(s.id,'issue').concat(dBy(s.id,'comment')).filter(r=>r.data.status!=='종결').sort((a,b)=>(a.data.priority||'Z')<(b.data.priority||'Z')?-1:a.id<b.id?-1:1);
  const outs=[...new Set(sel.flatMap(r=>r.out))],L=[],stg=opt.stage||d.baselineStage||'';
  L.push('너는 DECV(대우건설 베트남법인) CM팀의 설계도서 검토자다. 이번 검토에서 맡은 역할: '+sel.map(r=>r.role).filter((x,i,a)=>a.indexOf(x)===i).join(', ')+'. 베트남 공동주택·복합개발 현장 실무 기준으로, 첨부한 도면만 근거로 검토한다.');
  L.push('');L.push('[현장]');
  L.push('- '+s.id+(d.name&&d.name!==s.id?' '+d.name:'')+(d.subtitle?' ('+d.subtitle+')':''));
  L.push('- 검토 단계: '+(stg||'미지정')+(D_STAGE_AI[stg]?' · '+D_STAGE_AI[stg]:''));
  L.push('- 지정 기준본: '+(d.baselineStage||'미설정')+(d.baselineDate?' '+d.baselineDate:'')+(bd?' · '+bd.data.title+' '+bd.data.revision:''));
  if(opt.scope)L.push('- 검토 범위: '+opt.scope+' (이 범위 밖은 보지 마라)');
  if(opt.attach&&opt.attach.length){L.push('');L.push('[첨부 파일]');opt.attach.forEach(x=>L.push('- '+x));
    L.push('근거를 적을 때는 첨부 파일의 쪽이 아니라 위에 적힌 원본 파일명과 원본 쪽 번호로 적어라.')}
  if(opt.basis){L.push('');L.push('[승인 기준값] 사용자가 입력한 승인 도서·허가 값이다. 도면 값과 다르면 이 값을 기준으로 판단하라.');opt.basis.split('\n').map(x=>x.trim()).filter(Boolean).forEach(x=>L.push('- '+x))}
  sel.forEach((r,i)=>{L.push('');L.push('━━ 검토 '+(i+1)+'. '+r.t+' ━━');
    L.push('[목적] '+r.why);
    L.push('[읽는 순서]');r.steps.forEach((x,j)=>L.push('  '+(j+1)+') '+x));
    L.push('[점검 항목]');r.check.forEach(x=>L.push('  - '+x));
    if(r.ref.length){L.push('[참고 기준] 아래 값은 2026-12 기준으로 확인한 것이다. 적용 판이 다를 수 있으니 근거로 쓸 때 출처를 함께 적어라.');r.ref.forEach(x=>L.push('  - '+x))}
    L.push('[판단 규칙] '+r.rule)});
  if(opt.focus){L.push('');L.push('[중점 요청] '+opt.focus)}
  L.push('');L.push('[공통 원칙]');
  L.push('- 먼저 첨부 전체를 훑어 쪽별로 도면번호·제목·Revision을 확인하라. 읽지 못한 쪽, 해상도 때문에 판독이 어려운 곳은 요약에 밝혀라.');
  L.push('- 도면번호, 수치, Grid, 위치를 지어내지 마라. 모든 항목에 근거(도면번호·Revision·원본 파일·쪽·위치)를 달아라.');
  L.push('- 확인 상태: 확인된 불일치(두 근거의 값이 명확히 다름) / 오류 의심 / 설계사 확인 필요.');
  L.push('- 중요도: A(안전·인허가·공기에 중대 영향), B(공간·간섭·공사비 영향), C(치수·표기).');
  L.push('- 대표층만 보고 전체를 확인했다고 하지 마라. 같은 문제가 여러 층에 반복되면 한 항목으로 묶고 해당 층을 모두 적어라.');
  L.push('- 항목은 중요도 순으로 최대 40개. 사소한 표기 오류는 묶어서 적어라.');
  if(sel.some(r=>r.k==='follow')){L.push('');L.push('[미해결 의견 '+open.length+'건'+(open.length>80?', 중요도 순 80건':'')+']');
    open.slice(0,80).forEach(r=>{const x=r.data;L.push('- '+r.id+' ['+(x.priority||'-')+'] '+x.title+' · '+x.status+([x.tower,x.floor,x.grid].filter(Boolean).length?' · '+[x.tower,x.floor,x.grid&&'Grid '+x.grid].filter(Boolean).join(' '):''))})}
  else if(open.length&&outs.some(k=>k==='issue'||k==='comment')){L.push('');L.push('[이미 등록된 의견 '+open.length+'건, 같은 내용은 다시 적지 마라]');open.slice(0,40).forEach(r=>L.push('- '+r.id+' '+r.data.title))}
  if(draws.length){L.push('');L.push('[등록 도면 '+draws.length+'건'+(draws.length>40?', 최근 40건':'')+']');
    draws.slice(0,40).forEach(r=>{const x=r.data;L.push('- '+[x.discipline||'-',x.stage||'-',x.revision||'-',x.number||'번호 미확인'].join(' · ')+' · '+x.title)})}
  L.push('');L.push('[출력 형식]');
  L.push('1) 검토 요약 (한국어): 실제 검토한 도면·층 / 검토하지 못한 범위와 이유 / 핵심 발견 3개 / 인허가·소방에 영향이 있는 항목 수.');
  L.push('2) 결과 항목을 아래 형식의 JSON 배열 하나로, ```json 코드 블록 하나에 담아라. 해당 없는 필드는 빈 문자열로 둔다.');
  outs.forEach(k=>L.push('   '+D_OUT_FMT[k]));
  L.push(opt.lang==='ko-en'?'3) commentEn에는 설계사에게 그대로 보낼 수 있는 영어 문장을 반드시 적어라.':'3) commentEn은 비워 둬도 된다.');
  L.push('찾은 것이 없으면 빈 배열 []을 내고, 요약에 그 이유를 적어라.');
  return L.join('\n');
}
/** AI 답변에서 JSON 배열을 찾아 등록할 형식으로 바꾼다 (issue·comment·overview·change·followup) */
function dParseAi(text){
  const m=/```(?:json)?\s*([\s\S]*?)```/i.exec(text);let raw=m?m[1]:text;
  const a=raw.indexOf('['),b=raw.lastIndexOf(']');if(a<0||b<a)throw new Error('JSON 배열을 찾지 못했습니다. AI 답변의 ```json 블록 전체를 붙여 넣으세요.');
  let arr;try{arr=JSON.parse(raw.slice(a,b+1))}catch(e){throw new Error('JSON 형식이 깨져 있습니다: '+e.message)}
  if(!Array.isArray(arr))throw new Error('배열 형식이 아닙니다.');
  const S=x=>typeof x==='string'?x.trim():x==null?'':String(x);
  return arr.filter(o=>o&&typeof o==='object').slice(0,200).map(o=>{const k=S(o.kind);
    if(k==='overview')return S(o.metric)&&S(o.value)?{kind:'overview',title:S(o.metric)+' = '+S(o.value)+(S(o.unit)?' '+S(o.unit):''),metric:S(o.metric),value:S(o.value),unit:S(o.unit),tower:S(o.tower),floor:S(o.floor),source:S(o.source)||'AI 검토',revision:S(o.revision),desc:S(o.source)}:null;
    if(k==='change')return S(o.title)?{kind:'change',title:S(o.title),before:S(o.before)||'-',after:S(o.after)||'-',fromRevision:S(o.fromRevision)||'미확인',toRevision:S(o.toRevision)||'미확인',tower:S(o.tower),floor:S(o.floor),evidence:S(o.evidence)||'AI 검토',pi:S(o.permitImpact),impact:[S(o.permitImpact)&&S(o.permitImpact)!=='없음'?'['+S(o.permitImpact)+']':'',S(o.impact)].filter(Boolean).join(' '),desc:S(o.before)+' → '+S(o.after)}:null;
    if(k==='followup'){const id=S(o.id);return id?{kind:'followup',id:id,title:id+' · '+S(o.result),result:S(o.result),revision:S(o.revision),evidence:S(o.evidence),desc:S(o.evidence)}:null}
    if(!S(o.title))return null;
    return {kind:k==='comment'?'comment':'issue',title:S(o.title).slice(0,200),priority:['A','B','C'].indexOf(S(o.priority).toUpperCase().charAt(0))>=0?S(o.priority).toUpperCase().charAt(0):'B',
      certainty:D_CERT.indexOf(S(o.certainty))>=0?S(o.certainty):'오류 의심',tower:S(o.tower),floor:S(o.floor),grid:S(o.grid),
      archValue:(S(o.archRef)?'['+S(o.archRef)+'] ':'')+S(o.archValue),strValue:(S(o.strRef)?'['+S(o.strRef)+'] ':'')+S(o.strValue),
      commentKo:S(o.commentKo)+(S(o.basis)?'\n근거: '+S(o.basis):''),commentEn:S(o.commentEn),pi:S(o.permitImpact),impact:[S(o.permitImpact)&&S(o.permitImpact)!=='없음'?'['+S(o.permitImpact)+']':'',S(o.impact)].filter(Boolean).join(' '),desc:S(o.commentKo)}}).filter(Boolean);
}
const D_KIND_KO={issue:'오류',comment:'검토의견',overview:'설계개요',change:'변경 이력',followup:'반영 확인'};
/** 여러 오류·의견을 1건으로 묶는다: 각 항목은 번호를 매겨 본문에 넣고, 원래 항목은 data.items에 보존 */
function dAiBundle(G,kind,title,bulk,who){
  const pri=G.map(x=>x.priority||'C').sort()[0],certs=G.map(x=>x.certainty);
  const cert=certs.every(c=>c==='확인된 불일치')?'확인된 불일치':certs.indexOf('오류 의심')>=0||certs.indexOf('확인된 불일치')>=0?'오류 의심':'설계사 확인 필요';
  const uniq=a=>[...new Set(a.filter(Boolean))].join(', ').slice(0,80);
  const loc=x=>[x.tower,x.floor,x.grid&&'Grid '+x.grid].filter(Boolean).join(' ');
  const ko=G.map((x,i)=>(i+1)+'. ['+(x.priority||'-')+'] '+x.title+(loc(x)?' ('+loc(x)+')':'')+(x.commentKo?'\n   '+x.commentKo.replace(/\n/g,'\n   '):'')+(x.note&&x.note!==bulk?'\n   담당자: '+x.note:'')).join('\n');
  const en=G.filter(x=>x.commentEn).length?G.map((x,i)=>(i+1)+'. '+(x.commentEn||x.title)).join('\n'):'';
  const vals=(f)=>G.map((x,i)=>x[f]?(i+1)+'. '+x[f]:'').filter(Boolean).join('\n');
  return {kind:kind,title:(title||'AI 검토 묶음')+' ('+G.length+'건)',priority:pri,certainty:cert,tower:uniq(G.map(x=>x.tower)),floor:uniq(G.map(x=>x.floor)),grid:'',
    archValue:vals('archValue'),strValue:vals('strValue'),commentKo:ko,commentEn:en,impact:[...new Set(G.map(x=>x.impact).filter(Boolean))].join('\n'),
    note:bulk||'항목별 담당자 의견은 본문 참조',who:who,edited:G.some(x=>x.edited),
    items:G.map(x=>({title:x.title,priority:x.priority,certainty:x.certainty,tower:x.tower,floor:x.floor,grid:x.grid,commentKo:x.commentKo,commentEn:x.commentEn,impact:x.impact,archValue:x.archValue,strValue:x.strValue,note:x.note||''}))};
}
/** 가져온 항목을 저장할 기록으로 만든다 (여러 건을 한 번에 보냄) */
function dAiRecord(s,it,P){
  const src='AI 검토 '+dToday()+' · '+(P.name||'')+' 가져옴 · 사람 확인 전';
  if(it.kind==='followup'){const r0=dRec(it.id);if(!r0||r0.project!==s.id)throw new Error('이 현장에 없는 ID입니다');
    const line=dToday()+' AI 확인: '+it.result+(it.revision?' ('+it.revision+')':'')+(it.evidence?' · '+it.evidence:'');
    const nd=Object.assign({},r0.data,{aiFollow:(r0.data.aiFollow?r0.data.aiFollow+'\n':'')+line});
    return {record:{id:r0.id,project:s.id,kind:r0.kind,data:nd},old:r0,ok:r0.id+'에 기록'}}
  let data;
  if(it.kind==='overview')data={metric:it.metric,value:it.value,unit:it.unit,tower:it.tower,floor:it.floor,source:it.source,revision:it.revision,notes:src+(it.note?' · 의견: '+it.note:'')};
  else if(it.kind==='change')data={title:it.title,before:it.before,after:it.after,fromRevision:it.fromRevision,toRevision:it.toRevision,tower:it.tower,floor:it.floor,evidence:it.evidence,impact:it.impact,reviewerNote:it.note||'',reviewSource:src+(it.edited?' · 담당자 수정':'')};
  else data={title:it.title,priority:it.priority,certainty:it.certainty,tower:it.tower,floor:it.floor,grid:it.grid,archValue:it.archValue,strValue:it.strValue,
    commentKo:it.commentKo,commentEn:it.commentEn,impact:it.impact,reviewerNote:it.note||'',status:'미조치',assignee:it.who||'',reviewSource:src+(it.items?' · '+it.items.length+'개 항목 묶음':'')+(it.edited?' · 담당자 수정':'')};
  if(it.items)data.items=it.items;
  return {record:{id:'',project:s.id,kind:it.kind,data:data}};
}
function dReview(box,s){
  const P=dP();
  const opt=DS.reqOpt&&DS.reqOpt.site===s.id?DS.reqOpt:(DS.reqOpt={site:s.id,types:[],scope:'',focus:'',lang:'ko',edited:false,attach:[]});
  const g=el('div','drv2'),L=el('div','drvcol'),R=el('div','drvcol');g.append(L,R);box.append(g);
  // ① 검토 종류 (왼쪽)
  const sec=el('section','dbox');const hd=el('div','dsec');hd.append(el('h3','','① 무엇을 검수할까요?'),el('span','note','한 번에 1~2개가 정확합니다'));sec.append(hd);
  const grid=el('div','drvgrid');
  D_RV.forEach(r=>{const w=el('label','drvopt');w.title='필요 도면: '+r.need;const c=el('input');c.type='checkbox';c.checked=opt.types.indexOf(r.k)>=0;
    c.onchange=()=>{opt.types=c.checked?opt.types.concat(r.k):opt.types.filter(x=>x!==r.k);w.classList.toggle('on',c.checked);upd();if(DS.needUpd)DS.needUpd()};w.classList.toggle('on',c.checked);
    w.append(c,el('span','','<b>'+esc(r.t)+'</b><small class="note">'+esc(r.d)+'</small>'));grid.append(w)});
  sec.append(grid);
  const ob=el('div','drvopts');
  const sc=el('input');sc.placeholder='대상 범위 (예: B동 3~5층)';sc.value=opt.scope;sc.setAttribute('aria-label','대상 범위');sc.oninput=()=>{opt.scope=sc.value.trim();upd()};
  const fc=el('input');fc.placeholder='중점 요청 (예: 램프 유효높이)';fc.value=opt.focus;fc.setAttribute('aria-label','중점 요청');fc.oninput=()=>{opt.focus=fc.value.trim();upd()};
  const lg=el('select');lg.setAttribute('aria-label','결과 언어');[['ko','결과: 한국어'],['ko-en','결과: 한국어 + 영어']].forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;lg.append(o)});lg.value=opt.lang;lg.onchange=()=>{opt.lang=lg.value;upd()};
  const sg=el('select');sg.setAttribute('aria-label','검토 단계');[['','검토 단계: 기준본 따름'],['MP','MP · 배치'],['CONCEPT','계획'],['BD','BD · 기본설계'],['TD','TD · 기술설계'],['ED','ED · 실시설계']].forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;sg.append(o)});sg.value=opt.stage||'';sg.onchange=()=>{opt.stage=sg.value;upd()};
  ob.append(sc,fc,lg,sg);sec.append(ob);
  const bk='decv_basis_'+s.id;if(opt.basis==null){try{opt.basis=localStorage.getItem(bk)||''}catch(e){opt.basis=''}}
  const bw=el('details','drvbasis');bw.open=!!opt.basis;const bsm=el('summary','','승인 기준값 입력 (선택) · 인허가 지표 정합성에 꼭 필요');
  const bt=el('textarea');bt.rows=4;bt.setAttribute('aria-label','승인 기준값');bt.value=opt.basis;
  bt.placeholder='승인 도서·허가의 값을 한 줄에 하나씩\n예) 1/500 승인: 대지 12,450㎡ / 건폐율 38% / 용적률 9.2 / 지상 35층·지하 3층\n예) 세대수 820 (A 420, B 400) / 주차 자동차 610대, 오토바이 1,640대';
  bt.oninput=()=>{opt.basis=bt.value.trim();try{localStorage.setItem(bk,bt.value)}catch(e){}upd()};
  bw.append(bsm,bt);sec.append(bw);L.append(sec);
  dPdfCut(L,s,opt,()=>upd());
  // 요청서 (오른쪽, 평소 접힘)
  const rq=el('section','dbox');const rh=el('div','dsec');const rinfo=el('span','note');
  const ta=el('textarea','dreq');ta.rows=18;ta.setAttribute('aria-label','검토 요청서');ta.hidden=true;ta.oninput=()=>{opt.edited=true;opt.text=ta.value;rs.hidden=false;info()};
  if(opt.edited&&opt.text)ta.value=opt.text;   // T001-U15: 다른 탭에 다녀와도 직접 고친 요청서를 잃지 않는다
  const tg=dBtn('보기 · 고치기','icon',()=>{ta.hidden=!ta.hidden;tg.textContent=ta.hidden?'보기 · 고치기':'접기'});
  const rs=dBtn('자동 작성으로','icon',()=>{opt.edited=false;opt.text='';rs.hidden=true;upd()},'직접 고친 내용을 버리고 다시 만듭니다');rs.hidden=!opt.edited;
  const cp=dBtn('복사','icon',()=>dCopy(ta.value,'검토 요청서를 복사했습니다.'),'채팅으로 검토할 때 PDF와 함께 붙여 넣습니다');
  const js=dBtn('관리대장 JSON','icon',()=>{const recs=(DS.recs||[]).filter(r=>r.project===s.id).map(r=>{let d=r.data;if(dP().external&&d&&'reviewerNote' in d){d=Object.assign({},d);delete d.reviewerNote}return {id:r.id,kind:r.kind,data:d}});   // T002-V1D-02: 외부 사용자 내려받기에는 내부용 담당자 의견을 넣지 않는다
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({site:s.id,exported:dToday(),records:recs},null,1)],{type:'application/json'}));a.download=s.id+'_관리대장_'+dToday()+'.json';document.body.append(a);a.click();a.remove()},'채팅 검토 때 함께 올리면 기존 ID를 정확히 참고합니다');
  rh.append(el('h3','','요청서'),rinfo,el('span','grow'),rs,tg,cp,js);rq.append(rh,ta);R.append(rq);
  function info(){const n=ta.value?ta.value.split('\n').length:0;rinfo.textContent=opt.types.length?(opt.edited?'직접 고침 · ':'자동 작성 · ')+n+'줄 · '+D_RV.filter(r=>opt.types.indexOf(r.k)>=0).map(r=>r.t).join(', '):'검토 종류를 고르면 자동으로 만들어집니다';
    [tg,cp].forEach(b=>b.disabled=!opt.types.length);if(!opt.types.length){ta.hidden=true;tg.textContent='보기 · 고치기'}}
  // 직접 고쳤으면 [첨부 파일]만 바꾼다
  function upd(){const auto=dReqText(s,opt);
    if(!opt.edited||!ta.value){ta.value=auto;info();return}
    const re=/\[첨부 파일\][\s\S]*?원본 쪽 번호로 적어라\./,blk=auto.match(re);
    // T001-U14: 자동 요청서에는 "[이번 검토]" 가 없어 첨부 목록이 안 들어갔다. 자동 작성과 같은 자리 ([승인 기준값] 또는 첫 검토 앞), 없으면 끝에 넣는다
    if(blk){if(re.test(ta.value))ta.value=ta.value.replace(re,blk[0]);else{const at=/\n\n(?=\[승인 기준값\]|━━ 검토 )/;ta.value=at.test(ta.value)?ta.value.replace(at,'\n\n'+blk[0]+'\n\n'):ta.value.replace(/\s*$/,'')+'\n\n'+blk[0]}}
    opt.text=ta.value;info()}
  upd();
  if(!P.external)dAiJobsBox(R,s);
  // ③ 결과 (오른쪽)
  const im=el('section','dbox');const ih=el('div','dsec');ih.append(el('h3','','③ 검토 결과'),el('span','note','골라서 등록 · "사람 확인 전" 상태로 들어갑니다'));im.append(ih);R.append(im);
  if(P.external){im.append(el('div','note','외부 사용자는 검토 결과를 등록할 수 없습니다. 결과는 설계파트에 전달해 주세요.'));return}
  const sum=el('div','drvsum');sum.hidden=true;
  const msg=el('div','why');msg.setAttribute('role','status');msg.textContent='자동 검토가 끝나면 여기에 요약과 등록할 항목이 나옵니다.';
  const pv=el('div');const run=dBtn('선택한 항목 등록','primary',()=>doImp());run.hidden=true;
  const raw=el('details','drvraw');const rsm=el('summary','','채팅 답변 붙여 넣기 · 원문 보기');
  const pa=el('textarea','dreq');pa.rows=8;pa.placeholder='Claude 대화창에서 받은 답변 전체를 붙여 넣고 "내용 확인"을 누르세요.';pa.setAttribute('aria-label','AI 검토 결과');
  raw.append(rsm,pa,dBtn('내용 확인','',()=>check()));
  im.append(sum,msg,pv,run,raw);
  DS.aiFill=t=>{pa.value=t;raw.open=false;check();im.scrollIntoView({behavior:'smooth',block:'start'})};
  function check(){msg.textContent='';pv.innerHTML='';run.hidden=true;sum.hidden=true;
    const t=pa.value||'';const cut=t.search(/```/);const sm=(cut>=0?t.slice(0,cut):'').trim();
    if(sm){sum.textContent=sm;sum.hidden=false}
    let L;try{L=dParseAi(t)}catch(e){msg.textContent=e.message;return}
    if(!L.length){msg.textContent='등록할 항목이 없습니다. 위 요약만 확인하세요.';return}
    // 공통 담당자·일괄 의견
    const top=el('div','drvbulk');
    const who=el('input');who.placeholder='담당자';who.value=P.name||'';who.setAttribute('aria-label','담당자');
    const bulk=el('input');bulk.placeholder='일괄 담당자 의견 (항목별 의견이 없을 때 적용). 예) 도면 확인함, 설계사 회신 요청';bulk.setAttribute('aria-label','일괄 담당자 의견');
    const all=el('label','note');const ac=el('input');ac.type='checkbox';ac.checked=true;ac.onchange=()=>L.forEach(it=>{if(!it.done){it.chk.checked=ac.checked;it.tr.classList.toggle('drvoff',!ac.checked)}});all.append(ac,' 전체 선택');
    const mode=el('select');mode.setAttribute('aria-label','등록 방식');[['each','등록 방식: 항목마다 따로'],['bundle','등록 방식: 보낼 곳별로 1건으로 묶기']].forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;mode.append(o)});
    const btitle=el('input');btitle.setAttribute('aria-label','묶음 제목');btitle.value='AI 검토 '+dToday()+' · '+(D_RV.filter(r=>(opt.types||[]).indexOf(r.k)>=0).map(r=>r.t).join(', ')||'검토 결과');btitle.hidden=true;
    const mhint=el('small','note','');
    const mupd=()=>{btitle.hidden=mode.value!=='bundle';mhint.textContent=mode.value==='bundle'?'오류는 오류대장 1건, 검토의견은 검토의견 1건으로 묶고, 각 항목은 그 안에 번호를 매겨 넣습니다. 변경 이력·설계개요는 따로 등록됩니다.':'항목마다 따로 관리하고 종결합니다 (설계사 회신과 종결을 항목별로 할 때).'};mode.onchange=mupd;mupd();
    top.append(all,who,bulk);const top2=el('div','drvbulk2');top2.append(mode,btitle,mhint);pv.append(top,top2);
    const tb=el('table','dt');const th=el('tr');['','보낼 곳','내용 · 담당자 의견','중요도','위치'].forEach(x=>th.append(el('th','',x)));const thd=el('thead');thd.append(th);tb.append(thd);const bd=el('tbody');
    const PRI=Object.keys(D_PRI);
    L.forEach(it=>{it.note='';const tr=el('tr');it.tr=tr;const c=el('input');c.type='checkbox';c.checked=true;c.setAttribute('aria-label',it.title);it.chk=c;c.onchange=()=>tr.classList.toggle('drvoff',!c.checked);
      it.st=el('small');const td0=el('td');td0.append(c);
      const td1=el('td');
      if(it.kind==='issue'||it.kind==='comment'){const sel=el('select','drvdest');sel.setAttribute('aria-label','보낼 곳');[['issue','오류대장'],['comment','검토의견']].forEach(([v,l])=>{const o=el('option');o.value=v;o.textContent=l;sel.append(o)});sel.value=it.kind;sel.onchange=()=>{it.kind=sel.value};td1.append(sel)}
      else td1.append(el('span','',esc(D_KIND_KO[it.kind])));
      const td2=el('td');const ttl=el('div','','<b>'+esc(it.title)+'</b>');const ds=el('small','note',esc((it.desc||'').slice(0,160)));
      const nt=el('div','drvnote');nt.hidden=true;
      td2.append(ttl,ds);if(it.pi&&it.pi!=='없음')td2.append(el('br'),el('span','drvpi',esc(it.pi)));
      const td3=el('td','',it.priority?esc(D_PRI[it.priority]||it.priority)+'<br><small>'+esc(it.certainty)+'</small>':esc(it.result||''));
      const td4=el('td','',esc([it.tower,it.floor,it.grid&&'Grid '+it.grid].filter(Boolean).join(' ')||'-'));
      // 고치기 줄
      const ed=el('tr','drvedit');ed.hidden=true;const etd=el('td');etd.colSpan=5;ed.append(etd);
      const refresh=()=>{ttl.innerHTML='<b>'+esc(it.title)+'</b>'+(it.edited?' <span class="drvtag">수정함</span>':'');ds.textContent=(it.commentKo||it.desc||'').slice(0,160);
        td3.innerHTML=it.priority?esc(D_PRI[it.priority]||it.priority)+'<br><small>'+esc(it.certainty)+'</small>':esc(it.result||'');
        td4.textContent=[it.tower,it.floor,it.grid&&'Grid '+it.grid].filter(Boolean).join(' ')||'-';
        nt.hidden=!it.note;nt.textContent=it.note?'담당자 의견: '+it.note:''};
      const isIC=it.kind==='issue'||it.kind==='comment';
      const fl=[['title','제목',0]];
      if(isIC)fl.push(['priority','중요도','pri'],['certainty','확인 상태','cert'],['tower','동'],['floor','층'],['grid','Grid / 위치'],['commentKo','검토의견 (한국어)',1],['commentEn','검토의견 (English)',1],['impact','영향 / 설계사 확인 요청',1]);
      else if(it.kind==='change')fl.push(['before','변경 전',1],['after','변경 후',1],['impact','영향',1]);
      else if(it.kind==='overview')fl.push(['value','값'],['unit','단위'],['source','출처']);
      const g=el('div','drvform');
      fl.forEach(([k,l,tp])=>{const w=el('label','');w.append(el('span','note',esc(l)));let f;
        if(tp==='pri'){f=el('select');PRI.forEach(x=>{const o=el('option');o.value=x;o.textContent=D_PRI[x];f.append(o)})}
        else if(tp==='cert'){f=el('select');D_CERT.forEach(x=>{const o=el('option');o.value=x;o.textContent=x;f.append(o)})}
        else if(tp===1){f=el('textarea');f.rows=2;w.className='wide'}else f=el('input');
        if(k==='title')w.className='wide';
        f.value=it[k]||'';f.oninput=f.onchange=()=>{it[k]=f.value;it.edited=true;refresh()};w.append(f);g.append(w)});
      if(it.kind!=='followup'){const w=el('label','wide');w.append(el('span','note','담당자 의견'+(isIC?' (오류·검토의견은 필수: 맞는 지적인지, 설계사에게 무엇을 요청할지)':'')));
        const f=el('textarea');f.rows=2;f.setAttribute('aria-label','담당자 의견');f.oninput=()=>{it.note=f.value.trim();refresh()};w.append(f);g.append(w);it.noteEl=f}
      etd.append(g,dBtn('닫기','icon',()=>{ed.hidden=true;eb.textContent='고치기 · 의견'}));
      const eb=dBtn('고치기 · 의견','icon',()=>{ed.hidden=!ed.hidden;eb.textContent=ed.hidden?'고치기 · 의견':'접기';if(!ed.hidden&&it.noteEl)it.noteEl.focus()});
      td2.append(nt,el('div','rowx drvrowact')),td2.lastChild.append(eb,it.st);
      tr.append(td0,td1,td2,td3,td4);bd.append(tr,ed)});
    tb.append(bd);const w=el('div','dtwrap dimplist');w.append(tb);pv.append(w);pv.items=L;pv.who=who;pv.bulk=bulk;pv.mode=mode;pv.btitle=btitle;run.hidden=false;run.disabled=false;
    const cnt={};L.forEach(x=>{cnt[x.kind]=(cnt[x.kind]||0)+1});
    msg.textContent=Object.keys(cnt).map(k=>D_KIND_KO[k]+' '+cnt[k]+'건').join(' · ')+'. 보낼 곳을 고르고, 틀린 항목은 체크를 빼세요. 오류·검토의견은 담당자 의견이 있어야 등록됩니다.'}
  async function doImp(){const L=(pv.items||[]).filter(it=>it.chk.checked&&!it.done);if(!L.length){msg.textContent='등록할 항목을 고르세요.';return}
    const bulk=pv.bulk.value.trim(),who=pv.who.value.trim();
    const miss=L.filter(it=>(it.kind==='issue'||it.kind==='comment')&&!it.note&&!bulk);
    if(miss.length){miss.forEach(it=>{it.st.textContent='담당자 의견 필요';it.st.className='warn'});msg.textContent='담당자 의견이 없는 항목이 '+miss.length+'건 있습니다. 항목별로 적거나 위 "일괄 담당자 의견"을 채우세요.';
      const f=miss[0];if(f.tr.nextSibling.hidden)f.tr.querySelector('.drvrowact button').click();f.tr.scrollIntoView({behavior:'smooth',block:'center'});return}
    run.disabled=true;let ok=0,bad=0;const cnt={};
    L.forEach(it=>{it.note=it.note||bulk;it.who=who});
    let units=L.map(it=>({it:it,members:[it]}));
    if(pv.mode.value==='bundle'){units=[];const grp={issue:[],comment:[]};
      L.forEach(it=>{if(grp[it.kind])grp[it.kind].push(it);else units.push({it:it,members:[it]})});
      const both=grp.issue.length&&grp.comment.length;
      Object.keys(grp).forEach(k=>{const G=grp[k];if(!G.length)return;if(G.length===1){units.push({it:G[0],members:G});return}
        units.push({it:dAiBundle(G,k,pv.btitle.value.trim()+(both?(k==='issue'?' · 오류':' · 검토의견'):''),bulk,who),members:G})})}
    const jobs=[];units.forEach(u=>{try{jobs.push({it:u.it,members:u.members,r:dAiRecord(s,u.it,P)})}catch(e){u.members.forEach(m=>{m.st.textContent=e.message;m.st.className='warn'});bad++}});
    for(let i=0;i<jobs.length;i+=50){const part=jobs.slice(i,i+50);msg.textContent=(i+part.length)+' / '+jobs.length+' 등록 중 (한 번에 보냄)';
      let res;try{res=(await api('d_save_many',{records:part.map(j=>j.r.record)})).results}catch(e){part.forEach(j=>{j.it.st.textContent=e.message;j.it.st.className='warn';bad++});continue}
      part.forEach((j,k)=>{const x=res[k]||{},it=j.it;
        if(x.error){j.members.forEach(m=>{m.st.textContent=x.error;m.st.className='warn'});bad++;return}
        if(j.r.old)DS.recs[DS.recs.indexOf(j.r.old)]=x.record;else DS.recs.push(x.record);
        j.members.forEach(m=>{m.st.textContent=j.r.ok||(j.members.length>1?'묶음 '+x.record.id+'에 포함':'등록됨 '+x.record.id);m.done=true;m.chk.disabled=true;m.st.className='ok'});
        ok++;cnt[it.kind]=(cnt[it.kind]||0)+1})}
    msg.textContent='등록 '+ok+'건'+(pv.mode.value==='bundle'?' (묶음 포함)':'')+' ('+Object.keys(cnt).map(k=>(k==='issue'?'오류대장':D_KIND_KO[k])+' '+cnt[k]).join(', ')+')'+(bad?', 실패 '+bad+'건':'')+'.';
    if(ok){const go=el('div','rowx');[['issue','오류대장 보기'],['comment','검토의견 보기']].filter(([k])=>cnt[k]).forEach(([k,l])=>go.append(dBtn(l,'',()=>dGoIssues(s,k))));msg.append(go)}
    run.disabled=false;setSave('AI 검토 결과 '+ok+'건을 등록했습니다.')}
}

/* ---------- 검토용 PDF 만들기: 필요한 쪽만 100쪽 이하로 잘라 AI에 첨부 ----------
 * 채팅 첨부 PDF는 100쪽 이하일 때만 그림까지 분석되므로 쪽을 골라 나눈다. 브라우저 안에서만 처리. */
let D_PDFLIB=null;
function dPdfLib(){
  if(window.PDFLib)return Promise.resolve(window.PDFLib);if(D_PDFLIB)return D_PDFLIB;
  const urls=['https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js','https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js'];
  D_PDFLIB=new Promise((ok,no)=>{let i=0;const next=()=>{if(i>=urls.length){D_PDFLIB=null;no(new Error('PDF 도구를 불러오지 못했습니다. 인터넷 연결을 확인하세요.'));return}
    const sc=document.createElement('script');sc.src=urls[i++];sc.onload=()=>window.PDFLib?ok(window.PDFLib):next();sc.onerror=()=>{sc.remove();next()};document.head.append(sc)};next()});
  return D_PDFLIB;
}
/** "1-12, 40~55, 60" → [1..12, 40..55, 60] (입력 순서 유지, 중복 제거) */
function dRange(txt,max){const out=[],bad=[];
  String(txt||'').replace(/전체/g,'1-'+max).split(/[,\s]+/).filter(Boolean).forEach(t=>{const m=/^(\d+)(?:[-~](\d+))?$/.exec(t);if(!m){bad.push(t);return}
    let a=+m[1],b=m[2]?+m[2]:a;if(a>b){const z=a;a=b;b=z}if(a<1||b>max){bad.push(t);return}for(let i=a;i<=b;i++)out.push(i)});
  return {pages:[...new Set(out)],bad:bad}}
function dRangeText(arr){const r=[];let a=null,b=null;arr.forEach(n=>{if(a===null){a=b=n}else if(n===b+1)b=n;else{r.push(a===b?a:a+'-'+b);a=b=n}});if(a!==null)r.push(a===b?a:a+'-'+b);return r.join(', ')}
/** 고른 쪽들을 maxPages 단위로 묶어 PDF 만들기 (브라우저 안) → [{name,blob,size,count,segs,map}] */
async function dBuildOuts(files,maxPages,base,onMsg){
  const L=await dPdfLib(),outs=[];let cur=null;
  const flush=async()=>{if(!cur)return;onMsg&&onMsg('파일 '+(outs.length+1)+' 저장 중');const blob=new Blob([await cur.doc.save({useObjectStreams:true})],{type:'application/pdf'});
    outs.push({blob:blob,size:blob.size,count:cur.count,segs:cur.segs});cur=null};
  for(const f of files){onMsg&&onMsg(f.name+' 여는 중 ('+dSize(f.size)+')');
    const src=await L.PDFDocument.load(await f.file.arrayBuffer(),{ignoreEncryption:true,updateMetadata:false});let rest=f.pages.slice();
    while(rest.length){if(!cur)cur={doc:await L.PDFDocument.create(),count:0,segs:[]};
      const take=rest.splice(0,maxPages-cur.count);onMsg&&onMsg(f.name+'에서 '+take.length+'쪽 옮기는 중');
      (await cur.doc.copyPages(src,take.map(n=>n-1))).forEach(x=>cur.doc.addPage(x));
      cur.segs.push({name:f.name,src:take,from:cur.count+1,to:cur.count+take.length});cur.count+=take.length;if(cur.count>=maxPages)await flush()}}
  await flush();
  return outs.map((o,i)=>Object.assign(o,{name:base+(outs.length>1?'_'+(i+1)+'of'+outs.length:'')+'.pdf',map:dSegMap(o.segs)}));
}
/* AI 검토 요청: 파일 고르기 → 버튼 한 번 (자르기·나누기·올리기·보내기·결과 불러오기 자동) */
function dPdfCut(box,s,opt,updReq){
  const st=DS.pdf&&DS.pdf.site===s.id?DS.pdf:(DS.pdf={site:s.id,files:[],outs:[]});
  const staff=dStaff();
  const sec=el('section','dbox dai');const hd=el('div','dsec');hd.append(el('h3','','② 도면 PDF 고르고 신청'),el('span','note','PDF 고르기 → 방식 고르기 → 신청. 필요한 쪽만 보내려면 쪽 범위를 고치세요.'));sec.append(hd);
  const need=el('div','drvhint');sec.append(need);
  const fi=el('input');fi.type='file';fi.accept='.pdf,application/pdf';fi.multiple=true;fi.setAttribute('aria-label','검토할 PDF 고르기');
  const top=el('div','dfilter');top.append(fi,el('small','note','G: 드라이브 동기화 폴더의 원본을 바로 고르면 됩니다. 파일은 이 브라우저에서 자른 뒤 회사 드라이브를 거쳐 Claude로만 갑니다.'));sec.append(top);
  const tw=el('div');sec.append(tw);
  // 방식 하나 고르기 → 신청
  const MODES=(staff?[['claude-sonnet-5-5','자동 검토 · Sonnet 5.5','추천. 몇 분 뒤 결과가 오른쪽에 자동으로 채워짐'],['claude-opus-5-5','자동 검토 · Opus 5.5','더 정밀, 비용 약 2배']]:[])
    .concat([['chat','채팅용 PDF 받기','100쪽 이하로 잘라 내려받고, Claude 대화창에 직접 첨부']]);
  if(!MODES.some(m=>m[0]===st.model))st.model=MODES[0][0];
  const mb=el('div','dmode dmode3');const md={get value(){return st.model}};
  MODES.forEach(([v,l,d])=>{const w=el('label','dmodeopt');const r=el('input');r.type='radio';r.name='daimode';r.value=v;r.checked=st.model===v;r.onchange=()=>{st.model=v;tally()};
    w.append(r,el('span','',' <b>'+esc(l)+'</b><br><small class="note">'+esc(d)+'</small>'));mb.append(w)});
  sec.append(mb);
  const ctl=el('div','dfilter dairow');const sum=el('span','note');
  const go=dBtn('신청','primary dbig',()=>st.model==='chat'?buildChat():runAi());const chat=go;
  ctl.append(go,sum);sec.append(ctl);
  const msg=el('div','why');msg.setAttribute('role','status');sec.append(msg);
  const outBox=el('div');sec.append(outBox);box.append(sec);
  md.onchange=()=>{st.model=md.value;tally()};
  DS.needUpd=()=>tally();
  fi.onchange=async()=>{const list=[...(fi.files||[])];fi.value='';if(!list.length)return;
    let L;try{msg.textContent='PDF 도구를 불러오는 중';L=await dPdfLib()}catch(e){msg.textContent=e.message;return}
    for(const f of list){if(st.files.some(x=>x.name===f.name&&x.size===f.size))continue;
      const it={file:f,name:f.name,size:f.size,count:0,range:'',err:''};st.files.push(it);draw();
      msg.textContent=f.name+' 읽는 중 ('+dSize(f.size)+')'+(f.size>300*1048576?' · 큰 파일이라 시간이 걸립니다':'');
      try{const doc=await L.PDFDocument.load(await f.arrayBuffer(),{ignoreEncryption:true,updateMetadata:false});it.count=doc.getPageCount();it.range='1-'+it.count}
      catch(e){it.err='읽을 수 없는 PDF입니다 ('+e.message.slice(0,60)+')'}
      draw()}
    msg.textContent='준비됐습니다. 방식을 고르고 "신청"을 누르세요.'};
  function picked(){return st.files.filter(f=>f.count&&f.pages&&f.pages.length)}
  function tally(){let n=0,bad=0;st.files.forEach(f=>{if(!f.count)return;const r=dRange(f.range,f.count);f.pages=r.pages;f.bad=r.bad;n+=r.pages.length;bad+=r.bad.length});
    const m=md.value,cost=((n*4500+20000)*(m==='claude-opus-5-5'?4:2)+30000*(m==='claude-opus-5-5'?20:10))/1e6*0.5;
    sum.textContent=n?n+'쪽'+(m!=='chat'?' · 예상 최대 약 $'+cost.toFixed(2)+' (배치 50% 할인 반영)':'')+(n>600&&m!=='chat'?' · 자동 검토는 한 번에 600쪽까지':'')+(bad?' · 잘못된 쪽 범위':''):'PDF를 먼저 고르세요';
    const ty=D_RV.filter(r=>opt.types.indexOf(r.k)>=0);
    need.innerHTML=ty.length?'<b>준비할 도면</b><br>'+ty.map(r=>'· '+esc(r.t)+': '+esc(r.need)).join('<br>'):'<span class="warn">먼저 ①에서 검토 종류를 고르세요.</span>';
    if(!ty.length)sum.textContent='검토 종류를 먼저 고르세요';
    go.disabled=!ty.length||!n||!!bad||(n>600&&m!=='chat');
    st.files.forEach(f=>{if(f.cnt)f.cnt.textContent=f.count?(f.pages||[]).length+'쪽'+(f.bad&&f.bad.length?' · 확인: '+f.bad.join(' '):''):''})}
  function draw(){tw.innerHTML='';if(!st.files.length){tally();return}
    const t=el('table','dt');const th=el('tr');['파일','크기','쪽 범위 (기본: 전체)','보낼 쪽',''].forEach(x=>th.append(el('th','',x)));const thd=el('thead');thd.append(th);t.append(thd);const tb=el('tbody');
    st.files.forEach((f,i)=>{const tr=el('tr');const rg=el('input','drange');rg.value=f.range;rg.placeholder=f.count?'예: 1-12, 40-55':'';rg.disabled=!f.count;rg.setAttribute('aria-label',f.name+' 쪽 범위');
      rg.oninput=()=>{f.range=rg.value;tally()};f.cnt=el('small');
      const td3=el('td');td3.append(rg);const td4=el('td');td4.append(f.cnt);const td5=el('td');td5.append(dBtn('빼기','icon',()=>{st.files.splice(i,1);draw()}));
      tr.append(el('td','',esc(f.name)+(f.err?'<br><small class="warn">'+esc(f.err)+'</small>':'')),el('td','',esc(dSize(f.size))+(f.count?'<br><small>'+f.count+'쪽</small>':f.err?'':'<br><small>읽는 중</small>')),td3,td4,td5);tb.append(tr)});
    t.append(tb);const w=el('div','dtwrap');w.append(t);tw.append(w);tally()}
  const base=()=>s.id+'_검토용_'+dToday();
  async function buildChat(){tally();const sel=picked();if(!sel.length)return;chat.disabled=go.disabled=true;outBox.innerHTML='';
    try{st.outs.forEach(o=>o.url&&URL.revokeObjectURL(o.url));st.outs=await dBuildOuts(sel,100,base(),m=>{msg.textContent=m});st.outs.forEach(o=>{o.url=URL.createObjectURL(o.blob)});
      opt.attach=st.outs.map(o=>o.name+' ('+o.count+'쪽): '+o.map);updReq();
      const b=el('div','dbox dkeyout');b.append(el('b','','채팅용 파일 '+st.outs.length+'개 (100쪽 이하) · 요청서의 [첨부 파일]에 쪽 대응표를 넣었습니다'));
      st.outs.forEach(o=>{const r=el('div','rowx');const a=el('a','',esc(o.name));a.href=o.url;a.download=o.name;r.append(a,el('small','note',o.count+'쪽 · '+dSize(o.size)+' · '+esc(o.map)));b.append(r)});
      b.append(dBtn('모두 받기','primary',async()=>{for(const o of st.outs){const a=document.createElement('a');a.href=o.url;a.download=o.name;document.body.append(a);a.click();a.remove();await new Promise(z=>setTimeout(z,400))}}));
      b.append(el('small','note','받은 파일을 요청서(위 "요청서 복사")와 함께 Claude 대화창에 올리세요.'));outBox.append(b);msg.textContent='완료.'}
    catch(e){msg.textContent='만들지 못했습니다: '+e.message}finally{tally()}}
  async function runAi(){tally();const sel=picked();if(!sel.length)return;
    // T001-U10: 비용이 드는 신청이라 보내기 전에 쪽수·예상 비용을 한 번 확인. T004: confirm 대신 창 (uiAsk), 답한 뒤 단추 상태를 다시 확인
    if(!await uiAsk('AI 자동 검토를 신청합니다 ('+(md.value==='claude-opus-5-5'?'Opus 5.5':'Sonnet 5.5')+').\n'+sum.textContent+'\n보낸 뒤에는 화면에서 취소할 수 없습니다. 계속할까요?',{ok:'신청'}))return;
    if(!go.isConnected||go.disabled)return;
    go.disabled=chat.disabled=true;outBox.innerHTML='';
    const say=t=>{msg.textContent=t;go.textContent=t.length>28?t.slice(0,28)+'…':t};
    try{
      let outs=await dBuildOuts(sel,600,base(),say),parts=[];
      for(const o of outs)parts=parts.concat(await dSplitOut(o,say));
      if(parts.length>20)throw new Error('나눈 조각이 '+parts.length+'개라 너무 많습니다 (최대 20개). 쪽 범위를 줄이세요.');
      opt.attach=parts.map(o=>o.name+' ('+o.count+'쪽): '+o.map);updReq();
      const prompt=(document.querySelector('textarea[aria-label="검토 요청서"]')||{}).value||'';
      const files=[];
      for(let i=0;i<parts.length;i++){const o=parts[i];
        const up=await dUpload(s.id,new File([o.blob],o.name,{type:'application/pdf'}),p=>say('올리는 중 '+(i+1)+'/'+parts.length+' · '+Math.round(p*100)+'%'),'AI');
        files.push({id:up.fileKey.slice(6),name:o.name,pages:o.count})}
      say('Claude에 보내는 중');
      await api('d_ai_submit',{project:s.id,files:files,model:md.value,prompt:prompt});
      msg.textContent='보냈습니다. 결과가 나오면 오른쪽 "③ 검토 결과"에 자동으로 채워집니다. 이 화면을 떠나도 되고, 돌아오면 이어서 받습니다.';
      setSave('AI 검토를 보냈습니다 ('+parts.reduce((a,o)=>a+o.count,0)+'쪽, 파일 '+parts.length+'개).');
      if(DS.aiReload)DS.aiReload()}
    catch(e){msg.textContent='보내지 못했습니다: '+dErrMsg(e)}
    finally{go.textContent='신청';tally()}}
  draw();
}

/* ---------- AI 검토 실행: 잘라 낸 PDF를 현장 폴더(AI검토)에 올리고 서버가 Claude API 배치로 보냄 ---------- */
const D_AI_PART=40*1048576;   // 서버가 Claude로 한 번에 넘길 수 있는 크기(약 50MB)보다 작게
const dSegMap=segs=>segs.map(g=>g.from+'~'+g.to+'쪽 = '+g.name+' 원본 '+dRangeText(g.src)+'쪽').join(' / ');
/** 40MB 넘는 파일은 쪽을 반씩 나눠 40MB 이하 조각으로 (원본 쪽 대응 유지) */
async function dSplitOut(o,onMsg){
  if(o.size<=D_AI_PART)return [o];
  const L=await dPdfLib(),src=await L.PDFDocument.load(await o.blob.arrayBuffer(),{ignoreEncryption:true,updateMetadata:false}),out=[];
  const segsOf=(a,b)=>{const r=[];let k=1;(o.segs||[]).forEach(g=>{const x=Math.max(a,g.from),y=Math.min(b,g.to);if(x>y)return;r.push({name:g.name,src:g.src.slice(x-g.from,y-g.from+1),from:k,to:k+y-x});k+=y-x+1});return r};
  const make=async(a,b)=>{onMsg&&onMsg(o.name+' '+a+'~'+b+'쪽 나누는 중');const d=await L.PDFDocument.create();(await d.copyPages(src,Array.from({length:b-a+1},(_,i)=>a-1+i))).forEach(p=>d.addPage(p));
    const blob=new Blob([await d.save({useObjectStreams:true})],{type:'application/pdf'});
    if(blob.size>D_AI_PART){if(a===b)throw new Error(o.name+'의 '+a+'쪽 한 장이 40MB를 넘어 보낼 수 없습니다. 그 쪽을 빼고 다시 만드세요.');const m=Math.floor((a+b)/2);await make(a,m);await make(m+1,b);return}
    out.push({blob:blob,size:blob.size,count:b-a+1,segs:segsOf(a,b)})};
  await make(1,o.count);
  return out.map((x,i)=>Object.assign(x,{name:o.name.replace(/\.pdf$/i,'')+'-'+String.fromCharCode(97+i)+'.pdf',map:dSegMap(x.segs)}));
}
function dAiJobsBox(box,s){
  const sec=el('section','dbox');const hd=el('div','dsec');hd.append(el('h3','','AI 검토 작업'));const info=el('span','note');hd.append(info,el('span','grow'));
  const rf=dBtn('상태 새로 고침','icon',()=>load());hd.append(rf);sec.append(hd);const tw=el('div');sec.append(tw);box.append(sec);
  let timer=null;DS.aiReload=()=>load();DS.aiDone=DS.aiDone||{};
  let busyLoad=false,again=false;
  async function load(){if(!document.body.contains(sec))return;if(busyLoad){again=true;return}busyLoad=true;again=false;   // T001-U04: 이미 바뀐 화면의 타이머는 요청하지 않고, 받는 중에 또 부르면 끝난 뒤 한 번만 더
    try{const r=await api('d_ai_jobs',{project:s.id});
      const fresh=r.jobs.find(j=>j.status==='ended'&&!j.costed&&!DS.aiDone[j.id]);   // 막 끝난 검토는 자동으로 결과 채우기
      if(fresh){DS.aiDone[fresh.id]=1;setTimeout(()=>{const b=[...tw.querySelectorAll('button')].find(x=>x.textContent==='결과 불러오기');if(b)b.click()},300)}
      info.textContent=r.ready?'이번 달 사용 약 $'+r.spent+' / 한도 $'+r.limit:'Claude API 열쇠가 아직 등록되지 않았습니다 (관리자 설정 필요)';draw(r.jobs);
      clearTimeout(timer);if(r.jobs.some(j=>j.status==='in_progress'||j.status==='canceling')&&document.body.contains(sec))timer=setTimeout(load,10000)}
    catch(e){info.textContent=e.message}finally{busyLoad=false;if(again)load()}}
  function draw(jobs){tw.innerHTML='';if(!jobs.length){tw.append(el('div','note','아직 보낸 검토가 없습니다. 왼쪽에서 PDF를 고르고 "신청"을 누르세요.'));return}
    const st={in_progress:'검토 중',canceling:'취소 중',ended:'완료',failed:'실패',empty:'답변 없음 · 다시 신청'};
    tw.append(dTable(['보낸 시각','파일','상태','비용',''],jobs.map(j=>{const act=el('div','rowx');
      if(j.status==='ended')act.append(dBtn('결과 불러오기','primary',async e=>{e.stopPropagation();const b=e.currentTarget;b.disabled=true;b.textContent='불러오는 중';
        try{const r=await api('d_ai_result',{id:j.id});if(r.status!=='ended'){setSave('아직 검토 중입니다.');b.disabled=false;b.textContent='결과 불러오기';return}
          if(!String(r.text||'').trim()){setSave(r.stop==='max_tokens'?'AI가 생각하다 출력 한도에 걸려 답변이 비었습니다. 한도를 늘렸으니 같은 PDF로 다시 신청해 주세요.':'답변이 비어 있습니다 ('+r.stop+'). 다시 신청해 주세요.',true);load();return}
          if(DS.aiFill)DS.aiFill(r.text);
          setSave('AI 검토 결과를 불러왔습니다'+(r.cost!=null?' · 비용 약 $'+r.cost:'')+(r.stop==='max_tokens'?' · 답변이 길어 끝이 잘렸을 수 있습니다':''));load()}
        catch(x){setSave(x.message,true);b.disabled=false;b.textContent='결과 불러오기'}}));
      const fl=el('span','',j.files.length+'개 · '+(j.pages||'?')+'쪽');fl.title=j.files.join('\n');
      return {rec:j,cells:[[new Date(j.at).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}),j.by],[fl,j.model==='claude-opus-5-5'?'Opus 5.5':'Sonnet 5.5'],[dTag(st[j.status]||j.status,j.status==='ended'?'ok':j.status==='failed'||j.status==='empty'?'warn':'chk'),j.err||''],[j.cost!=null?'$'+j.cost:'예상 최대 $'+j.est],[act]]}})))}
  load();
}

/* ---------- 관리자: 접속 기록 ---------- */
/* T001-U03: 열쇠 관리 ↔ 접속 기록은 같은 d_keys 를 쓴다. 관리자 화면 안에서 두 탭을 오갈 때만 (1분 안) 받은 것을 쓴다 (같은 메뉴 다시 누름은 새로 받음, T001-V1R2-03).
   T001-V1-03: 관리자 화면에 다른 화면에서 새로 들어오면 (showAdmin) 항상 새로 받고, 열쇠 저장·교체는 성공·실패 모두 버린다 */
/* T001-V1R3-02: 받는 중인 d_keys 는 DS.keysP 에 두고 탭 전환 때 함께 쓴다. 캐시를 비우는 곳에서 DS.keysP 도 버리면, 늦게 온 옛 응답은 캐시를 채우지 않는다 (캐시는 dKeysGet 만 채운다. dKeysPage 는 다시 쓰지 않는다, T001-V1R4-01). 실패하면 지워서 다음에 다시 받는다 */
function dKeysGet(){if(DS.keys&&Date.now()-(DS.keysAt||0)<60000)return Promise.resolve(DS.keys);
  if(DS.keysP)return DS.keysP;   // T001-V1R3-02
  const p=api('d_keys').then(K=>{if(DS.keysP===p){DS.keys=K;DS.keysAt=Date.now();DS.keysP=null}return K},
    e=>{if(DS.keysP===p)DS.keysP=null;throw e});   // T001-V1R3-02
  DS.keysP=p;return p}
async function dAccessPage(box){
  const wrap=el('div');wrap.textContent='불러오는 중';box.append(wrap);
  let K;try{K=await dKeysGet()}catch(e){wrap.textContent=e.message;return}
  wrap.innerHTML='';const today=K.today||dToday(),dd=(a,b)=>Math.round((new Date(a)-new Date(b))/864e5);
  const ks=K.keys.slice().sort((a,b)=>(b.last||'')<(a.last||'')?-1:(b.last||'')>(a.last||'')?1:0);
  const ext=k=>D_ROLES_EX.indexOf(k.role)>=0;
  const state=k=>k.status==='중지'?['중지','warn']:k.expiry&&k.expiry<today?['만료','warn']:k.expiry&&dd(k.expiry,today)<=30?['만료 '+dd(k.expiry,today)+'일 전','chk']:!k.last?['접속 없음','chk']:['사용 중','ok'];
  const n30=ks.filter(k=>k.last&&dd(today,k.last.slice(0,10))<=30).length,soon=ks.filter(k=>k.status!=='중지'&&k.expiry&&k.expiry>=today&&dd(k.expiry,today)<=30).length,
    never=ks.filter(k=>!k.last&&k.status!=='중지').length,dead=ks.filter(k=>k.status==='중지'||k.expiry&&k.expiry<today).length;
  const kp=el('div','dkpis');[['열쇠',ks.length],['30일 안 접속',n30],['만료 30일 이내',soon],['한 번도 안 씀',never],['중지·만료',dead]].forEach(([l,v])=>{const c=el('div','kpi');c.append(el('b','',String(v)),el('span','',l));kp.append(c)});
  wrap.append(kp,el('div','note','최근 접속은 한 시간에 한 번만 기록됩니다. 외부 열쇠가 만료 임박이면 열쇠 관리에서 연장하고, 쓰지 않는 열쇠는 중지하세요.'));
  wrap.append(dTable(['이름','역할 · 소속','현장','최근 접속','만료일','상태'],ks.map(k=>{const st=state(k);
    return {rec:k,cells:[[k.name,k.key.slice(0,4)+'…'],[k.role,k.org||(ext(k)?'외부':'사내')],[k.sites==='*'||k.role==='관리자'?'전체':k.sites||'-'],[k.last||'기록 없음',k.last?dd(today,k.last.slice(0,10))+'일 전':''],[k.expiry||'없음'],[dTag(st[0],st[1])]]}}),()=>showAdmin('keys')));
}
/* ---------- 관리자: AI 사용량 ---------- */
async function dAiUsagePage(box){
  const wrap=el('div');wrap.textContent='불러오는 중';box.append(wrap);
  let U;try{U=await api('d_ai_usage')}catch(e){wrap.textContent=e.message;return}
  wrap.innerHTML='';const m=x=>x.slice(0,4)+'.'+x.slice(4);
  const kp=el('div','dkpis');const pct=U.limit?Math.round(U.spent/U.limit*100):0;
  [['이번 달 사용','$'+U.spent],['월 한도','$'+U.limit],['사용률',pct+'%'],['누적 검토',U.log.length+'건'],['API 열쇠',U.ready?'등록됨':'없음']].forEach(([l,v])=>{const c=el('div','kpi');c.append(el('b','',v),el('span','',l));kp.append(c)});
  wrap.append(kp);
  const bar=el('div','dusebar');const f=el('i');f.style.width=Math.min(100,pct)+'%';if(pct>=80)f.className='hi';bar.append(f);wrap.append(bar,
    el('div','note','한도를 넘으면 새 신청이 막힙니다. 한도는 Apps Script 스크립트 속성 CLAUDE_MONTHLY_LIMIT_USD에서 바꿉니다. 비용은 배치 50% 할인이 반영된 추정치이며, 실제 청구는 Claude Console에서 확인합니다.'));
  const g=el('div','drv2');const L=el('div','drvcol'),R=el('div','drvcol');g.append(L,R);wrap.append(g);
  const sec=(t,c)=>{const b=el('section','dbox');b.append(el('h3','',t),c);return b};
  const mk=Object.keys(U.months).sort().reverse();
  L.append(sec('월별',mk.length?dTable(['월','비용'],mk.map(k=>({cells:[[m(k)],['$'+U.months[k]]]}))):el('div','note','기록 없음')));
  const bySite={};U.log.forEach(x=>{const o=bySite[x.site]=bySite[x.site]||{n:0,p:0,c:0};o.n++;o.p+=x.pages;o.c+=x.cost});
  const sk=Object.keys(bySite).sort((a,b)=>bySite[b].c-bySite[a].c);
  R.append(sec('현장별 (누적)',sk.length?dTable(['현장','검토','쪽수','비용'],sk.map(k=>({cells:[[k],[bySite[k].n+'건'],[bySite[k].p+'쪽'],['$'+Math.round(bySite[k].c*100)/100]]}))):el('div','note','기록 없음')));
  wrap.append(sec('검토 기록 (최근 100건)',U.log.length?dTable(['날짜','현장','요청자','모델','쪽수','토큰 (입력 / 출력)','비용'],U.log.slice(0,100).map(x=>({cells:[[x.at],[x.site],[x.by],[x.model.indexOf('opus')>=0?'Opus':'Sonnet'],[x.pages+'쪽'],[x.inTok.toLocaleString()+' / '+x.outTok.toLocaleString()],['$'+x.cost]]}))):el('div','note','아직 기록이 없습니다. 이번 배포 뒤 끝난 검토부터 기록됩니다.')));
  const pend=U.jobs.filter(j=>j.status!=='ended');
  if(pend.length)wrap.append(sec('진행 중·실패 작업',dTable(['보낸 시각','현장','요청자','상태','예상 최대'],pend.map(j=>({cells:[[String(j.at).replace('T',' ').slice(0,16)],[j.site],[j.by],[j.status,j.err],['$'+j.est]]})))));
}

/* ---------- 열쇠 관리 (관리자) ---------- */
const D_ROLES_IN=['관리자','설계파트','사내 담당','견적팀'],D_ROLES_EX=['외부 설계사','외부 협력사'];
const D_ROLE_HELP={'관리자':'모든 화면 편집, 열쇠 관리, 데이터 가져오기','설계파트':'설계도서 전체 등록·승인·종결·삭제. 프로젝트 관리는 고른 파트만 편집',
  '사내 담당':'설계도서 열람과 오류·의견 등록. 프로젝트 관리는 고른 파트만 편집','견적팀':'사내 담당과 같음 (적산 담당 표시용)',
  '외부 설계사':'고른 현장만: 도면 등록·파일 올리기, 제출도서, 의견 회신과 상태(설계사 확인·수정 예정·부분반영)','외부 협력사':'고른 현장만: 열람, 파일 받기, 의견 회신'};
async function dCopy(text,okMsg){try{await navigator.clipboard.writeText(text)}catch(e){const t=el('textarea');t.value=text;document.body.append(t);t.select();document.execCommand('copy');t.remove()}setSave(okMsg||'복사했습니다.')}
const dKeyState=(k,today)=>k.status==='중지'?'중지':k.expiry&&k.expiry<today?'만료':'사용';
const dKeyMsg=(k,url)=>'[DECV 설계도서] '+k.name+'님 접속 주소입니다.\n'+url+'\n\n이 주소가 곧 열쇠이니 다른 사람과 공유하지 마세요.'+(k.expiry?'\n사용 기간: '+k.expiry+'까지':'')+((k.sites&&k.sites!=='전체')?'\n볼 수 있는 현장: '+k.sites:'');
async function dKeysPage(box){
  const head=el('div','dbox dban');head.append(el('b','','열쇠 = 접속 주소입니다. 사람마다 하나씩 발급하고, 외부는 현장과 만료일을 꼭 정합니다.'),
    el('div','note','중지하거나 만료일이 지나면 바로 접속이 막힙니다. 주소가 새어 나갔으면 "열쇠 교체"로 새 주소를 만들면 이전 주소는 즉시 무효가 됩니다.'));box.append(head);
  const wrap=el('div');wrap.textContent='열쇠 목록을 불러오는 중';box.append(wrap);
  let K;try{K=await dKeysGet()}catch(e){wrap.textContent=e.message;return}   // T001-U03
  /* T001-V1R4-01: DS.keys 는 dKeysGet 이 지금 요청 성공 때만 채운다. 여기서 다시 쓰면 버린 요청의 늦은 옛 응답이 캐시를 덮는다 */
  wrap.innerHTML='';
  if(!K.boardUrl)wrap.append(el('div','why','화면 주소가 등록되지 않아 접속 주소를 만들 수 없습니다. 구글 시트 메뉴 "2. 화면 주소 등록"을 먼저 실행하세요.'));
  const fb=el('div','dfilter');const st=DS.kf||(DS.kf={q:'',f:'전체'});
  const q=el('input');q.type='search';q.placeholder='이름·소속·현장 검색';q.value=st.q;q.setAttribute('aria-label','열쇠 검색');
  const sel=el('select');sel.setAttribute('aria-label','열쇠 필터');['전체','외부','사내','사용','중지·만료'].forEach(v=>{const o=el('option');o.value=v;o.textContent=v;sel.append(o)});sel.value=st.f;
  fb.append(q,sel,el('span','grow'),dBtn('+ 사내 열쇠 발급','',()=>dKeyForm(null,false)),dBtn('+ 외부 열쇠 발급','primary',()=>dKeyForm(null,true)));wrap.append(fb);
  const tw=el('div');wrap.append(tw);
  const draw=()=>{tw.innerHTML='';const qq=st.q.trim().toLowerCase();
    const L=K.keys.filter(k=>{const ext=k.role.indexOf('외부')===0,ks=dKeyState(k,K.today);
      if(st.f==='외부'&&!ext||st.f==='사내'&&ext||st.f==='사용'&&ks!=='사용'||st.f==='중지·만료'&&ks==='사용')return false;
      return !qq||[k.name,k.org,k.sites,k.role,k.parts].join(' ').toLowerCase().includes(qq)})
      .sort((a,b)=>(a.role.indexOf('외부')===0)-(b.role.indexOf('외부')===0)||(a.name<b.name?-1:1));
    if(!L.length){tw.append(el('div','dbox note','조건에 맞는 열쇠가 없습니다.'));return}
    tw.append(dTable(['이름 / 소속','역할','도서 현장','편집 파트 (프로젝트 관리)','만료일','상태','최근 접속',''],L.map(k=>{const ks=dKeyState(k,K.today);
      const act=el('div','rowx');act.append(dBtn('주소 복사','icon',e=>{e.stopPropagation();dCopy(dKeyMsg(k,k.url),k.name+'님 안내 문구와 주소를 복사했습니다.')}));
      return {rec:k,cells:[[k.name+(k.me?' (나)':''),k.org||(k.role.indexOf('외부')===0?'외부':'사내')],[k.role],[k.sites||(k.role.indexOf('외부')===0?'지정 필요':'전체')],[k.role==='관리자'?'전체':k.parts||'-'],
        [k.expiry||'-'],[dTag(ks,ks==='사용'?'ok':'warn')],[k.last||'접속 기록 없음'],[act]]}}),k=>dKeyForm(k,k.role.indexOf('외부')===0)));
    tw.append(el('div','note dfoot','줄을 누르면 수정·중지·열쇠 교체를 할 수 있습니다. "주소 복사"는 상대에게 보낼 안내 문구까지 함께 복사합니다.'))};
  q.oninput=()=>{st.q=q.value;draw()};sel.onchange=()=>{st.f=sel.value;draw()};draw();
}
function dKeyForm(k,ext){
  if(dWinBusy())return;
  const gen=++D_WIN.gen;let renewing=false,f0='';
  const K=DS.keys,today=K.today,me=k&&k.me;
  /* T004: 공통 창 틀. [저장] · [발급] = 머리줄 저장 자리 (Ctrl+S · Ctrl+Enter), 주소 복사 · 열쇠 교체 = 본문 "주소 · 열쇠" 줄 */
  const ctl=uiWin({id:'dform',title:k?'열쇠 · '+k.name:(ext?'외부 열쇠 발급':'사내 열쇠 발급'),saveText:k?'저장':'발급',onSave:()=>save(),
    isDirty:()=>uiSnap(f)!==f0,lock:()=>renewing,onClose:dWinClosed});ctl._gen=gen;ctl._h.title='';
  const dlg=ctl.body,live=()=>ctl._gen===gen&&ctl.dlg.open;
  if(me)dlg.append(el('div','dbox note','지금 쓰고 있는 관리자 열쇠입니다. 역할·상태·만료일은 바꿀 수 없고, 이름 수정과 열쇠 교체만 됩니다.'));
  const f=el('div','dfm');const F={};
  const fld=(key,l,node,wide,help)=>{const w=el('label','dff'+(wide?' wide':''));w.append(el('span','dfl',l),node);if(help){const hh=el('small','note');hh.textContent=help;w.append(hh)}f.append(w);F[key]=node;return w};
  const nm=el('input');nm.value=k?k.name:'';fld('name','이름 <i>*</i>',nm);
  const og=el('input');og.value=k?k.org:'';og.placeholder=ext?'예: A건축':'예: CM팀';fld('org','소속',og);
  const rl=el('select');(ext?D_ROLES_EX:D_ROLES_IN).forEach(r=>{const o=el('option');o.value=o.textContent=r;rl.append(o)});rl.value=k?k.role:(ext?'외부 설계사':'사내 담당');rl.disabled=!!me;
  const rh=fld('role','역할 <i>*</i>',rl,false,D_ROLE_HELP[rl.value]);rl.onchange=()=>{rh.querySelector('small').textContent=D_ROLE_HELP[rl.value];pw.style.display=rl.value==='관리자'?'none':''};
  const ex=el('input');ex.type='date';ex.disabled=!!me;
  if(k)ex.value=k.expiry;else if(ext){const d=new Date(day(today)*864e5);d.setUTCMonth(d.getUTCMonth()+6);ex.value=d.toISOString().slice(0,10)}
  fld('expiry','만료일'+(ext?' <i>*</i>':''),ex,false,ext?'기본 6개월. 계약 기간에 맞추세요.':'비우면 기한 없음');
  // 현장
  const cur=new Set(String(k?k.sites:'').split(',').map(x=>x.trim()).filter(Boolean));
  const sb=el('div','dchk dsitechk');const sites=dSites();
  if(!ext){const l=el('label');const c=el('input');c.type='checkbox';c.value='전체';c.checked=!k||!cur.size||cur.has('전체');l.append(c,document.createTextNode(' 전체 현장'));sb.append(l);
    c.onchange=()=>sb.querySelectorAll('input:not([value="전체"])').forEach(x=>{x.disabled=c.checked})}
  sites.forEach(r=>{const l=el('label');const c=el('input');c.type='checkbox';c.value=r.id;c.checked=cur.has(r.id);l.append(c,document.createTextNode(' '+r.id+' · '+(r.data.name||'')));sb.append(l)});
  if(!ext&&(!k||!cur.size||cur.has('전체')))sb.querySelectorAll('input:not([value="전체"])').forEach(x=>{x.disabled=true});
  fld('sites','도서 현장'+(ext?' <i>*</i>':''),sb,true,ext?'이 사람이 볼 수 있는 현장만 고릅니다.':'설계도서 탭에서 볼 현장');
  // 프로젝트 관리 편집 파트 (사내)
  let pw=el('span');
  if(!ext){const pb=el('div','dchk');const curP=new Set(String(k?k.parts:'').split(',').map(x=>x.trim()).filter(Boolean));
    (typeof PARTDEF!=='undefined'?PARTDEF:[]).forEach(p=>{const l=el('label');const c=el('input');c.type='checkbox';c.value=p.name;c.checked=curP.has(p.name);l.append(c,document.createTextNode(' '+p.name));pb.append(l)});
    if(!pb.children.length)pb.append(el('small','note','등록된 파트가 없습니다.'));
    pw=fld('parts','편집 파트 (프로젝트 관리)',pb,true,'고른 파트의 업무만 고칠 수 있고, 나머지는 보기만 합니다.');if(rl.value==='관리자')pw.style.display='none'}
  const ss=el('select');['사용','중지'].forEach(v=>{const o=el('option');o.value=o.textContent=v;ss.append(o)});ss.value=k?k.status:'사용';ss.disabled=!!me;fld('status','상태',ss);
  dlg.append(f);f0=uiSnap(f);
  const out=el('div');
  const showUrl=(item,url,title)=>{out.innerHTML='';const b=el('div','dbox dkeyout');b.append(el('b','',esc(title)));const ta=el('textarea');ta.rows=5;ta.readOnly=true;ta.value=dKeyMsg(item,url);ta.setAttribute('aria-label','보낼 안내 문구');b.append(ta);
    b.append(dBtn('안내 문구 복사','primary',()=>dCopy(ta.value,'안내 문구와 주소를 복사했습니다. 메일이나 메신저로 보내세요.')));out.append(b)};
  if(k){const sec=el('section','dgrp');const hd=el('div','dgrph');const h=el('h3','');h.textContent='주소 · 열쇠';hd.append(h);sec.append(hd);
    const ar=el('div','dacts');ar.append(dBtn('주소 복사','',()=>dCopy(dKeyMsg(k,k.url),'주소를 복사했습니다.')));
    const kb=dBtn('열쇠 교체','danger',async()=>{if(kb.disabled||renewing)return;
      if(!await uiAsk(k.name+'님의 열쇠를 새로 만듭니다.\n지금 주소는 바로 막히고, 새 주소를 다시 보내야 합니다.'+(me?'\n\n지금 쓰고 있는 열쇠라 교체 후 새 주소로 다시 열립니다.':'')+'\n계속할까요?',{ok:'열쇠 교체',danger:true}))return;   // T004: confirm 대신 창
      if(!live()||renewing||ctl._saving)return;   // 답하는 동안 창이 닫혔거나 다른 일이 시작됐으면 하지 않는다
      kb.disabled=true;renewing=true;ctl.refresh();ctl.hideBand();
      try{const r=await api('d_key_renew',{row:k.row,key:k.key});DS.keysAt=0;DS.keysP=null;   // T001-U03 · T001-V1R3-02: 바뀐 열쇠는 다시 받는다
        if(r.me){renewing=false;if(r.url){await uiNote('새 주소로 다시 엽니다. 즐겨찾기를 이 주소로 바꾸세요.');location.href=r.url}else{await uiNote('새 열쇠: '+r.key+'\n화면 주소 뒤에 ?k='+r.key+' 를 붙여 다시 여세요.')}return}   // T004: alert 대신 창, 확인 뒤 주소 이동
        k.key=r.key;k.url=r.url;if(live())showUrl(k,r.url,'새 주소를 만들었습니다. 아래 문구를 '+k.name+'님께 보내세요.');setSave(k.name+'님 열쇠를 교체했습니다.');DS.formRender=true}
      catch(e){DS.keysAt=0;DS.keysP=null;if(live())ctl.showBand(e.message,'bad')}   // T001-V1-02 · T001-V1R3-02: 실패해도 다음에 열 때 서버에서 다시 받는다
      finally{renewing=false;kb.disabled=false;if(ctl._gen===gen)ctl.refresh()}});ar.append(kb);   // T002-V1D-04: 교체 요청 중에는 단추를 잠가 같은 요청을 두 번 보내지 않는다
    sec.append(ar,out);dlg.append(sec)}
  else dlg.append(out);
  async function save(){
    let sites=[...sb.querySelectorAll('input:checked')].map(x=>x.value);if(sites.indexOf('전체')>=0)sites=['전체'];
    const parts=F.parts?[...F.parts.querySelectorAll('input:checked')].map(x=>x.value).join(', '):'';
    const item={row:k?k.row:0,key:k?k.key:'',name:nm.value.trim(),org:og.value.trim(),role:rl.value,expiry:ex.value,status:ss.value,sites:sites,parts:parts};
    if(!item.name)return {ok:false,error:'이름을 입력하세요.',field:nm};
    if(ext&&!sites.length)return {ok:false,error:'볼 수 있는 현장을 하나 이상 고르세요.',field:sb.querySelector('input')};
    if(ext&&!item.expiry)return {ok:false,error:'만료일을 정하세요.',field:ex};
    try{const r=await api('d_key_save',{item:item});DS.keysAt=0;DS.keysP=null;const view=Object.assign({},item,{sites:sites.join(', ')});
      DS.formRender=true;
      if(r.created){if(live()){showUrl(view,r.url,'발급했습니다. 아래 문구를 '+item.name+'님께 보내세요.');ctl.setRo(true)}setSave(item.name+'님 열쇠를 발급했습니다.')}   // 발급 뒤 = 읽기 전용 (안내 문구만)
      else{setSave(item.name+'님 열쇠 정보를 저장했습니다.');if(live())ctl.close(true)}
      return true}
    catch(e){DS.keysAt=0;DS.keysP=null;throw e}   // T001-V1-02 · T001-V1R3-02
  }
}

/* ---------- 입력 양식 ---------- */
function dSpecRaw(kind){
  const opt=a=>a.map(v=>Array.isArray(v)?{v:v[0],l:v[1]}:{v:v,l:v});
  if(kind==='drawing')return [
    {k:'title',l:'도면 / 도서명',req:1,wide:1},{k:'discipline',l:'공종',opts:opt(D_DISC),req:1},{k:'stage',l:'설계단계',opts:opt(D_DRAW_STAGE),req:1},
    {k:'number',l:'도면번호',help:'종합도서는 목록·도면번호를 추후 별도 등록합니다.'},{k:'revision',l:'Revision',req:1,help:'확인되지 않으면 "미확인"으로 기록합니다.'},
    {k:'date',l:'도면 발행일 / 접수일',t:'date',req:1},{k:'dateNote',l:'날짜 구분',opts:opt(['도면 발행일','접수일 (발행일 미확인)']),req:1},{k:'tower',l:'동 / 구역'},{k:'floor',l:'층 / 층 범위'},
    {k:'file',l:'원본 파일',t:'file',wide:1,help:'파일당 2GB · 이미 드라이브에 있는 파일은 닫고 "드라이브에서 가져오기"가 훨씬 빠릅니다. 외부 링크만 등록해도 됩니다.'},
    {k:'sourceUrl',l:'원본 자료 링크 (NAS·드라이브 등)',t:'url',wide:1},{k:'notes',l:'도면목록 / 판독 한계 / 관리 메모',area:1,wide:1}];
  if(kind==='issue'||kind==='comment')return [
    {k:'title',l:'검토 제목',req:1,wide:1},{k:'priority',l:'중요도',opts:opt(Object.keys(D_PRI).map(x=>[x,D_PRI[x]])),req:1},{k:'certainty',l:'확인 상태',opts:opt(D_CERT),req:1},
    {k:'tower',l:'동 / 구역'},{k:'floor',l:'층'},{k:'grid',l:'Grid / 상세 위치',wide:1},{k:'archId',l:'건축도면 및 Revision',t:'drawA'},{k:'strId',l:'구조도면 및 Revision',t:'drawS'},
    {k:'archValue',l:'건축도면 내용 / 수치',area:1},{k:'strValue',l:'구조도면 내용 / 수치',area:1},{k:'commentKo',l:'DECV 검토의견 (한국어)',area:1,wide:1},{k:'commentEn',l:'DECV 검토의견 (English)',area:1,wide:1},{k:'reviewerNote',l:'담당자 의견 (AI 지적에 대한 판단 · 내부용)',area:1,wide:1},
    {k:'impact',l:'영향 범위 / 설계사 확인 요청',area:1,wide:1},{k:'response',l:'설계사 회신',area:1,wide:1},{k:'status',l:'조치 상태',opts:opt(D_ISSUE_ST),req:1},{k:'assignee',l:'담당자 / 회신기한'},
    {sec:'수정 반영 확인 · 종결 시 아래 항목 필수'},{k:'aiFollow',l:'AI 반영 확인 기록 (참고용 · 사람이 확인 후 종결)',area:1,wide:1},{k:'evidenceDrawing',l:'실제 확인한 수정도면',t:'drawing1'},{k:'verifiedRevision',l:'최종 확인 Revision'},
    {k:'evidence',l:'검증 근거 · 페이지·위치·비교 결과',area:1,wide:1},{k:'verifiedBy',l:'확인자'},{k:'verifiedDate',l:'확인일',t:'date'}];
  if(kind==='coverage')return [
    {k:'tower',l:'동 / 구역'},{k:'floor',l:'층',req:1},{k:'scope',l:'검토 범위',opts:opt(D_SCOPES),req:1},{k:'status',l:'검토 상태',opts:opt(['미검토','진행 중','검토 완료','자료 부족']),req:1},
    {k:'archId',l:'건축도면',t:'drawA'},{k:'strId',l:'구조도면',t:'drawS'},{k:'evidence',l:'검토 근거 / 결과 / 미검토·자료 부족 사유',area:1,wide:1},{k:'reviewer',l:'검토자'},{k:'reviewedDate',l:'검토일',t:'date'}];
  if(kind==='change')return [
    {k:'title',l:'변경 항목',req:1,wide:1},{k:'before',l:'이전 값 / 내용',area:1,req:1},{k:'after',l:'변경 값 / 내용',area:1,req:1},{k:'fromRevision',l:'이전 단계·Revision',req:1},{k:'toRevision',l:'변경 단계·Revision',req:1},
    {k:'tower',l:'동'},{k:'floor',l:'층 / Grid'},{k:'evidence',l:'근거 도면번호·페이지·위치',area:1,req:1,wide:1},{k:'impact',l:'영향 범위·연관 도면',area:1,wide:1}];
  if(kind==='overview')return [
    {k:'metric',l:'개요 항목명',req:1},{k:'value',l:'도면 확인 값',req:1},{k:'unit',l:'단위'},{k:'revision',l:'설계단계·Revision'},{k:'tower',l:'동 / 구역'},{k:'floor',l:'층 / 타입'},
    {k:'source',l:'근거 도면번호·페이지·위치',req:1,wide:1},{k:'notes',l:'확인 메모',area:1,wide:1}];
  if(kind==='project')return [
    {k:'name',l:'현장명',req:1},{k:'subtitle',l:'사업내용'},{k:'category',l:'현장 유형',opts:opt(['복합개발','공동주택','신도시','인프라','기타'])},{k:'location',l:'위치',wide:1},
    {k:'method',l:'사업방식'},{k:'client',l:'발주처'},{k:'scale',l:'사업규모',wide:1},{k:'units',l:'세대수'},{k:'area',l:'대지면적'},{k:'gfa',l:'연면적'},{k:'designer',l:'설계사'},{k:'period',l:'사업 일정'},
    {k:'focus',l:'관리 과제',wide:1},{sec:'현재 관리 기준'},{k:'baselineStage',l:'기준 설계단계',req:1},{k:'baselineDate',l:'기준일',t:'date'},{k:'baselineDrawing',l:'기준도서',t:'drawing1'},{k:'baselineNote',l:'기준 메모',wide:1,area:1},
    {k:'imageCaption',l:'이미지 설명',wide:1},{k:'source',l:'기본개요 출처',wide:1},{k:'notes',l:'메모',wide:1,area:1}];
  if(kind==='stage')return [
    {k:'stage',l:'단계',opts:opt(D_STAGE_LIST.map(z=>[z[0],z[1]+' · '+z[2]])),req:1,ro:1},{k:'scope',l:'대상 범위 / 공구'},
    {sec:'표 1 · 도면 출도'},{k:'issueState',l:'출도 상태',opts:opt(['미등록','완료','예정','미정']),req:1},{k:'issuedPeriod',l:'출도 완료 시점 (월)',t:'month'},{k:'issueTargetPeriod',l:'출도 목표 시점 (월)',t:'month'},{k:'issueSource',l:'출도 근거'},
    {sec:'표 2 · 최종 완료 / 승인'},{k:'finalTargetDate',l:'최종 목표일',t:'date'},{k:'finalCompletedDate',l:'최종 완료·승인일',t:'date'},{k:'completionType',l:'완료·승인 유형',opts:opt(['완료·승인 구분 필요','설계 완료','관청 승인'])},
    {k:'verification',l:'증빙 확인 상태',opts:opt(['증빙 미확인','도서 확인','승인서 확인']),req:1},{k:'approvalNumber',l:'승인번호'},{k:'finalSource',l:'완료·승인 자료 출처'},{k:'owner',l:'담당자'},{k:'revision',l:'관련 Revision'},
    {k:'drawingIds',l:'관련 도서 연결 · 복수 선택',t:'drawings',wide:1},{k:'evidence',l:'검증 근거',area:1,wide:1},{k:'checkedBy',l:'확인자'},{k:'checkedDate',l:'확인일',t:'date'},{k:'notes',l:'메모 · 일정 차이·대상 범위 확인',area:1,wide:1}];
  const isP=kind==='permit';
  const sp=[{k:'title',l:isP?'인허가·검사 항목':'제출·검토 도서명',req:1,wide:1}];
  if(isP)sp.push({k:'category',l:'분야',opts:opt(D_PERMIT_CAT),req:1});
  else sp.push({k:'stage',l:'설계단계',opts:opt(D_SUB_STAGE),req:1},{k:'discipline',l:'공종',opts:opt(D_SUB_DISC),req:1},{k:'revision',l:'Revision',req:1});
  sp.push({k:'status',l:'조치 상태',opts:opt(isP?D_PERMIT_ST:D_SUB_ST),req:1},{k:'targetPeriod',l:'목표 시점 (월 / 분기)',help:'YYYY-MM 또는 YYYY-Q1~Q4. 미확정이면 공란.',pat:'^\\d{4}-(0[1-9]|1[0-2]|Q[1-4])$'},
    {k:'targetDate',l:'정확한 목표일 (선택)',t:'date'},{k:'owner',l:'담당자'},isP?{k:'authority',l:'관할·승인기관'}:{k:'reviewer',l:'검토자'},{k:'submittedDate',l:'실제 접수일',t:'date'},
    isP?{k:'applicability',l:'적용 여부',opts:opt(['적용 여부 확인','적용','해당 없음'])}:{k:'transmittal',l:'제출문서 번호 (Transmittal)'},{k:'drawingIds',l:'관련 도서 연결 · 복수 선택',t:'drawings',wide:1});
  if(isP)sp.push({k:'predecessorId',l:'선행 인허가 항목',t:'permit'},{k:'replyDue',l:'보완 회신기한',t:'date'},{k:'preconditions',l:'선행조건 / 제출 필요자료',area:1,wide:1},{k:'supplement',l:'보완 요청사항 · 담당 조치',area:1,wide:1},{k:'response',l:'설계사·관청 회신',area:1,wide:1},
    {sec:'승인 확인 · 상태를 승인으로 처리할 때 필수'},{k:'approvedDate',l:'실제 승인일',t:'date'},{k:'approvalNumber',l:'승인번호'},{k:'approvalUrl',l:'승인서 / 허가문서 링크',t:'url',wide:1},{k:'approvalDrawing',l:'승인 도서 연결',t:'drawing1'},{k:'approvedRevision',l:'승인 Revision'},
    {k:'approvalEvidence',l:'승인 증빙 확인 내용',area:1,wide:1},{k:'conditions',l:'승인조건 / 후속조치',area:1,wide:1},{k:'applicabilityReason',l:'해당 없음의 판단 근거',area:1,wide:1});
  else sp.push({k:'permitId',l:'관련 인허가 항목',t:'permit',wide:1},{k:'scope',l:'검토 범위 / 보완내용',area:1,wide:1},{k:'transmittalUrl',l:'제출 공문 / 회신 링크',t:'url',wide:1},{k:'evidence',l:'검토 완료 근거',area:1,wide:1});
  sp.push({k:'checkedBy',l:'확인자'},{k:'checkedDate',l:'확인일',t:'date'},{k:'source',l:'자료 출처',wide:1},{k:'notes',l:'메모 · 확인 필요사항',area:1,wide:1});
  return sp;
}
/* T004: 칸 묶음 (구역). 칸 이름 · 순서 · 저장 값은 그대로, 화면에서 어느 구역에 둘지만 정한다. 여기 없는 칸 = '기본 정보'. {sec} 줄은 바로 뒤 칸의 구역 안 소제목 */
const D_GROUPS=['기본 정보','내용','처리 · 회신','근거 · 파일'];
const D_GMAP={
  issue:{'내용':'archValue strValue commentKo commentEn reviewerNote impact','처리 · 회신':'response status assignee aiFollow evidenceDrawing verifiedRevision evidence verifiedBy verifiedDate','근거 · 파일':'archId strId'},
  drawing:{'내용':'notes','근거 · 파일':'file sourceUrl'},
  coverage:{'처리 · 회신':'status reviewer reviewedDate','근거 · 파일':'archId strId evidence'},
  change:{'내용':'before after impact','근거 · 파일':'evidence'},
  overview:{'내용':'notes','근거 · 파일':'source'},
  project:{'내용':'focus notes','처리 · 회신':'baselineStage baselineDate baselineDrawing baselineNote','근거 · 파일':'imageCaption source'},
  stage:{'내용':'issueState issuedPeriod issueTargetPeriod issueSource finalTargetDate finalCompletedDate completionType verification approvalNumber finalSource','처리 · 회신':'checkedBy checkedDate notes','근거 · 파일':'drawingIds evidence'},
  permit:{'내용':'preconditions supplement notes','처리 · 회신':'response approvedDate approvalNumber approvalUrl approvalDrawing approvedRevision approvalEvidence conditions applicabilityReason','근거 · 파일':'drawingIds checkedBy checkedDate source'},
  submission:{'내용':'scope notes','처리 · 회신':'evidence checkedBy checkedDate','근거 · 파일':'drawingIds transmittalUrl source'}};
D_GMAP.comment=D_GMAP.issue;
function dSpec(kind){
  const sp=dSpecRaw(kind),m=D_GMAP[kind]||{},of={};
  Object.keys(m).forEach(g=>m[g].split(' ').forEach(k=>{of[k]=g}));
  sp.forEach(x=>{if(!x.sec)x.g=of[x.k]||D_GROUPS[0]});
  sp.forEach((x,i)=>{if(x.sec){const n=sp.slice(i+1).find(y=>!y.sec);x.g=n?n.g:D_GROUPS[0]}});
  return sp;
}
const D_KIND_NAME={project:'현장 개요',stage:'설계단계',permit:'인허가',submission:'제출도서',drawing:'도면',issue:'오류',comment:'검토의견',coverage:'검토단위',change:'변경 이력',overview:'설계개요'};
const dRecName=(kind,d)=>d.title||d.name||d.metric||(kind==='stage'?dStageName(d.stage):kind==='coverage'?[d.tower,d.floor,d.scope].filter(Boolean).join(' '):'');
/* T004: design.js 창 (dForm · 드라이브 가져오기 · 열쇠) 은 공통 창 틀 uiWin 의 같은 id 'dform' 을 쓴다.
   창을 열 때마다 gen 을 올려, 늦게 끝난 저장 · 동작은 자기 창 (gen 이 같고 열려 있음) 일 때만 닫는다 (inventory F02) */
const D_WIN={gen:0};
function dWin(){const d=$('dform');return d&&d._uiw||null}
function dWinBusy(){const c=dWin();if(c&&c.dlg.open&&(c._saving||c.locked())){setSave('저장 중인 창이 있습니다. 끝난 뒤 다시 여세요.',true);return true}return false}
function dWinRefresh(){const c=dWin();if(c&&c.dlg.open)c.refresh()}
function dWinClosed(){if(DS.formRender){DS.formRender=false;renderDesign()}}   // 드라이브 가져오기 · 열쇠 발급처럼 창 안에서 서버에 반영된 것은 닫을 때 목록을 다시 그림
/** 읽기 보기 값 글: 선택지는 표시 이름, 도면 id 는 도면 이름 · Revision. 빈 값 = null */
function dValText(sp,v){
  if(v==null||v===''||(Array.isArray(v)&&!v.length))return null;
  if(sp.opts){const o=sp.opts.find(o=>o.v===v);return o?o.l:String(v)}
  if(sp.t==='drawA'||sp.t==='drawS'||sp.t==='drawing1')return dDrawLabel(v)||v+' (확인 필요)';
  if(sp.t==='permit'){const r=dRec(v);return r?r.data.title||v:v+' (확인 필요)'}
  if(sp.t==='drawings')return [].concat(v).map(id=>{const r=dRec(id);return r?r.data.title+' · '+(r.data.discipline||'-')+' · '+(r.data.revision||'-'):id+' (확인 필요)'}).join('\n');
  if(typeof v==='object')return JSON.stringify(v);
  return String(v);
}
/** 읽기 모양 칸 하나: 이름표 (작게) 위, 값 (글) 아래. 긴 글은 창 폭 전체 */
function dReadField(sp,text){
  const long=sp.area||sp.wide||(text&&(text.length>60||text.indexOf('\n')>=0));
  const w=el('div','drf'+(long?' wide':'')+(text==null?' dempty':''));w.dataset.k=sp.k;
  const l=el('div','drl');l.textContent=sp.l;const v=el('div','drv'+(sp.area?' area':''));
  if(text==null)v.textContent='-';
  else if(sp.t==='url'&&/^https?:\/\//i.test(text)){const a=el('a');a.href=text;a.target='_blank';a.rel='noopener';a.textContent=text;v.append(a)}
  else v.textContent=text;
  w.append(l,v);return w;
}
/** 내용만큼 늘어나는 입력칸 (최소 3줄, 안쪽 스크롤 없음, 창 본문이 스크롤) */
function dFit(ta){if(!ta.isConnected)return;const sc=ta.closest('.uiw-body'),top=sc?sc.scrollTop:0;
  ta.style.height='auto';ta.style.height=(ta.scrollHeight+ta.offsetHeight-ta.clientHeight)+'px';if(sc)sc.scrollTop=top}
function dForm(kind,rec,site,preset){
  if(dWinBusy())return;
  const gen=++D_WIN.gen;
  const can=dCan(kind,rec),P=dP(),data=Object.assign({},rec?rec.data:{},rec?{}:preset||{});
  if(!rec&&kind==='permit'){data.status='계획';data.applicability='적용 여부 확인';data.category=D_PERMIT_CAT[0];data.drawingIds=[]}
  if(!rec&&kind==='submission'){data.status='제출 예정';data.stage='TD';data.discipline='ARCH';data.drawingIds=[]}
  if(!rec&&(kind==='issue'||kind==='comment')){data.status=data.status||'미조치';data.priority=data.priority||'B';data.certainty=data.certainty||'설계사 확인 필요'}
  if(!rec&&kind==='coverage')data.status=data.status||'미검토';
  if(!rec&&kind==='drawing'){const pj=dRec(site);data.stage=data.stage||(pj&&D_DRAW_STAGE.indexOf(pj.data.baselineStage)>=0?pj.data.baselineStage:'TD');data.dateNote=data.dateNote||'도면 발행일'}
  const ro=kind==='drawing'&&!!rec;
  const spec=dSpec(kind).filter(sp=>sp.sec||!((sp.t==='file'&&ro)||(sp.k==='reviewerNote'&&P.external)));   // T002-B204: "내부용" 담당자 의견은 외부 사용자 창에 보이지 않게 (저장 때는 기존 값 그대로 보냄)
  const off=sp=>!can||(sp.ro&&!!rec)||dLocked(kind,rec,sp.k);
  const editable=!ro&&can&&spec.some(sp=>!sp.sec&&!off(sp));
  const title=(rec?'':'새 ')+D_KIND_NAME[kind]+(rec&&kind!=='project'?' · '+dRecName(kind,data):'');
  const stSp=spec.find(sp=>sp.k==='status'),stText=stSp?dValText(stSp,data.status):null;
  const status=[rec?rec.id:'',stText?(stSp.l+': '+stText):''].filter(Boolean).join(' · ');
  let mode=(!rec&&editable)?'edit':'read',inputs={},fileIn=null,attIn=null,base='',busy=0,upDone=null,ro2=null;
  const draws=dBy(site,'drawing'),permits=dBy(site,'permit').filter(r=>!rec||r.id!==rec.id);
  const snap=()=>JSON.stringify(Object.keys(inputs).filter(k=>inputs[k].edit).map(k=>inputs[k].raw()).concat(fileIn&&fileIn.files&&fileIn.files.length?[fileIn.files[0].name+':'+fileIn.files[0].size]:[]));
  const ctl=uiWin({id:'dform',title:title,status:status,ro:mode!=='edit',saveText:rec?'저장':'등록',onSave:editable?()=>save():null,
    isDirty:()=>mode==='edit'&&snap()!==base,roDirty:()=>!!(attIn&&attIn.isConnected&&attIn.files&&attIn.files.length),lock:()=>busy>0||!!DS.deleting,onClose:dWinClosed});
  ctl._gen=gen;
  const live=()=>ctl._gen===gen&&ctl.dlg.open;
  const run=async fn=>{busy++;ctl.refresh();try{return await fn()}finally{busy--;if(ctl._gen===gen)ctl.refresh()}};   // 창 안 서버 동작 중에는 닫기 잠금
  const bad=m=>{if(live())ctl.showBand(m,'bad')};
  const drawSel=(v,filt)=>{const se=el('select');const o=el('option');o.value='';o.textContent=draws.length?'선택 안 함':'등록된 도면 없음';se.append(o);
    draws.filter(r=>!filt||r.data.discipline===filt).forEach(r=>{const op=el('option');op.value=r.id;op.textContent=r.data.title+' · '+(r.data.revision||'-');se.append(op)});
    if(v&&!draws.some(r=>r.id===v)){const op=el('option');op.value=v;op.textContent=v+' (확인 필요)';se.append(op)}se.value=v||'';return se};
  /** 고치기 보기 칸 하나. 입력 요소는 고칠 수 없는 칸도 예전과 똑같이 만들어 (붙이지는 않음) 저장 값이 예전과 같게 한다 */
  function buildField(sp){
    const lock=off(sp),v=data[sp.k];let inp;
    if(sp.opts){let opts=sp.opts;
      if(sp.k==='status'&&(kind==='issue'||kind==='comment')&&P.role==='외부 설계사'&&rec)opts=opts.filter(o=>o.v===v||D_DESIGNER_ST.indexOf(o.v)>=0);
      inp=el('select');if(!sp.req){const o=el('option');o.value='';o.textContent='선택 안 함';inp.append(o)}
      opts.forEach(o=>{const op=el('option');op.value=o.v;op.textContent=o.l;inp.append(op)});
      if(v&&!opts.some(o=>o.v===v)){const op=el('option');op.value=v;op.textContent=v+' (기존 값)';inp.append(op)}inp.value=v||(sp.req?opts[0].v:'')}
    else if(sp.t==='permit'){inp=el('select');const o=el('option');o.value='';o.textContent='선택 안 함';inp.append(o);permits.forEach(r=>{const op=el('option');op.value=r.id;op.textContent=r.data.title;inp.append(op)});inp.value=v||''}
    else if(sp.t==='drawing1')inp=drawSel(v);
    else if(sp.t==='drawA')inp=drawSel(v,'ARCH');
    else if(sp.t==='drawS')inp=drawSel(v,'STR');
    else if(sp.t==='file'){inp=el('input');inp.type='file';inp.accept=D_EXT.map(x=>'.'+x).join(',');fileIn=inp}
    else if(sp.t==='drawings'){inp=el('div','dchk');const sel=new Set(v||[]);
      if(!draws.length)inp.append(el('small','note','먼저 "도면·기준본"에서 도면을 등록해야 연결할 수 있습니다.'));
      draws.forEach(r=>{const l=el('label');const c=el('input');c.type='checkbox';c.value=r.id;c.checked=sel.has(r.id);l.append(c,document.createTextNode(' '+r.data.title+' · '+(r.data.discipline||'-')+' · '+(r.data.revision||'-')));inp.append(l)});
      const g=()=>[...inp.querySelectorAll('input:checked')].map(c=>c.value);
      inputs[sp.k]={get:g,raw:g,edit:!lock,el:inp.querySelector('input')||inp}}
    else if(sp.area){inp=el('textarea');inp.rows=3;inp.value=v||''}
    else{inp=el('input');inp.type=sp.t||'text';inp.value=v||'';if(sp.pat)inp.pattern=sp.pat}
    if(sp.t!=='drawings'){inp.name=sp.k;if(sp.req)inp.required=true;
      if(sp.t!=='file')inputs[sp.k]={get:()=>inp.value.trim(),raw:()=>inp.value,req:sp.req&&!lock,l:sp.l,edit:!lock,el:inp}}
    if(lock)return dReadField(sp,dValText(sp,v));   // 못 고치는 칸 = 읽기 모양 글 (잠긴 입력칸 대신)
    const w=el('label','dff'+(sp.wide||sp.area||sp.t==='drawings'?' wide':''));w.dataset.k=sp.k;
    const lb=el('span','dfl');lb.textContent=sp.l;if(sp.req){const i=el('i');i.textContent=' *';lb.append(i)}w.append(lb,inp);
    if(sp.help){const h=el('small','note');h.textContent=sp.help;w.append(h)}
    if(sp.area){inp.classList.add('dgrow');inp.addEventListener('input',()=>dFit(inp))}
    return w;
  }
  /** 구역 하나: 제목 + 동작 줄 + 칸 (빈 칸은 접고 "빈 칸 n개 보기") */
  function group(name,items,acts){
    const sec=el('section','dgrp');sec.dataset.g=name;const hd=el('div','dgrph');const h=el('h3','');h.textContent=name;hd.append(h);sec.append(hd);
    if(acts&&acts.length){const ar=el('div','dacts');acts.forEach(a=>ar.append(a));sec.append(ar)}
    const grid=el('div',mode==='edit'?'dfm2':'drd');let cur=null,n=0;
    items.forEach(it=>{if(it.sec){cur=el('div','dfsec');cur.textContent=it.sec;cur._f=[];grid.append(cur);return}
      grid.append(it.node);if(cur)cur._f.push(it.node);if(it.node.classList.contains('dempty'))n++});
    [...grid.querySelectorAll('.dfsec')].forEach(s=>{if(s._f.length&&s._f.every(x=>x.classList.contains('dempty')))s.classList.add('dempty')});
    if(n){const b=dBtn('빈 칸 '+n+'개 보기','dempty-btn',()=>{const on=sec.classList.toggle('showempty');b.textContent=on?'빈 칸 접기':'빈 칸 '+n+'개 보기';b.setAttribute('aria-expanded',String(on))});
      b.setAttribute('aria-expanded','false');hd.append(el('span','grow'),b)}
    if(items.some(it=>!it.sec))sec.append(grid);
    return sec;
  }
  function draw(){
    const B=ctl.body;B.replaceChildren();inputs={};fileIn=null;ctl.hideBand();
    const wrap=el('div','dfw '+(mode==='edit'?'dfedit':'dfread'));B.append(wrap);
    if(rec&&rec.created){const s=el('div','note dstamp');s.textContent='등록 '+dTime(rec.created)+(rec.data.createdBy?' · '+rec.data.createdBy:'')+(rec.updated&&rec.updated!==rec.created?' / 최종 수정 '+dTime(rec.updated)+(rec.data.updatedBy?' · '+rec.data.updatedBy:''):'');wrap.append(s)}
    if(ro)wrap.append(el('div','dbox note','등록된 도면은 덮어쓰지 않습니다. 내용이 바뀌면 "새 Revision 등록"으로 별도 등록합니다.'));
    else if(!can)wrap.append(el('div','dbox note','보기 전용입니다.'));
    else if(rec&&(kind==='issue'||kind==='comment')&&P.external)wrap.append(el('div','dbox note','설계사 회신'+(P.role==='외부 설계사'?'과 조치 상태':'')+'만 작성할 수 있습니다.'));
    if(kind==='stage'&&dStageDiff(data))wrap.append(el('div','why','출도 목표('+esc(dPeriodLabel(data.issueTargetPeriod))+')와 최종 목표('+esc(data.finalTargetDate)+')가 다릅니다. 두 값의 의미와 대상 Revision·공구를 확인하고, 어느 한 값을 임의로 최종값으로 채택하지 않습니다.'));
    // 칸 (dSpec 순서대로 만들어 저장 값 · 필수 검사 순서가 예전과 같게)
    const items=spec.map(sp=>sp.sec?{sec:sp.sec,g:sp.g}:{g:sp.g,node:mode==='edit'?buildField(sp):dReadField(sp,dValText(sp,data[sp.k]))});
    const acts=ro?recActs():{};
    D_GROUPS.forEach(g=>{const its=items.filter(x=>x.g===g),a=acts[g]||[];
      if(!its.some(x=>!x.sec)&&!a.length)return;wrap.append(group(g,its,a))});
    if(acts.files)wrap.querySelector('.dgrp[data-g="근거 · 파일"]').append(acts.files);
    if(rec){const hs=el('section','dgrp dgrp-hist');hs.dataset.g='이력';const hd=el('div','dgrph');const h=el('h3','');h.textContent='이력';hd.append(h);hs.append(hd);
      const ar=el('div','dacts');const hist=el('div','dhist');
      ar.append(dBtn('변경 이력 불러오기','',async ev=>{const b=ev.currentTarget;if(b.disabled)return;b.disabled=true;   // T001-U05: 받는 동안 잠가 두 번 요청하지 않는다
        hist.textContent='이력을 불러오는 중';try{const r=await api('d_history',{project:site,record:rec.id});dHist(hist,r.events)}catch(e){hist.textContent=e.message}finally{b.disabled=false}}));
      if(dStaff()&&kind!=='project')ar.append(dBtn('삭제','danger',()=>dDeleteMany([rec.id],()=>{if(live())ctl.close(true);renderDesign()})));
      hs.append(ar,hist);wrap.append(hs)}
    const eb=mode==='read'&&editable?dBtn('고치기','',()=>{mode='edit';draw();const f=Object.keys(inputs).map(k=>inputs[k]).find(x=>x.edit&&x.el&&x.el.isConnected);if(f&&f.el.focus)f.el.focus()}):null;
    ctl.setTitle(title);ctl._h.title=title;ctl.setStatus(status);ctl.setExtra([eb]);ctl.setRo(mode!=='edit');
    if(mode==='edit'){wrap.querySelectorAll('textarea.dgrow').forEach(dFit);base=snap();
      if(ro2)ro2.disconnect();let lw=0;ro2=new ResizeObserver(()=>{const w=wrap.clientWidth;if(w===lw)return;lw=w;wrap.querySelectorAll('textarea.dgrow').forEach(dFit)});ro2.observe(wrap)}   // 폭이 바뀌면 (넓게 · 화면 크기) 높이 다시
  }
  /** 등록된 도면: 기록 동작 (예전 아래 줄 단추) 을 구역 안 동작 줄로. 권한 조건 그대로 */
  function recActs(){
    const A={'기본 정보':[],'근거 · 파일':[]},F=A['근거 · 파일'];
    if(dHasFile(rec)&&!P.external&&!dIsBundle(rec))F.push(dBtn('드라이브에서 보기','',()=>window.open(dDriveView(rec),'_blank','noopener'),'CM팀 드라이브 폴더 접근 권한이 있는 구글 계정에서 열립니다'));
    if(dHasFile(rec)||rec.data.sourceUrl){F.push(dBtn(dViewable(rec)||!dHasFile(rec)?'원본 열기':'원본 내려받기','',()=>dOpen(rec).catch(e=>bad(e.message))));
      if(dHasFile(rec)&&dViewable(rec))F.push(dBtn('내려받기','',()=>dOpen(rec,true).catch(e=>bad(e.message))))}
    const pj=dRec(site);
    if(dStaff()&&pj&&pj.data.baselineDrawing!==rec.id)A['기본 정보'].push(dBtn('기준본으로 지정','',async ev=>{const b=ev.currentTarget;if(b.disabled)return;b.disabled=true;ctl.hideBand();   // T001-U05
      await run(async()=>{try{const nd=Object.assign({},pj.data,{baselineDrawing:rec.id,baselineStage:rec.data.stage,baselineDate:rec.data.date});const r=await api('d_save',{record:{id:site,project:site,kind:'project',data:nd}});
        DS.recs[DS.recs.indexOf(pj)]=r.record;if(live())ctl.close(true);setSave('"'+rec.data.title+'"을(를) 기준본으로 지정했습니다.');renderDesign()}catch(e){bad(e.message);b.disabled=false}})}));
    if(dCan('drawing'))A['기본 정보'].push(dBtn('새 Revision 등록','',()=>{const d=rec.data;dForm('drawing',null,site,{title:d.title,discipline:d.discipline,stage:d.stage,number:d.number,tower:d.tower,floor:d.floor})}));
    if(dStaff()&&!dHasFile(rec)&&!dIsBundle(rec)){const fin=el('input');fin.type='file';fin.accept=D_EXT.map(x=>'.'+x).join(',');fin.setAttribute('aria-label','연결할 원본 파일');attIn=fin;   // T004 fix1 (V1R1-11): 파일을 골라 두고 닫으면 띠로 묻는다 (읽기 전용 창이라 [계속 고치기] [버리고 닫기])
      const go=dBtn('원본 파일 연결','primary',async()=>{const file=fin.files&&fin.files[0];if(!file){bad('연결할 파일을 고르세요.');fin.focus();return}
        go.disabled=true;ctl.hideBand();
        await run(async()=>{try{const up=await dUpload(site,file,p=>{if(live())ctl.setStatus('올리는 중 '+Math.round(p*100)+'%')});
          const nd=Object.assign({},rec.data,{fileKey:up.fileKey,fileName:up.fileName,size:up.size,fileType:up.fileType});
          const r=await api('d_save',{record:{id:rec.id,project:site,kind:'drawing',data:nd}});DS.recs[DS.recs.findIndex(x=>x.id===rec.id)]=r.record;
          if(live())ctl.close(true);setSave('"'+rec.data.title+'"에 원본 파일을 연결했습니다.');renderDesign()}
        catch(e){if(live())ctl.setStatus(status);bad(e.message);go.disabled=false}})});
      const box2=el('div','rowx dattach');box2.append(fin,go);F.push(box2)}
    // 파일 정보 · 묶음 파일 목록 (근거 · 파일 구역 끝)
    if(dIsBundle(rec)){const fi=el('div','dbox');const files=rec.data.files;
      const hd=el('div','dsec');hd.append(el('b','',esc('도서 묶음 · 파일 '+files.length+'개 · '+dSize(files.reduce((a,f)=>a+(f.size||0),0)))),el('span','grow'));
      if(rec.data.folderId&&!P.external){const a=el('a','','드라이브 폴더 열기');a.href='https://drive.google.com/drive/folders/'+rec.data.folderId;a.target='_blank';a.rel='noopener';hd.append(a)}
      fi.append(hd);const q=el('input');q.type='search';q.placeholder='파일 이름 검색';q.setAttribute('aria-label','묶음 안 파일 검색');q.className='dbq';fi.append(q);
      const wrap=el('div','dtwrap dimplist');fi.append(wrap);const pick=new Set();const say=t=>{if(live())ctl.setStatus(t)};
      const bar=el('div','rowx');const getSel=dBtn('선택 받기','',async()=>{const list=[...pick];for(let k=0;k<list.length;k++){say((k+1)+' / '+list.length+' 받는 중');try{await dOpen(dFileRec(rec,list[k]),true)}catch(e){say(status);bad(e.message);return}}say('받기를 마쳤습니다.')});getSel.disabled=true;
      bar.append(getSel,el('small','note','PDF·이미지는 "열기"로 바로 보고, 여러 파일은 골라서 차례로 받습니다.'));fi.append(bar);
      const drawF=()=>{wrap.innerHTML='';const t=el('table','dt');const th=el('tr');['','파일','크기',''].forEach(x=>th.append(el('th','',x)));const thd=el('thead');thd.append(th);t.append(thd);const tb=el('tbody');
        const qq=q.value.trim().toLowerCase();
        files.forEach((f,i)=>{if(qq&&!(f.name+' '+(f.path||'')).toLowerCase().includes(qq))return;const tr=el('tr');const c=el('input');c.type='checkbox';c.checked=pick.has(i);c.setAttribute('aria-label',f.name);c.onchange=()=>{c.checked?pick.add(i):pick.delete(i);getSel.disabled=!pick.size;getSel.textContent=pick.size?'선택 받기 ('+pick.size+')':'선택 받기'};
          const td0=el('td');td0.append(c);const td1=el('td');td1.append(el('div','',esc(f.name)));if(f.path)td1.append(el('small','',esc(f.path)));
          const td3=el('td');const fr=dFileRec(rec,i);
          if(dViewable(fr))td3.append(dBtn('열기','icon',()=>dOpen(fr).catch(e=>bad(e.message)),f.size>D_VIEW_MAX?'큰 파일이라 시간이 걸립니다':''));
          td3.append(dBtn('받기','icon',()=>dOpen(fr,true).catch(e=>bad(e.message))));
          if(!P.external)td3.append(dBtn('드라이브','icon',()=>window.open('https://drive.google.com/file/d/'+f.id+'/view','_blank','noopener')));
          tr.append(td0,td1,el('td','',esc(dSize(f.size))),td3);tb.append(tr)});
        t.append(tb);wrap.append(t)};
      q.oninput=drawF;drawF();A.files=fi}
    else{const fi=el('div','dbox');fi.append(el('b','','원본 파일'),el('div','',dHasFile(rec)?esc((rec.data.fileName||'')+' · '+dSize(rec.data.size)):dLegacy(rec)?'이전 앱의 원본 파일이 아직 이관되지 않았습니다.':rec.data.sourceUrl?'외부 원본 링크':'연결된 파일이 없습니다.'));
      if(rec.data.legacyFileKey)fi.append(el('small','note','이전 파일키: '+esc(rec.data.legacyFileKey)));A.files=fi}
    return A;
  }
  /** 저장: 머리줄 [저장] · Ctrl+S · Ctrl+Enter (공통 틀). 실패 = {ok:false, error, field} 로 띠 + 그 칸 */
  async function save(){
    if(mode!=='edit')return false;
    const nd=Object.assign({},data);Object.keys(inputs).forEach(k=>{nd[k]=inputs[k].get()});
    if(kind==='stage')nd.stage=data.stage||nd.stage;
    const miss=Object.keys(inputs).find(k=>inputs[k].req&&!nd[k]);if(miss)return {ok:false,error:inputs[miss].l+': 필수 항목을 입력해야 합니다.',field:inputs[miss].el};
    const file=fileIn&&fileIn.files&&fileIn.files[0];
    if(kind==='drawing'&&!file&&!nd.sourceUrl)return {ok:false,error:'원본 파일 또는 원본 자료 링크가 필요합니다.',field:fileIn||(inputs.sourceUrl&&inputs.sourceUrl.el)};
    if(kind==='drawing'&&nd.number&&dBy(site,'drawing').some(r=>r.data.number===nd.number&&r.data.revision===nd.revision&&r.data.discipline===nd.discipline&&r.data.stage===nd.stage))return {ok:false,error:'같은 도면번호·Revision·공종·단계가 이미 등록돼 있습니다.',field:inputs.number&&inputs.number.el};
    try{
      if(file){dCheckFile(file);
        const up=upDone&&upDone.f===file?upDone.up:await dUpload(site,file,(p,m)=>{if(live())ctl.setStatus('올리는 중 '+Math.round(p*100)+'%'+(m==='중계'?' (중계)':''))});upDone={f:file,up:up};
        Object.assign(nd,{fileKey:up.fileKey,fileName:up.fileName,size:up.size,fileType:up.fileType})}
      if(file&&live())ctl.setStatus('저장 중...');   // T009 (C-02): 파일 올리기가 끝나면 기록 저장을 기다리는 동안 "올리는 중 100%" 대신 "저장 중"
      const r=await api('d_save',{record:{id:rec?rec.id:(kind==='project'?site:''),project:site,kind:kind,data:nd}});
      const i=DS.recs.findIndex(x=>x.id===r.record.id);if(i>=0)DS.recs[i]=r.record;else DS.recs.push(r.record);
      if(live())ctl.close(true);   // 이 창이 아직 같은 창일 때만 닫는다 (F02)
      setSave(D_KIND_NAME[kind]+' "'+dRecName(kind,nd)+'"을(를) 저장했습니다.');renderDesign();return true}
    finally{if(live()&&ctl._st.textContent.indexOf('올리는 중')===0)ctl.setStatus('저장 중...')}
  }
  draw();
}
function dHist(box,ev){
  box.innerHTML='';if(!ev.length){box.textContent='이력이 없습니다.';return}
  box.append(el('h3','','변경 이력'));
  ev.slice(0,30).forEach(e=>{const r=el('div','dhrow');let ch='';
    try{const b=e.before?JSON.parse(e.before):{},a=JSON.parse(e.after);const ks=Object.keys(Object.assign({},b,a)).filter(k=>JSON.stringify(b[k])!==JSON.stringify(a[k]));ch=e.action==='수정'?ks.slice(0,6).join(', ')+(ks.length>6?' 외':''):''}catch(x){}
    r.append(el('b','',esc(e.action)),el('span','',esc(e.actor)),el('span','note',esc(String(e.at).replace('T',' ').slice(0,16))),el('small','note',esc(ch)));box.append(r)});
}

/* ---------- 탭 ---------- */
$('tabPM').onclick=()=>{if(EXTERNAL)return;if(view==='design')showHome()};
$('tabDS').onclick=()=>{if(view!=='design'||D_ADMIN[DS.page])showDesign()};   // T001-U13: 관리자 화면에서도 설계도서 탭이 동작
