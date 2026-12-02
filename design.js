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
const dStaff=()=>['관리자','설계파트'].indexOf(dP().role)>=0;
function dCan(kind){if(dStaff())return true;return (kind==='submission'||kind==='drawing')&&dP().role==='외부 설계사'}
const dBy=(site,kind)=>(DS.recs||[]).filter(r=>r.project===site&&r.kind===kind);
const dRec=id=>(DS.recs||[]).find(r=>r.id===id);
const dSites=()=>(DS.recs||[]).filter(r=>r.kind==='project').sort((a,b)=>(a.data.referenceOnly?1:0)-(b.data.referenceOnly?1:0)||(a.id<b.id?-1:1));
const dImg=src=>!src?'':String(src).replace(/^\//,'');
function dTag(text,cls){return el('span','dtag '+(cls||''),esc(text))}
function dStCls(s){return s==='승인'||s==='검토 완료'||s==='종결'?'ok':['보완 요청','재접수','재제출','재발'].indexOf(s)>=0?'warn':s==='확인 필요'?'chk':s==='해당 없음'?'na':''}
function dBtn(text,cls,fn,title){const b=el('button',cls||'',esc(text));b.type='button';if(title)b.title=title;b.onclick=fn;return b}
function dCsv(name,head,rows){
  const q=v=>{v=v==null?'':String(v);return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const txt='﻿'+[head].concat(rows).map(r=>r.map(q).join(',')).join('\r\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'text/csv;charset=utf-8'}));a.download=name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}

/* ---------- 불러오기와 전환 ---------- */
async function loadDesign(){
  DS.err='';$('design').innerHTML='<div class="dbox">설계도서를 불러오는 중</div>';
  try{const d=await api('d_data');DS.recs=d.records;DS.perm=d.perm}catch(e){DS.recs=null;DS.err=e.message}
}
async function showDesign(){
  view='design';document.body.classList.remove('home');document.body.classList.add('design');setTabs();
  if(!DS.recs)await loadDesign();renderDesign();
}
function dGo(page,site,sub){DS.page=page;if(site!==undefined)DS.site=site;if(sub)DS.sub=sub;renderDesign();$('design').scrollTop=0}

/* ---------- 바깥 틀 ---------- */
function renderDesign(){
  const box=$('design');box.innerHTML='';
  const P=dP();
  const nav=el('div','dnav');
  const t1=dBtn('현장 목록','',()=>dGo('list',null));t1.setAttribute('aria-pressed',String(DS.page==='list'));
  const t2=dBtn('단계 Tracker','',()=>dGo('track',null));t2.setAttribute('aria-pressed',String(DS.page==='track'));
  const tg=el('div','tabs dtabs');tg.append(t1,t2);
  if(DS.page==='site'&&DS.site){const s=dRec(DS.site);const t3=dBtn((s&&s.data.name)||DS.site,'',()=>{});t3.setAttribute('aria-pressed','true');tg.append(t3)}
  nav.append(tg,el('span','grow'),el('span','note',esc((P.name||'')+(P.org&&P.org!=='사내'?' ('+P.org+')':'')+' · '+(P.role||'')+' · 현장: '+((P.sites||[]).indexOf('*')>=0?'전체':(P.sites||[]).join(', ')||'배정 없음'))));
  nav.append(dBtn('새로 고침','',async()=>{await loadDesign();renderDesign()}));
  box.append(nav);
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
  [['overview','종합현황'],['permit','인허가 ('+x.pm.length+')'],['submission','제출도서 ('+x.sb.length+')']].forEach(([k,l])=>{const b=dBtn(l,'',()=>dGo('site',s.id,k));b.setAttribute('aria-pressed',String(DS.sub===k));tg.append(b)});
  tg.append(dBtn('인쇄','',()=>window.print(),'현장 종합현황 인쇄'));
  box.append(tg);
  if(DS.sub==='permit')return dLedger(box,s,'permit');
  if(DS.sub==='submission')return dLedger(box,s,'submission');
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
    ['도서 검토 대기',x.wait+'건','등록된 제출 관리 단위',''],['미해결 오류·의견',x.open+'건','수정도면 확인 후 종결',x.open?'warn':'']]));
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
  else sb.append(dTable(['제출·검토 도서','단계 / Revision','목표','상태'],x.sb.map(r=>{const p=r.data;return {rec:r,cells:[[p.title,p.discipline],[p.stage+' · '+(p.revision||'-')],[p.targetDate||dPeriodLabel(p.targetPeriod)],[dTag(p.status,dStCls(p.status)),dLate(p)?el('small','late','기한 경과'):'']]}}),r=>dForm('submission',r,s.id)));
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
  const tb=el('tbody');rows.forEach(r=>{const row=el('tr');if(onOpen){row.tabIndex=0;row.onclick=()=>onOpen(r.rec);row.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();onOpen(r.rec)}}}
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
          :[[el('small','mono',esc(r.id)),p.title,p.transmittal||'제출번호 미기재'],[p.stage+' · '+p.discipline+' · '+(p.revision||'-')],tgt,[p.submittedDate?'접수 '+p.submittedDate:'접수일 미입력',p.reviewer||''],[p.scope||'-'],stc]}}),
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

/* ---------- 입력 양식 ---------- */
function dSpec(kind){
  const opt=a=>a.map(v=>Array.isArray(v)?{v:v[0],l:v[1]}:{v:v,l:v});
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
const D_KIND_NAME={project:'현장 개요',stage:'설계단계',permit:'인허가',submission:'제출도서'};
function dForm(kind,rec,site){
  let dlg=$('dform');if(!dlg){dlg=el('dialog');dlg.id='dform';dlg.setAttribute('aria-labelledby','dform-t');document.body.append(dlg)}
  dlg.innerHTML='';const can=dCan(kind),data=Object.assign({},rec?rec.data:{});
  if(!rec&&kind==='permit'){data.status='계획';data.applicability='적용 여부 확인';data.category=D_PERMIT_CAT[0];data.drawingIds=[]}
  if(!rec&&kind==='submission'){data.status='제출 예정';data.stage='TD';data.discipline='ARCH';data.drawingIds=[]}
  const h=el('div','dsec');h.append(el('h2','',esc((rec?'':'새 ')+D_KIND_NAME[kind]+(rec&&kind!=='project'?' · '+(data.title||dStageName(data.stage)):''))));h.firstChild.id='dform-t';
  h.append(el('span','grow'));if(rec)h.append(el('span','mono note',esc(rec.id)));h.append(dBtn('닫기','icon',()=>dlg.close()));dlg.append(h);
  if(!can)dlg.append(el('div','dbox note','보기 전용입니다. 이 항목은 '+(kind==='submission'?'설계파트와 외부 설계사':'설계파트')+'만 수정할 수 있습니다.'));
  if(kind==='stage'&&dStageDiff(data))dlg.append(el('div','why','출도 목표('+dPeriodLabel(data.issueTargetPeriod)+')와 최종 목표('+data.finalTargetDate+')가 다릅니다. 두 값의 의미와 대상 Revision·공구를 확인하고, 어느 한 값을 임의로 최종값으로 채택하지 않습니다.'));
  const f=el('form','dfm');f.noValidate=true;const inputs={};
  const draws=dBy(site,'drawing'),permits=dBy(site,'permit').filter(r=>!rec||r.id!==rec.id);
  dSpec(kind).forEach(sp=>{
    if(sp.sec){f.append(el('div','dfsec',esc(sp.sec)));return}
    const w=el('label','dff'+(sp.wide?' wide':''));const lab=el('span','dfl',esc(sp.l)+(sp.req?' <i>*</i>':''));w.append(lab);
    let inp;const v=data[sp.k];
    if(sp.opts){inp=el('select');if(!sp.req){const o=el('option');o.value='';o.textContent='선택 안 함';inp.append(o)}
      sp.opts.forEach(o=>{const op=el('option');op.value=o.v;op.textContent=o.l;inp.append(op)});
      if(v&&!sp.opts.some(o=>o.v===v)){const op=el('option');op.value=v;op.textContent=v+' (기존 값)';inp.append(op)}inp.value=v||(sp.req?sp.opts[0].v:'')}
    else if(sp.t==='permit'){inp=el('select');const o=el('option');o.value='';o.textContent='선택 안 함';inp.append(o);permits.forEach(r=>{const op=el('option');op.value=r.id;op.textContent=r.data.title;inp.append(op)});inp.value=v||''}
    else if(sp.t==='drawing1'){inp=el('select');const o=el('option');o.value='';o.textContent=draws.length?'선택 안 함':'등록된 도면 없음';inp.append(o);draws.forEach(r=>{const op=el('option');op.value=r.id;op.textContent=r.data.title+' · '+r.data.revision;inp.append(op)});inp.value=v||''}
    else if(sp.t==='drawings'){inp=el('div','dchk');const sel=new Set(v||[]);
      if(!draws.length)inp.append(el('small','note','먼저 도면을 등록해야 연결할 수 있습니다 (3단계).'));
      draws.forEach(r=>{const l=el('label');const c=el('input');c.type='checkbox';c.value=r.id;c.checked=sel.has(r.id);c.disabled=!can;l.append(c,document.createTextNode(' '+r.data.title+' · '+r.data.discipline+' · '+r.data.revision));inp.append(l)});
      inputs[sp.k]={get:()=>[...inp.querySelectorAll('input:checked')].map(c=>c.value)};w.append(inp);f.append(w);return}
    else if(sp.area){inp=el('textarea');inp.rows=3;inp.value=v||''}
    else{inp=el('input');inp.type=sp.t||'text';inp.value=v||'';if(sp.pat)inp.pattern=sp.pat}
    inp.name=sp.k;inp.disabled=!can||(sp.ro&&!!rec);if(sp.req)inp.required=true;
    w.append(inp);if(sp.help)w.append(el('small','note',esc(sp.help)));
    inputs[sp.k]={get:()=>inp.value.trim()};f.append(w);
  });
  dlg.append(f);
  const err=el('div','why');err.setAttribute('role','alert');dlg.append(err);
  const foot=el('div','rowx');
  if(rec)foot.append(dBtn('변경 이력','',async()=>{err.textContent='';hist.textContent='이력을 불러오는 중';try{const r=await api('d_history',{project:site,record:rec.id});dHist(hist,r.events)}catch(e){hist.textContent=e.message}}));
  foot.append(el('span','grow'));
  if(can){const sv=dBtn(rec?'저장':'등록','primary',async()=>{
    err.textContent='';const nd=Object.assign({},data);Object.keys(inputs).forEach(k=>{nd[k]=inputs[k].get()});
    if(kind==='stage')nd.stage=data.stage||nd.stage;
    sv.disabled=true;sv.textContent='저장 중';
    try{const r=await api('d_save',{record:{id:rec?rec.id:(kind==='project'?site:''),project:site,kind:kind,data:nd}});
      const i=DS.recs.findIndex(x=>x.id===r.record.id);if(i>=0)DS.recs[i]=r.record;else DS.recs.push(r.record);
      dlg.close();setSave(D_KIND_NAME[kind]+' "'+(nd.title||nd.name||dStageName(nd.stage))+'"을(를) 저장했습니다.');renderDesign()}
    catch(e){err.textContent=e.message;sv.disabled=false;sv.textContent=rec?'저장':'등록'}});foot.append(sv)}
  dlg.append(foot);const hist=el('div','dhist');dlg.append(hist);
  if(!dlg.open)dlg.showModal();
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
$('tabDS').onclick=()=>{if(view!=='design')showDesign()};
