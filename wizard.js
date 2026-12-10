/* ===== AI 업무 마법사 =====
   목표 → 첫 제안은 절차서 틀(wf_seed)로 즉시 표시, 없으면 AI(wf_step) 제안 → 노드(+)로 다음 업무 이어 가기.
   여러 개를 고르면 가지가 갈라지고, 앞 업무가 여럿이면 합쳐진다. 마무리하면 일정표에 그룹으로 들어간다.
   index.html의 전역(T, ORDER, C, nextId, iso, day, PARTS, canPart, api, el, esc, changed …)을 쓴다. */
const WZ={nodes:[],seq:0,busy:false,advice:'',question:'',answer:'',cons:[],cost:0,calls:0,
  title:'',desc:'',req:'',titles:[],goal:'',start:'',part:'',owner:'',group:'',
  basis:[],fromSeed:false,busyKey:'',busySec:0,busyMode:'',busyAt:0,fail:null,runSeq:0,timings:[],timingOpen:false};
let WZ_ED=null;   // T004 fix1: 지금 카드 안 편집의 done (없으면 null)
let WZ_TIMER=null;
const WZ_W=210,WZ_GX=26,WZ_GY=70;
const wzIsAdmin=()=>typeof PERMS!=='undefined'&&!!PERMS&&!!PERMS.all;

function wzStopTimer(){if(WZ_TIMER){clearInterval(WZ_TIMER);WZ_TIMER=null}}
function wzStartTimer(){
  wzStopTimer();
  const d=$('wz');
  if(!WZ.busy||!d||!d.open)return;
  WZ.busySec=Math.max(0,Math.floor((Date.now()-(WZ.busyAt||Date.now()))/1000));
  d.querySelectorAll('.wzsec').forEach(n=>{n.textContent='분석 중 '+WZ.busySec+'초'});
  WZ_TIMER=setInterval(()=>{
    const dlg=$('wz');
    if(!WZ.busy||!dlg||!dlg.open){wzStopTimer();return}
    WZ.busySec=Math.max(0,Math.floor((Date.now()-(WZ.busyAt||Date.now()))/1000));
    dlg.querySelectorAll('.wzsec').forEach(n=>{n.textContent='분석 중 '+WZ.busySec+'초'});
  },1000);
}

function openWizard(){
  if(typeof EXTERNAL!=='undefined'&&EXTERNAL)return;
  /* T004 · T008: 공통 창 틀 (uiWin).
     T004 fix2 (V1R2-02) · fix3 (V1R3-02): 고친 것 = 처음 화면 입력 (연 때 값과 다름), 또는 만들어 둔 노드 (일정표에 아직 안 넣음). 있으면 Esc · ✕ · 창 밖 누름에 띠.
     띠는 2단추 : [저장하고 닫기] (= 일정표에 넣기) 는 두지 않는다 (닫기 길에서 일정표에 업무가 들어가면 놀라움이 큼).
     노드는 닫아도 새로 고침 전까지 남으므로 노드 화면의 띠는 그 사실을 알리고 [닫기] 로 (버리지 않음). 처음 화면 글은 닫으면 사라지므로 [버리고 닫기] */
  uiWin({id:'wz',title:'✦ AI 업무 마법사',cls:'uiw-wz',isDirty:wzDirty,noSaveClose:true,saveText:'일정표에 넣기',onSave:null,
    onClose:wzStopTimer,
    dirtyMsg:()=>WZ.nodes.length?'일정표에 아직 넣지 않았습니다. 만든 노드는 새로 고침 전까지 남습니다.':'적은 내용이 있습니다. 닫으면 지워집니다.',
    discardText:()=>WZ.nodes.length?'닫기':'버리고 닫기',
    status:'목표를 적고 시작하면, 노드의 + 로 다음 업무를 제안받아 고르면서 이어 갑니다'});
  wzRender();
}
/* T004 fix2 (V1R2-02): 마법사 고친 것 = 만든 노드, 또는 처음 화면 입력.
   T004 fix3 (V1R3-02): 처음 화면은 파트 · 시작일 · 담당 · 업무 설명 등 모든 입력을 그린 때 값 (기본값 포함, WZ_SNAP) 과 비교 */
let WZ_SNAP=null;
function wzDirty(){if(WZ.nodes.length)return true;const f=$('wz')&&$('wz').querySelector('.wzsetup');return !!(f&&WZ_SNAP!=null&&uiSnap(f)!==WZ_SNAP)}
function wzReset(){
  wzStopTimer();
  const nextSeq=(WZ.runSeq||0)+1;
  Object.assign(WZ,{nodes:[],seq:0,busy:false,advice:'',question:'',answer:'',cons:[],cost:0,calls:0,
    title:'',desc:'',req:'',titles:[],goal:'',start:'',part:'',owner:'',group:'',
    basis:[],fromSeed:false,busyKey:'',busySec:0,busyMode:'',busyAt:0,fail:null,runSeq:nextSeq,timings:[],timingOpen:false});
}
function wzNoteText(){
  const d=String(WZ.desc||'').trim(),q=String(WZ.req||'').trim();
  if(d&&q)return d+'\n[요구사항 · 제약] '+q;
  if(d)return d;
  if(q)return '[요구사항 · 제약] '+q;
  return '';
}
function wzCut(s,max){
  const t=String(s==null?'':s);
  if(t.length<=max)return t;
  const c=t.charCodeAt(max-1);
  return t.slice(0,c>=0xD800&&c<=0xDBFF?max-1:max);
}
function wzCleanTitles(arr){
  if(!Array.isArray(arr))return [];
  const out=[],seen=new Set();
  for(let i=0;i<arr.length&&out.length<3;i++){
    const x=arr[i];
    if(typeof x!=='string'&&(typeof x!=='number'||!Number.isFinite(x)))continue;
    const v=wzCut(String(x).replace(/\s+/g,' ').trim(),60).trim();
    if(!v||seen.has(v))continue;
    seen.add(v);out.push(v);
  }
  return out;
}
function wzRootTitle(){
  const t=String(WZ.title||'').trim()||String(WZ.group||'').trim();
  if(t)return t;
  if(WZ.busy)return '업무명 추천 중';
  return Array.isArray(WZ.titles)&&WZ.titles.length?'후보에서 고르세요':'새 업무';
}
function wzSyncRoot(){
  const rn=WZ.nodes.find(x=>x.key==='root');
  if(!rn)return;
  const rt=wzRootTitle();
  rn.title=rt;
  const dlg=$('wz');
  if(!dlg)return;
  const rb=dlg.querySelector('.wznode.root b');
  if(rb){rb.textContent=rt;rb.title=rt}
  const rc=dlg.querySelector('.wznode.root');
  if(rc)rc.title=[rt,String(rn.detail||'').trim()].filter(Boolean).join('\n');
}

function wzExtractBasis(o,basis){
  const why=String((o&&o.why)||'');
  const m=/\(근거:\s*/.exec(why);
  if(m){
    const start=m.index+m[0].length;
    let depth=1,end=-1;
    for(let i=start;i<why.length;i++){
      const ch=why[i];
      if(ch==='(')depth++;
      else if(ch===')'){depth--;if(depth===0){end=i;break}}
    }
    if(end<0)end=why.lastIndexOf(')');
    if(end>start){const hit=why.slice(start,end).trim();if(hit)return hit}
  }
  if(Array.isArray(basis)&&basis.length){
    const b=basis.find(x=>x&&x.used)||basis[0];
    if(b)return [b.code,b.name,b.pages].filter(Boolean).join(' ');
  }
  return '';
}
const wzSafeMs=v=>{if(v==null||v===''||typeof v==='boolean')return null;const n=Number(v);return Number.isFinite(n)?Math.round(n):null};

/* ---------- 그리기 ---------- */
function wzRender(){
  WZ_ED=null;   // T004 fix1: 다시 그리면 열려 있던 카드 편집은 없어짐
  const ctl=$('wz')&&$('wz')._uiw;if(!ctl)return;const dlg=ctl.body;dlg.innerHTML='';ctl.hideBand();   // T004 fix4 (V1R4-01): 화면이 바뀌면 옛 닫기 띠 (글 · 단추) 를 지움
  ctl._x.title='닫기 (만든 내용은 새로 고침 전까지 남습니다)';
  let r=null;if(WZ.nodes.length){r=el('button','','처음부터');r.type='button';r.onclick=()=>{uiAsk('지금까지 만든 노드를 모두 지울까요?',{ok:'모두 지우기',danger:true}).then(ok=>{if(ok){wzReset();wzRender()}})}}
  ctl.setExtra([r]);
  ctl.opt.onSave=WZ.nodes.length?wzHeadSave:null;ctl.refresh();   // T004 impl2: [일정표에 넣기] = 머리줄 저장 자리 (노드 화면에서만, Ctrl+S · Ctrl+Enter 도 같음)
  if(!WZ.nodes.length){wzStopTimer();return wzSetup(dlg)}
  const body=el('div','wzbody');const L=el('div','wzgraph'),R=el('div','wzside');body.append(L,R);dlg.append(body);
  if(WZ.busy)WZ.busySec=Math.max(0,Math.floor((Date.now()-(WZ.busyAt||Date.now()))/1000));
  wzGraph(L);wzSide(R);
  if(WZ.busy)wzStartTimer();else wzStopTimer();
}
function wzSetup(dlg){
  const f=el('div','wzsetup');
  const mk=(lab,node,wide,extra)=>{const l=el('label',wide?'wide':'');l.append(el('span','note',lab),node);if(extra)l.append(extra);f.append(l);return node};
  const ps=mk('파트',el('select'));PARTS.filter(canPart).forEach(p=>{const o=el('option');o.value=o.textContent=p;ps.append(o)});if(WZ.part)ps.value=WZ.part;
  const st=mk('시작일',el('input'));st.type='date';st.value=WZ.start||iso(C.next(TODAY));
  const ow=mk('담당',el('input'));ow.value=WZ.owner||PERMS.name||'';
  const tcnt=el('small','note wz-tcnt');
  const ti=mk('업무명 (짧게 · 20자 안내, 비워도 됨)',el('input','wz-title'),1,tcnt);
  ti.type='text';ti.maxLength=60;ti.value=WZ.title||'';
  ti.placeholder='예) K2CT1 변경계약 예산관리 (비우면 후보 3개를 제안합니다)';
  const updCnt=()=>{const n=ti.value.trim().length;
    tcnt.textContent=n===0?'0/20자 · 비우면 후보 3개를 제안합니다':n>20?n+'/20자 · 20자 안쪽이 보기 좋습니다':n+'/20자'};
  ti.oninput=updCnt;updCnt();
  const g=mk('업무 설명 (자연어로 편하게 적으세요)',el('textarea','wz-desc'),1);g.rows=4;g.value=WZ.desc||WZ.goal||'';
  g.placeholder='예) K2CT1 변경계약 예산관리. 발주처 설계변경분 반영해 변경실행예산 편성하고 발주처 승인까지. 인테리어 외주견적 포함.';
  const rq=mk('요구사항 · 제약 (선택 : 기한, 산출물, 관련 부서)',el('input','wz-req'),1);
  rq.type='text';rq.maxLength=1000;rq.value=WZ.req||'';
  rq.placeholder='예) 12월 말 발주처 보고, 외주견적서 포함, 도서관리 · 외주관리 협의';
  const go=el('button','primary','✦ 시작하기');go.type='button';
  const msg=el('div','why');msg.setAttribute('role','status');
  go.onclick=()=>{if(!ps.value){msg.textContent='편집할 수 있는 파트가 없습니다.';return}
    const tVal=ti.value.replace(/\s+/g,' ').trim(),dVal=g.value.trim(),rVal=rq.value.trim();
    if((tVal+dVal).length<5){msg.textContent='업무 설명을 조금 더 적어 주세요.';g.focus();return}
    if(isNaN(day(st.value))){msg.textContent='시작일을 고르세요.';st.focus();return}   // T002-B103
    Object.assign(WZ,{part:ps.value,start:st.value,owner:ow.value.trim(),title:tVal,desc:dVal,req:rVal,goal:tVal&&dVal?tVal+' : '+dVal:(dVal||tVal),group:tVal,titles:[],
      basis:[],fromSeed:false,fail:null,timings:[],timingOpen:false});
    WZ.nodes=[{key:'root',title:WZ.title||'업무명 정하는 중',detail:wzNoteText(),state:'root',after:[]}];wzRender();wzAsk('root')};
  const row=el('div','rowx');row.append(el('span','grow'),go);
  WZ_SNAP=uiSnap(f);   // T004 fix3 (V1R3-02): 그린 때 값 (기본값) = 안 고친 상태
  dlg.append(f,el('div','note','첫 제안은 절차서 틀로 바로 보여 드립니다. 맞는 틀이 없거나 이어서 제안받을 때 AI를 부릅니다 (약 10~30초, 약 2센트). 기존 일정표의 업무를 참고해 다른 파트와의 연결도 함께 제안합니다.'),msg,row);
  setTimeout(()=>g.focus(),50);
}
/* 노드 배치: 앞 업무 중 가장 깊은 것 + 1 층 (대기 빈 카드 3장 · 실패 카드 포함) */
function wzLayout(extra){
  const all=WZ.nodes.concat(extra||[]);
  const active=all.filter(n=>n.state!=='skip');
  const by={};active.forEach(n=>by[n.key]=n);const depth={};
  const dep=n=>{if(depth[n.key]!=null)return depth[n.key];depth[n.key]=0;const ps=(n.after||[]).map(k=>by[k]).filter(Boolean);
    depth[n.key]=n.key==='root'?0:(ps.length?Math.max(...ps.map(dep)):0)+1;return depth[n.key]};
  active.forEach(dep);
  const rows=[];active.forEach(n=>{(rows[depth[n.key]]=rows[depth[n.key]]||[]).push(n)});
  const maxN=Math.max(1,...rows.filter(Boolean).map(r=>r.length));const W=maxN*(WZ_W+WZ_GX);
  const pos={};let y=10;
  rows.forEach((r,ri)=>{if(!r)return;const off=(W-r.length*(WZ_W+WZ_GX))/2;let hMax=0;
    r.forEach((n,i)=>{
      let hh=n.state==='root'?64:n.state==='skel'?104:n.state==='fail'?120:n.state==='sugg'?104:96;
      const hasDet=!!String(n.detail||'').trim();
      if(n.state==='root'&&hasDet)hh+=34;
      if(n.state==='sugg'||n.state==='chosen'){
        if(hasDet)hh+=34;
        if(n.fromSeed)hh+=n.basisText?50:24;
        const ext=(n.after||[]).filter(k=>!by[k]&&T[k]);
        if(ext.length)hh+=18;
      }
      pos[n.key]={x:off+i*(WZ_W+WZ_GX)+WZ_GX/2,y:y,h:hh,row:ri};hMax=Math.max(hMax,hh)});
    y+=hMax+WZ_GY});
  return {pos:pos,rows:rows,all:all,W:W+20,H:y,by:by};
}
function wzGraph(box){
  const by0={};WZ.nodes.forEach(n=>{if(n.state!=='skip')by0[n.key]=n});
  const extra=[];
  if(WZ.busy){
    const pk=by0[WZ.busyKey]?WZ.busyKey:'root';
    for(let i=0;i<3;i++)extra.push({key:'__skel'+i,state:'skel',after:[pk],idx:i});
  }else if(WZ.fail&&(WZ.fail.key==='root'||by0[WZ.fail.key])){
    const pk=by0[WZ.fail.key]?WZ.fail.key:'root';
    extra.push({key:'__fail',state:'fail',after:[pk],msg:WZ.fail.msg});
  }
  const Lay=wzLayout(extra),wrap=el('div','wzcanvas');wrap.style.width=Lay.W+'px';wrap.style.height=Lay.H+'px';
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('width',Lay.W);svg.setAttribute('height',Lay.H);svg.classList.add('wzlines');
  wrap.append(svg);
  const cards={};
  Lay.all.forEach(n=>{const p=Lay.pos[n.key];if(!p)return;
    const c=n.state==='skel'?wzSkelCard(n):n.state==='fail'?wzFailCard(n):wzCard(n,Lay.by);
    c.style.left=p.x+'px';c.style.top=p.y+'px';c.style.width=WZ_W+'px';wrap.append(c);cards[n.key]=c});
  box.append(wrap);
  // 실제 카드 높이를 측정해 행 간 겹침을 0으로 보정하고 SVG 선을 정확한 위·아래 중앙에 연결
  let y=10;
  Lay.rows.forEach(r=>{if(!r)return;let hMax=0;
    r.forEach(n=>{const p=Lay.pos[n.key],c=cards[n.key];if(!p||!c)return;
      const ah=c.offsetHeight;if(ah>0)p.h=ah;p.y=y;c.style.top=y+'px';hMax=Math.max(hMax,p.h)});
    y+=hMax+WZ_GY});
  wrap.style.height=y+'px';svg.setAttribute('height',y);
  Lay.all.forEach(n=>{if(n.state==='skip'||!Lay.pos[n.key])return;(n.after||[]).forEach(k=>{const a=Lay.pos[k];if(!a)return;const b=Lay.pos[n.key];
    const x1=a.x+WZ_W/2,y1=a.y+a.h,x2=b.x+WZ_W/2,y2=b.y,my=(y1+y2)/2;
    const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d','M'+x1+' '+y1+' C'+x1+' '+my+','+x2+' '+my+','+x2+' '+(y2-4));
    p.setAttribute('class',n.state==='sugg'||n.state==='skel'||n.state==='fail'?'sugg':'');svg.append(p)})});
  if(WZ.busy){
    const b=el('div','wzbusy');b.setAttribute('role','status');
    b.append(document.createTextNode('✦ '),el('span','wzsec','분석 중 '+WZ.busySec+'초'));
    box.append(b);
  }
}
function wzSkelCard(n){
  const c=el('div','wznode wzskel');c.setAttribute('aria-hidden',n.idx===0?'false':'true');
  c.append(el('div','wzsk wzsk-t'),el('div','wzsk wzsk-m'),el('div','wzsk wzsk-b'));
  if(n.idx===0)c.append(el('small','wzsec','분석 중 '+WZ.busySec+'초'));
  return c;
}
function wzFailCard(n){
  const c=el('div','wznode wzfail');c.setAttribute('role','alert');
  c.append(el('b','','제안을 받지 못했습니다'),el('small','why',esc(n.msg||'요청이 실패했습니다.')));
  const r=el('div','wzact');
  const retry=el('button','primary','다시');retry.type='button';
  retry.onclick=()=>{if(WZ.fail)wzAsk(WZ.fail.key,WZ.fail.forceAi)};
  r.append(retry);c.append(r);
  return c;
}
function wzSkipNode(n){
  if(!n||n.state==='skip')return;
  const skipped=new Set([n.key]);
  n.state='skip';
  if(WZ.fail&&WZ.fail.key===n.key)WZ.fail=null;
  const by={};WZ.nodes.forEach(x=>{by[x.key]=x});
  let more=true;
  while(more){
    more=false;
    WZ.nodes.forEach(m=>{
      if(m.state!=='sugg')return;
      const aft=m.after||[];
      if(!aft.some(k=>skipped.has(k)))return;
      if(aft.some(k=>by[k]&&by[k].state!=='skip'))return;
      m.state='skip';
      skipped.add(m.key);
      if(WZ.fail&&WZ.fail.key===m.key)WZ.fail=null;
      more=true;
    });
  }
  const isSkip=k=>skipped.has(k)||(!!by[k]&&by[k].state==='skip');
  WZ.nodes.forEach(m=>{
    if(m.state==='skip'||!Array.isArray(m.after)||!m.after.length)return;
    if(m.after.some(isSkip))m.after=m.after.filter(k=>!isSkip(k));
  });
}
function wzCard(n,by){
  const c=el('div','wznode '+n.state+(n.fresh?' pop':''));n.fresh=false;
  const det=String(n.detail||'').trim();
  if(n.state==='root'){
    const rt=wzRootTitle();n.title=rt;
    const b=el('b','wztitle-1',esc(rt));b.title=rt;
    c.append(b);
    if(det){const ds=el('small','wzdesc',esc(det));ds.title=det;c.append(ds)}
    c.append(el('small','',esc(WZ.part+' · '+WZ.start)));
    c.title=[rt,det].filter(Boolean).join('\n');
    c.append(wzPlus(n));return c;
  }
  if(n.fromSeed)c.append(el('span','wzbadge','절차서 기준'));
  const top=el('div','wzt');if(n.milestone)top.append(el('span','wzms','◆'));
  const tb=el('b','wztitle-1',esc(n.title));tb.title=n.title;top.append(tb);c.append(top);
  if(det){const ds=el('small','wzdesc',esc(det));ds.title=det;c.append(ds)}
  const meta=[n.milestone?'핵심 일정':(n.days||1)+'일',n.group&&n.group!=='병행'?n.group:'',n.role||''].filter(Boolean).join(' · ');c.append(el('small','',esc(meta)));
  if(n.fromSeed&&n.basisText)c.append(el('small','wzbasis',esc('근거: '+n.basisText)));
  const ext=(n.after||[]).filter(k=>!by[k]&&T[k]);if(ext.length)c.append(el('small','wzext',esc('← '+ext.map(k=>k+' '+(T[k].name||'')).join(', '))));   // T002-B102
  const w=String(n.why||'').trim();c.title=[n.title,det,w&&w!==det?w:''].filter(Boolean).join('\n');
  if(n.state==='sugg'){
    const r=el('div','wzact');const pick=el('button','primary','고르기');pick.type='button';pick.onclick=()=>{n.state='chosen';n.fresh=true;wzRender()};
    const no=el('button','','빼기');no.type='button';no.onclick=()=>{wzSkipNode(n);wzRender()};r.append(pick,no);c.append(r);c.onclick=ev=>{if(ev.target===c){n.state='chosen';wzRender()}};
  }else{
    const r=el('div','wzact');
    const ed=el('button','icon','✎');ed.type='button';ed.title='이름 · 설명 · 기간 고치기';ed.setAttribute('aria-label',n.title+' 이름 · 설명 · 기간 고치기');ed.onclick=ev=>{ev.stopPropagation();wzEdit(n,c)};
    const rm=el('button','icon','✕');rm.type='button';rm.title='빼기';rm.onclick=()=>{wzSkipNode(n);wzRender()};
    r.append(ed,rm,el('span','grow'),wzPlus(n));c.append(r);
  }
  return c;
}
function wzPlus(n){const b=el('button','wzplus','+');b.type='button';b.title='이 업무 다음에 올 일 제안받기 · 직접 추가';b.setAttribute('aria-label',n.title+' 다음 업무');
  b.onclick=ev=>{ev.stopPropagation();wzPlusMenu(n,b)};return b}
function wzPlusMenu(n,anchor){
  document.querySelectorAll('.wzmenu').forEach(x=>x.remove());
  const m=el('div','wzmenu');
  const a=el('button','','✦ AI에게 다음 업무 제안받기');a.type='button';a.onclick=()=>{m.remove();wzAsk(n.key,true)};
  const box=el('div','wzmenu-add');
  const inp=el('input','wzmenu-title');inp.type='text';inp.maxLength=60;inp.placeholder='직접 추가: 업무 이름 (20자 안내)';inp.setAttribute('aria-label','직접 추가 업무 이름');
  const d=el('input');d.type='number';d.min='0';d.value='5';d.title='근무일 (0이면 핵심 일정)';d.setAttribute('aria-label','근무일 (0이면 핵심 일정)');d.style.flex='none';d.style.width='64px';
  const descInp=el('textarea','wzmenu-desc');descInp.rows=2;descInp.placeholder='설명 (선택: 무엇을 하는지)';descInp.setAttribute('aria-label','직접 추가 업무 설명');
  const add=el('button','','추가');add.type='button';add.onclick=()=>{if(!inp.value.trim()){inp.focus();return}
    const days=Math.max(0,Math.round(+d.value||0));
    WZ.nodes.push({key:'n'+(++WZ.seq),title:inp.value.trim(),detail:descInp.value.trim(),days:days,milestone:!days,after:n.key==='root'?[]:[n.key],link:'FS',state:'chosen',src:'user',fresh:true,rootChild:n.key==='root'});m.remove();wzRender()};
  const onEnter=ev=>{if(ev.key==='Enter'&&!ev.isComposing&&ev.keyCode!==229&&!(ev.ctrlKey||ev.metaKey)){ev.preventDefault();add.click()}};   // T002-B108: 한글 입력 중 Enter 는 무시
  inp.onkeydown=onEnter;d.onkeydown=onEnter;
  m.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&!ev.isComposing&&ev.keyCode!==229){ev.preventDefault();ev.stopPropagation();m.remove();if(anchor&&anchor.isConnected)anchor.focus()}});
  const row=el('div','rowx');row.append(inp,d);
  const arow=el('div','rowx');arow.append(el('span','grow'),add);
  box.append(row,descInp,arow);
  m.setAttribute('data-own-save','1');m.setAttribute('data-own-esc','1');m._ownSave=()=>{if(box.contains(document.activeElement))add.click()};   // T009 (C-17) · T011 R1: 메뉴 안 Esc/Ctrl+Enter 격리, 직접 추가 칸에서만 Ctrl+Enter = [추가]
  m.append(a,box);
  const card=anchor.closest('.wznode');
  card.append(m);
  const gr=card.closest('.wzgraph');
  if(gr){
    const grR=gr.getBoundingClientRect(),cR=card.getBoundingClientRect(),mR=m.getBoundingClientRect();
    const inL=grR.left+gr.clientLeft,inT=grR.top+gr.clientTop,inR=inL+gr.clientWidth,inB=inT+gr.clientHeight;
    if(mR.right>inR&&mR.width<=cR.right-inL){m.style.left='auto';m.style.right='0'}
    const mR2=m.getBoundingClientRect();
    if(mR2.bottom>inB&&mR2.height+6<=cR.top-inT){m.style.top='auto';m.style.bottom='100%';m.style.marginTop='0';m.style.marginBottom='6px'}
  }
  inp.focus();
  if(gr&&m.scrollIntoView)m.scrollIntoView({block:'nearest',inline:'nearest'});
  setTimeout(()=>document.addEventListener('click',function off(ev){if(!m.isConnected||!m.contains(ev.target)){if(m.isConnected)m.remove();document.removeEventListener('click',off)}}),0);
}
/* T004 (P01 · F13) · T011: 카드 안에서 이름 · 설명 · 근무일을 바로 고친다 (#wz .wznode.editing input 은 2개 유지). Enter = 저장 (설명 칸은 줄바꿈), Ctrl+Enter/S = 저장, Esc = 취소 (창 닫기로 새지 않음), 카드 밖 클릭 = 취소 */
function wzEdit(n,card){
  if(!card)return;document.querySelectorAll('.wzmenu').forEach(x=>x.remove());
  card.replaceChildren();card.classList.add('editing');card.setAttribute('data-own-esc','1');card.setAttribute('data-own-save','1');card.onclick=null;
  const nm=el('input');nm.type='text';nm.maxLength=60;nm.value=n.title;nm.setAttribute('aria-label','업무 이름');
  const descEl=el('textarea','wzed-desc');descEl.rows=2;descEl.value=String(n.detail||'');descEl.placeholder='설명 (선택)';descEl.setAttribute('aria-label','업무 설명');
  const dd=el('input');dd.type='number';dd.min='0';dd.value=n.milestone?0:n.days||1;dd.setAttribute('aria-label','근무일 (0이면 핵심 일정)');dd.title='근무일 (0이면 핵심 일정)';
  const drow=el('label','wzed-d');drow.append(dd,el('small','','근무일 (0 = 핵심 일정)'));
  const ok=el('button','primary','저장');ok.type='button';const no=el('button','','취소');no.type='button';
  let over=false;
  const out=ev=>{if(!card.isConnected){document.removeEventListener('pointerdown',out,true);return}
    if(ev.target&&ev.target.closest&&ev.target.closest('#wz .uiw-save'))return;   // T004 fix1 (V1R1-04): 머리줄 [일정표에 넣기] 는 편집을 먼저 반영 (wzHeadSave), 버리지 않음
    if(!card.contains(ev.target))done(false)};
  const done=save=>{if(over)return;over=true;if(WZ_ED===done)WZ_ED=null;document.removeEventListener('pointerdown',out,true);
    if(save){n.title=nm.value.trim()||n.title;n.detail=descEl.value.trim();n.days=Math.max(0,Math.round(+dd.value||0));n.milestone=!n.days}wzRender()};
  const key=ev=>{if(ev.isComposing||ev.keyCode===229)return;   // 한글 입력 중 Enter 는 무시 (T002-B108)
    if(ev.key==='Enter'&&!(ev.ctrlKey||ev.metaKey)){ev.preventDefault();ev.stopPropagation();done(true)}};
  card.addEventListener('keydown',ev=>{if(ev.isComposing||ev.keyCode===229)return;
    if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();done(false)}});
  WZ_ED=done;card._ownSave=()=>done(true);   // T004 fix1 (V1R1-03): 편집 중 Ctrl+Enter · Ctrl+S = 카드 저장 (index.html 창 단축키가 data-own-save 를 먼저 봄)
  nm.addEventListener('keydown',key);dd.addEventListener('keydown',key);
  ok.onclick=ev=>{ev.stopPropagation();done(true)};no.onclick=ev=>{ev.stopPropagation();done(false)};
  const r=el('div','wzact');r.append(ok,no);card.append(nm,descEl,drow,r);
  setTimeout(()=>{if(!over)document.addEventListener('pointerdown',out,true)},0);
  nm.focus();nm.select();
}
function wzTimingFill(det){
  if(!det)return;
  const list=WZ.timings||[];
  const fm=v=>{const n=wzSafeMs(v);return n!=null?n+'ms':'-'};
  const sumMs=list.reduce((a,x)=>a+(wzSafeMs(x.clientMs)||0),0);
  det.replaceChildren();
  det.append(el('summary','',esc(list.length?'걸린 시간 ('+list.length+'회 · 왕복 '+sumMs+'ms)':'걸린 시간')));
  if(!list.length){det.append(el('div','note','아직 호출 기록이 없습니다.'));return}
  const tw=el('div','dtwrap'),tb=el('table','dtimtab'),th=el('thead'),hr=el('tr');
  ['요청','대상','왕복','서버','그리기','결과','비용'].forEach((h,i)=>{const c=el('th',i>=2&&i<=4||i===6?'num':'',esc(h));hr.append(c)});
  th.append(hr);tb.append(th);const bd=el('tbody');
  list.forEach(x=>{
    const costN=Number.isFinite(Number(x.cost))?Number(x.cost):0;
    const tr=el('tr');
    tr.append(
      el('td','',esc(x.action)),
      el('td','',esc(x.target)),
      el('td','num',esc(fm(x.clientMs))),
      el('td','num',esc(fm(x.serverMs))),
      el('td','num',esc(fm(x.renderMs))),
      el('td','',esc(x.result)),
      el('td','num',esc('$'+costN.toFixed(3)))
    );
    bd.append(tr);
  });
  tb.append(bd);tw.append(tb);det.append(tw);
  const cp=el('button','icon','복사');cp.type='button';
  cp.onclick=()=>{
    const lines=['[마법사 걸린 시간] 총 왕복 '+sumMs+'ms'].concat(list.map(x=>{const costN=Number.isFinite(Number(x.cost))?Number(x.cost):0;return [x.action,x.target,'왕복='+fm(x.clientMs),'서버='+fm(x.serverMs),'그리기='+fm(x.renderMs),'결과='+x.result,'비용=$'+costN.toFixed(4)].join(' | ')}));
    const txt=lines.join('\n');
    if(typeof copyText==='function')copyText(txt,'걸린 시간을 복사했습니다.');
    else if(typeof dCopy==='function')dCopy(txt,'걸린 시간을 복사했습니다.');
  };
  det.append(cp);
}
/* 오른쪽: 어드바이저 + 일정 미리보기 + (관리자 전용) 걸린 시간 */
function wzSide(R){
  const a=el('section','wzadv');a.append(el('h3','','어드바이저'));
  a.append(el('div','',WZ.advice?esc(WZ.advice):'<span class="note">노드의 + 를 누르면 분석과 제안이 여기에 나옵니다.</span>'));
  if(WZ.basis&&WZ.basis.length){
    const bb=el('div','wzbasisbox');
    bb.append(el('b','','절차서 기준'));
    const ul=el('ul');
    WZ.basis.forEach(b=>{
      if(!b)return;
      const li=el('li');
      const parts=[b.code,b.name].filter(Boolean).join(' ');
      li.append(document.createTextNode(parts||'절차서'));
      if(b.pages)li.append(el('small','note',esc(' · '+b.pages)));
      if(b.ref)li.append(document.createTextNode(' '),el('small','note','(참고용)'));
      ul.append(li);
    });
    bb.append(ul);a.append(bb);
  }
  if(WZ.question){const q=el('div','wzq');q.append(el('b','','확인 질문'),el('div','',esc(WZ.question)));const i=el('input');i.placeholder='답하면 다음 제안에 반영됩니다';i.value=WZ.answer||'';i.oninput=()=>WZ.answer=i.value;q.append(i);a.append(q)}
  if(WZ.cons.length){const cs=el('div','wzcons');cs.append(el('b','','동시에 고려할 것'));
    WZ.cons.forEach(c=>{const l=el('label');const k=el('input');k.type='checkbox';k.checked=!!c.added;k.disabled=!!c.added;
      k.onchange=()=>{c.added=true;const fp=c.from&&c.from!=='root'?WZ.nodes.find(x=>x.key===c.from&&x.state!=='skip'):null;WZ.nodes.push({key:'n'+(++WZ.seq),title:c.title,detail:String(c.why||'').trim(),days:c.days||(c.asTask?3:0),milestone:!(c.days||c.asTask),after:fp?[c.from]:[],link:'SS',state:'chosen',fresh:true});wzRender()};
      l.append(k,el('span','',' <b>'+esc(c.title)+'</b><br><small class="note">'+esc(c.why||'')+'</small>'));cs.append(l)});
    cs.append(el('small','note','체크하면 업무 노드로 추가됩니다.'));a.append(cs)}
  R.append(a);
  const plan=wzPlan(),p=el('section','wzplan');
  p.append(el('h3','','만들어질 일정 '+plan.list.length+'건'));
  if(plan.list.length){const ol=el('ol');plan.list.forEach(x=>{
    const li=el('li','wzpli');const inner=el('span','wzpli-in');
    const full=[x.n.title,String(x.n.detail||'').trim()].filter(Boolean).join('\n');
    const sp=el('span','wzplt',(x.n.milestone?'◆ ':'')+esc(x.n.title));sp.title=full;
    const dt=el('small','note wzpld',esc(iso(x.s)+(x.n.milestone?'':' ~ '+iso(x.e))));
    inner.append(sp,dt);li.title=full;li.append(inner);ol.append(li)});p.append(ol);
    p.append(el('div','note','완료 예상 '+iso(plan.end)+' · 근무일 기준'))}
  else p.append(el('div','note','고른 업무가 여기에 순서대로 쌓입니다.'));
  const gInit=String(WZ.group||'').trim()||String(WZ.title||'').trim()||'';if(!gInit&&WZ.group)WZ.group='';
  const gi=el('input');gi.type='text';gi.maxLength=60;gi.value=gInit;
  gi.setAttribute('aria-label','업무명 (그룹 이름)');
  gi.placeholder=WZ.titles&&WZ.titles.length?'후보를 고르거나 직접 입력 (20자 안내)':'업무명 (20자 안내)';
  const gcnt=el('small','note wz-tcnt');
  const updGiCnt=()=>{const n=gi.value.trim().length;gcnt.textContent=n>20?n+'/20자 · 20자 안쪽이 보기 좋습니다':n+'/20자'};
  let chipWrap=null;
  if(Array.isArray(WZ.titles)&&WZ.titles.length){
    const cbox=el('div','wztcbox');
    cbox.append(el('small','note','업무명 후보 (고르거나 아래에서 고쳐 쓰세요)'));
    chipWrap=el('div','wztchips');chipWrap.setAttribute('role','group');chipWrap.setAttribute('aria-label','업무명 후보');
    WZ.titles.forEach(ct=>{
      const ch=el('button','wztchip');ch.type='button';ch.textContent=ct;ch.title=ct;ch.dataset.t=ct;
      ch.setAttribute('aria-pressed',String(String(WZ.title||'').trim()===ct));
      ch.onclick=()=>{
        WZ.title=ct;WZ.group=ct;gi.value=ct;
        wzSyncRoot();
        chipWrap.querySelectorAll('.wztchip').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.t===ct)));
        updGiCnt();
      };
      chipWrap.append(ch);
    });
    cbox.append(chipWrap);p.append(cbox);
  }
  gi.oninput=()=>{
    WZ.group=gi.value;WZ.title=gi.value.trim();
    wzSyncRoot();
    if(chipWrap)chipWrap.querySelectorAll('.wztchip').forEach(b=>b.setAttribute('aria-pressed',String(WZ.title===b.dataset.t)));
    updGiCnt();
  };
  updGiCnt();
  const row=el('div','rowx');row.append(gi);p.append(row,gcnt);   // T004 impl2: [일정표에 넣기] 는 머리줄 한곳 (wzHeadSave)
  p.append(el('small','note','AI 사용 '+WZ.calls+'회 · 약 $'+WZ.cost.toFixed(2)));
  R.append(p);
  if(wzIsAdmin()){
    const det=el('details','dtiming wztiming');det.open=!!WZ.timingOpen;
    det.addEventListener('toggle',()=>{WZ.timingOpen=det.open});
    wzTimingFill(det);
    R.append(det);
  }
}
/* 근무일 달력으로 날짜 계산 */
function wzPlan(){
  const by={};WZ.nodes.forEach(n=>by[n.key]=n);const S0=C.next(day(WZ.start)),done={},out=[];
  const calc=n=>{if(done[n.key])return done[n.key];done[n.key]={s:S0,e:S0};
    let s=S0;(n.after||[]).forEach(k=>{let ps,pe;if(by[k]&&by[k].state==='chosen'){const r=calc(by[k]);ps=r.s;pe=r.e}else if(T[k]){ps=T[k].s;pe=T[k].e}else return;
      s=Math.max(s,n.link==='SS'?ps:C.add(pe,1))});
    s=C.next(s);const e=n.milestone?s:C.add(s,Math.max(1,n.days||1)-1);return done[n.key]={s:s,e:e,n:n}};
  WZ.nodes.filter(n=>n.state==='chosen').forEach(n=>out.push(Object.assign({n:n},calc(n))));
  out.sort((a,b)=>a.s-b.s||a.e-b.e);
  return {list:out,end:out.length?Math.max(...out.map(x=>x.e)):S0};
}
/* ---------- 절차서 틀 (wf_seed) · AI 호출 (wf_step) ---------- */
async function wzAsk(key,forceAi){
  if(WZ.busy)return;
  const by={};WZ.nodes.forEach(n=>by[n.key]=n);const focus=by[key];
  if(key!=='root'&&(!focus||focus.state==='skip')){if(WZ.fail&&WZ.fail.key===key){WZ.fail=null;wzRender()}return}
  const seq=++WZ.runSeq;
  const chosen=WZ.nodes.filter(n=>n.state==='chosen').map(n=>({key:n.key,title:n.title,days:n.milestone?0:n.days,after:(n.after||[]).filter(k=>!(by[k]&&by[k].state==='skip'))}));
  const existing=ORDER.filter(i=>T[i]&&!isGrp(i)).slice(0,120).map(i=>({id:i,part:T[i].part,name:T[i].name,s:iso(T[i].s),e:iso(T[i].e)}));
  const trySeed=!forceAi&&key==='root'&&chosen.length===0;
  const aTitle=String(WZ.title||'').replace(/\s+/g,' ').trim(),rawDesc=String(WZ.desc||'').trim(),aGoal=aTitle+(aTitle&&rawDesc?' : ':'')+rawDesc,aDesc=aGoal.length<5?(String(WZ.goal||'').trim()||rawDesc):rawDesc;
  const target=key==='root'?'시작':String(focus.title||key).slice(0,24);
  WZ.busy=true;WZ.busyKey=key;WZ.busyMode=trySeed?'seed':'ai';WZ.busyAt=Date.now();WZ.busySec=0;WZ.fail=null;
  wzSyncRoot();
  wzRender();
  let lastTim=null;
  try{
    let r=null,fromSeed=false;
    if(trySeed){
      const t0=performance.now();
      try{
        const sr=await api('wf_seed',{project:project,part:WZ.part,start:WZ.start,title:aTitle,desc:aDesc,req:WZ.req||'',answer:WZ.answer,step:WZ.calls+1,chosen:chosen,existing:existing});
        if(seq!==WZ.runSeq)return;
        const cMs=Math.round(performance.now()-t0);
        if(sr&&!sr.fallback&&sr.step&&Array.isArray(sr.step.options)&&sr.step.options.length){
          r=sr;fromSeed=true;
          lastTim={action:'wf_seed',target:target,clientMs:cMs,serverMs:wzSafeMs(sr.ms),renderMs:0,result:'틀',cost:0};
          WZ.timings.push(lastTim);
        }else{
          WZ.timings.push({action:'wf_seed',target:target,clientMs:cMs,serverMs:wzSafeMs(sr&&sr.ms),renderMs:0,result:'폴백',cost:0});
        }
      }catch(se){
        if(seq!==WZ.runSeq)return;
        const cMs=Math.round(performance.now()-t0);
        if(/알 수 없는|unknown|지원하지/i.test(String((se&&se.message)||''))){
          WZ.timings.push({action:'wf_seed',target:target,clientMs:cMs,serverMs:null,renderMs:0,result:'폴백',cost:0});
        }else{
          lastTim={action:'wf_seed',target:target,clientMs:cMs,serverMs:null,renderMs:0,result:'실패',cost:0};
          WZ.timings.push(lastTim);
          throw se;
        }
      }
    }
    if(!fromSeed){
      WZ.busyMode='ai';
      const t0=performance.now();
      try{
        r=await api('wf_step',{project:project,part:WZ.part,start:WZ.start,title:aTitle,desc:aDesc,req:WZ.req||'',answer:WZ.answer,step:WZ.calls+1,chosen:chosen,existing:existing,
          focus:key==='root'?'':focus.title+' ('+key+')'});
        if(seq!==WZ.runSeq)return;
        const cMs=Math.round(performance.now()-t0);
        const rCost=Number.isFinite(Number(r&&r.cost))?Number(r.cost):0;
        lastTim={action:'wf_step',target:target,clientMs:cMs,serverMs:wzSafeMs(r&&r.ms),renderMs:0,result:'AI',cost:rCost};
        WZ.timings.push(lastTim);
      }catch(ae){
        if(seq!==WZ.runSeq)return;
        const cMs=Math.round(performance.now()-t0);
        lastTim={action:'wf_step',target:target,clientMs:cMs,serverMs:null,renderMs:0,result:'실패',cost:0};
        WZ.timings.push(lastTim);
        throw ae;
      }
    }
    if(!String(WZ.title||'').trim()&&Array.isArray(r&&r.titles)){
      const ct=wzCleanTitles(r.titles);
      if(ct.length)WZ.titles=ct;
    }
    const st=(r&&r.step)||{};
    if(!fromSeed){WZ.calls++;WZ.cost+=Number(r.cost||0)}
    else{WZ.fromSeed=true;WZ.basis=Array.isArray(r.basis)?r.basis.slice():[]}
    WZ.advice=st.advice||'';WZ.question=st.question||'';
    const parentAlive=key==='root'||(!!focus&&focus.state!=='skip');
    const map={};(st.options||[]).forEach(o=>{map[o.key]='n'+(++WZ.seq)});
    const fresh=new Set(Object.values(map));
    (st.options||[]).forEach(o=>{let after=[...new Set((o.after||[]).map(k=>map[k]||k))].filter(k=>fresh.has(k)||(by[k]&&by[k].state!=='skip'&&k!=='root')||(!by[k]&&T[k]));
      if(key!=='root'&&parentAlive&&!after.some(k=>fresh.has(k)||by[k]))after.unshift(key);
      WZ.nodes.push({key:map[o.key],title:String(o.title||'').slice(0,80),detail:String(o.detail==null?'':o.detail).trim(),why:o.why,days:Math.max(0,Math.round(+o.days||0)),milestone:!!o.milestone||!(+o.days),
        after:after,link:o.link==='SS'?'SS':'FS',role:o.role,group:o.group,state:'sugg',fresh:true,
        fromSeed:fromSeed,basisText:fromSeed?wzExtractBasis(o,r.basis):''})});
    (st.considerations||[]).forEach(c=>{if(!WZ.cons.some(x=>x.title===c.title))WZ.cons.push({title:c.title,why:c.why,asTask:!!c.asTask,days:+c.days||0,from:parentAlive?key:'root'})});
    if(st.done&&!(st.options||[]).length)WZ.advice=(WZ.advice?WZ.advice+' ':'')+'필요한 업무가 거의 갖춰졌습니다. 오른쪽에서 확인하고 일정표에 넣으세요.';
    WZ.answer='';WZ.fail=null;
  }catch(e){
    if(seq!==WZ.runSeq)return;
    const em=e&&e.message?e.message:'요청이 실패했습니다.';
    WZ.advice='제안을 받지 못했습니다: '+em;
    if(key==='root'||(focus&&focus.state!=='skip'))WZ.fail={key:key,forceAi:!!forceAi||WZ.busyMode==='ai',msg:em};
    else WZ.fail=null;
  }
  if(seq!==WZ.runSeq)return;
  WZ.busy=false;wzStopTimer();wzSyncRoot();
  const rt0=performance.now();
  wzRender();
  if(lastTim){
    lastTim.renderMs=Math.round(performance.now()-rt0);
    if(wzIsAdmin()){const det=$('wz')&&$('wz').querySelector('.wztiming');if(det)wzTimingFill(det)}
  }
}
/* ---------- 일정표에 넣기 ---------- */
/** 머리줄 [일정표에 넣기]. 고른 업무가 없으면 띠로 알림 (예전에는 단추가 잠겨 있었음) */
function wzHeadSave(){
  if(WZ_ED)WZ_ED(true);   // T004 fix1 (V1R1-04): 카드 편집 중이면 그 내용을 먼저 반영한 뒤 넣는다
  const plan=wzPlan();if(!plan.list.length)return {ok:false,error:'일정표에 넣을 업무를 먼저 고르세요.'};
  wzCommit(plan);return true}
function wzCommit(plan){
  const part=WZ.part;if(!canPart(part)){uiNote('이 파트를 편집할 권한이 없습니다.');return}
  const list=plan.list;if(!list.length)return;
  const gid=nextId(part),ids={};
  const explicit=String(WZ.group||'').trim()||String(WZ.title||'').trim();
  const rawCand=!explicit&&Array.isArray(WZ.titles)?WZ.titles[0]:null;
  const autoCand=(typeof rawCand==='string'||(typeof rawCand==='number'&&Number.isFinite(rawCand)))?String(rawCand).replace(/\s+/g,' ').trim():'';
  const gname=wzCut(explicit||autoCand||(part?part+' 업무':'AI 업무'),60).trim()||'AI 업무';
  T[gid]={id:gid,part:part,p:'',name:gname,owner:WZ.owner,s:list[0].s,e:plan.end,status:'todo',delay:0,move:0,deps:[],ms:[],note:wzNoteText(),doneDate:'',due0:'',dueAdj:0};
  let at=ORDER.length;for(let i=ORDER.length-1;i>=0;i--){if(T[ORDER[i]]&&T[ORDER[i]].part===part){at=i+1;break}}
  ORDER.splice(at++,0,gid);
  list.forEach(x=>{const id=nextId(part);ids[x.n.key]=id;T[id]={id:id,part:part,p:gid,name:x.n.title,owner:WZ.owner,s:x.s,e:x.e,status:'todo',delay:0,move:0,deps:[],ms:[],note:String(x.n.detail||'').trim(),doneDate:'',due0:'',dueAdj:0};if(x.n.milestone)T[id].kind='ms';ORDER.splice(at++,0,id)});
  list.forEach(x=>{T[ids[x.n.key]].deps=(x.n.after||[]).map(k=>ids[k]?{id:ids[k],type:x.n.link||'FS'}:T[k]&&k!==gid?{id:k,type:x.n.link||'FS'}:null).filter(Boolean)});
  folded[part]=false;folded['g:'+gid]=false;sel=gid;$('wz').close();
  msg='AI 업무 마법사로 '+list.length+'건을 "'+part+'"에 넣었습니다.'+(autoCand?' 업무명을 비워 두어 추천 후보 "'+gname+'"(으)로 넣었습니다.':'')+' 확인 후 저장을 누르세요. 되돌리기로 취소할 수 있습니다.';
  if(plan.end>END-10)setRange();changed();wzReset();
}
