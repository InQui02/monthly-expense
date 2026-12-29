'use strict';
const $=i=>document.getElementById(i);
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const won=n=>n.toLocaleString('ko-KR');
const short=n=>n>=1e8?(n/1e8).toFixed(1)+'억':n>=1e4?won(Math.round(n/1e4))+'만':won(n);
const pad=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date;return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const shift=(ym,k)=>{const[y,m]=ym.split('-').map(Number),d=new Date(y,m-1+k,1);return d.getFullYear()+'-'+pad(d.getMonth()+1)};
const lastDay=ym=>{const[y,m]=ym.split('-').map(Number);return new Date(y,m,0).getDate()};
const mname=ym=>+ym.slice(5)+'월';
const digits=s=>+String(s).replace(/\D/g,'')||0;
const sum=a=>a.reduce((s,x)=>s+x.a,0);
const CATS=['식비','카페·간식','장보기','교통','주거·통신','생활용품','쇼핑','의료','문화·여가','경조사','기타'];
const ls={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};

let months={},conf={},ready=false,ym=today().slice(0,7),cat='',query='';
let edit=null,touched=false,dateSeen=today(),catTouched=false,draft=null,undoOps=null,toastT,queue=Promise.resolve();
const cats=()=>conf.cats?.length?conf.cats:CATS;

/* 저장: 달별로 묶어 둔다. 지운 항목은 null로 남겨 백업을 합칠 때 구분한다. */
const items=m=>Object.entries(months[m]?.items||{}).filter(([,x])=>x&&typeof x.a==='number'&&typeof x.d==='string').map(([id,x])=>({...x,id}));
const all=()=>Object.keys(months).flatMap(items);
function apply(ops){
  const back=ops.map(([m,id])=>[m,id,months[m]?.items?.[id]||null]),by={};
  for(const[m,id,x]of ops)(by[m]??={})[id]=x;
  const run=queue.then(async()=>{for(const m in by)await store.write(m,by[m])});
  queue=run.catch(()=>{});
  return run.then(()=>back);
}
const why=e=>e?.name==='QuotaExceededError'?'브라우저 저장 공간이 가득 찼습니다.':'저장하지 못했습니다. 브라우저가 이 사이트의 저장을 막고 있는지 확인해 주세요.';

/* 이 브라우저의 localStorage에만 저장한다. */
const KEY='expense-tracker';
function read(){const d=JSON.parse(localStorage.getItem(KEY)||'{}');return{months:d.months||{},conf:d.conf||{}}}
function put(d){localStorage.setItem(KEY,JSON.stringify(d));months=d.months;conf=d.conf;render()}
function saveFile(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)}
const store={
  async write(m,x){const d=read();d.months[m]={items:{...d.months[m]?.items,...x}};put(d)},
  async conf(c){const d=read();d.conf=c;put(d)},
  save:(name,text)=>saveFile(name,text,'text/csv')
};
function load(){try{({months,conf}=read());ready=true}catch{ready=false}render()}
addEventListener('storage',e=>{if(e.key===KEY||e.key===null)load()});


/* 화면 */
function render(){
  const t=today(),cur=t.slice(0,7),list=items(ym),pm=shift(ym,-1),tot=sum(list),y=ym.slice(0,4);
  $('mon').textContent=y+'년 '+mname(ym);$('now').hidden=ym===cur;
  $('total').innerHTML=won(tot)+'<small>원</small>';
  let prev=items(pm),mine=list,lab=mname(pm);
  if(ym===cur&&+t.slice(8)<lastDay(ym)){const d=t.slice(8);prev=prev.filter(x=>x.d.slice(8)<=d);mine=list.filter(x=>x.d.slice(8)<=d);lab+=' '+ +d+'일까지'}
  const df=sum(mine)-sum(prev);
  $('diff').innerHTML=!ready?'이 브라우저에서 저장된 내역을 읽지 못했습니다.':!items(pm).length?(list.length?list.length+'건을 적었습니다.':'이 달에 적은 지출이 없습니다.'):df?`${lab}보다 <b style="color:var(${df>0?'--red':'--teal'})">${won(Math.abs(df))}원 ${df>0?'더':'덜'}</b> 썼습니다.`:`${lab}와 똑같이 썼습니다.`;
  const B=conf.budget||0,left=B-tot;
  $('budget').className=left<0?'over':'';
  let per='';if(ym===cur&&left>0){const n=lastDay(ym)-+t.slice(8)+1;per=` 남은 ${n}일 동안 하루 ${won(Math.floor(left/n))}원.`}
  $('budget').innerHTML=B?`<div class="row"><b>${left<0?`예산을 ${won(-left)}원 넘었습니다`:`예산이 ${won(left)}원 남았습니다`}</b><span class="dim push num">${Math.round(tot/B*100)}%</span></div><div class="meter"><i style="width:${Math.min(100,tot/B*100)}%"></i></div><span class="dim">한 달 예산 ${won(B)}원.${per}</span>`:'<span class="dim">‘예산·분류’에서 한 달 예산을 정하면 남은 금액이 여기에 나옵니다.</span>';
  const fx=fixedLeft();$('fixed').hidden=!fx.length||!ready;
  $('fixed').firstElementChild.textContent=`${mname(pm)} 고정지출 ${fx.length}건(${won(sum(fx))}원)이 아직 없습니다. ${mname(ym)}에도 넣을까요?`;

  const ms=Array.from({length:12},(_,i)=>y+'-'+pad(i+1)),v=ms.map(m=>sum(items(m))),mx=Math.max(...v,1),yt=v.reduce((a,b)=>a+b,0),used=v.filter(Boolean).length;
  $('yt').textContent=`${y}년에 쓴 돈 ${won(yt)}원`;$('ys').textContent=used?`지출이 있는 ${used}개월 평균 ${won(Math.round(yt/used))}원`:'';
  $('bars').innerHTML=ms.map((m,i)=>`<button type="button" data-m="${m}" aria-pressed="${m===ym}" aria-label="${mname(m)} ${won(v[i])}원" title="${mname(m)} ${won(v[i])}원"><u>${v[i]?short(v[i]):''}</u><i style="height:${v[i]/mx*78}%"></i><span>${i+1}<span style="border:0">월</span></span></button>`).join('');

  const g={};for(const x of list)g[x.c]=(g[x.c]||0)+x.a;
  if(cat&&!g[cat])cat='';
  const gs=Object.entries(g).sort((a,b)=>b[1]-a[1]);
  $('cats').innerHTML=gs.map(([c,n])=>`<button type="button" data-c="${esc(c)}" aria-pressed="${c===cat}"><span>${esc(c)}</span><b class="num">${won(n)}원</b><span class="p num">${Math.round(n/tot*100)}%</span><span class="bar"><i style="width:${n/gs[0][1]*100}%"></i></span></button>`).join('')||'<p class="dim">지출을 적으면 어디에 많이 썼는지 큰 순서로 보여줍니다.</p>';

  const q=query.trim().toLowerCase();
  let rows=q?all().filter(x=>[x.m,x.c,x.p].join(' ').toLowerCase().includes(q)):cat?list.filter(x=>x.c===cat):list;
  rows.sort((a,b)=>b.d.localeCompare(a.d)||(b.t||0)-(a.t||0));
  $('lt').textContent=q?`검색 ${rows.length}건, ${won(sum(rows))}원`:cat?`${cat} ${rows.length}건`:`지출 내역 ${rows.length}건`;
  $('clear').hidden=!q&&!cat;
  const days={};for(const x of rows.slice(0,400))(days[x.d]??=[]).push(x);
  $('list').innerHTML=Object.entries(days).map(([d,xs])=>{const[Y,M,D]=d.split('-').map(Number);
    return`<h3 class="day"><span>${q?Y+'년 ':''}${M}월 ${D}일 ${'일월화수목금토'[new Date(Y,M-1,D).getDay()]}요일</span><span class="num">${won(sum(xs))}원</span></h3>`+xs.map(x=>`<button type="button" class="item" data-id="${esc(x.id)}" data-m="${esc(d.slice(0,7))}" aria-label="${esc(x.m||x.c)} ${won(x.a)}원 수정"><span><b>${esc(x.m||x.c)}</b><span class="dim">${esc([x.m?x.c:'',x.p,x.f?'고정지출':''].filter(Boolean).join(', '))}</span></span><span class="num">${won(x.a)}원</span></button>`).join('')}).join('')
    +(rows.length>400?'<p class="dim">최근 400건까지 보여줍니다. 검색어를 더 자세히 적어 보세요.</p>':'')
    ||`<div class="empty"><b>${q?'찾는 지출이 없습니다.':ready?'아직 적은 지출이 없습니다.':''}</b><p class="dim" style="margin:4px 0">${q?'어디에, 분류, 결제 수단으로 찾을 수 있습니다.':ready?'위에 금액을 적고 ‘지출 추가’를 누르면 날짜별로 쌓입니다. 적은 내역은 눌러서 고치거나 지울 수 있습니다.':''}</p></div>`;

  $('save').disabled=!ready;$('bakb').disabled=!ready;$('csv').textContent=y+'년 CSV 저장';$('setb').disabled=!ready;
  chips();
  $('memos').innerHTML=[...new Set(all().sort((a,b)=>b.d.localeCompare(a.d)).map(x=>x.m).filter(Boolean))].slice(0,100).map(m=>`<option value="${esc(m)}">`).join('');
}
let chipKey='';
function chips(sel){
  const now=sel??$('f').elements.c?.value,cs=[...cats()];if(now&&sel!=null&&!cs.includes(now))cs.push(now);else if(edit&&now&&!cs.includes(now))cs.push(now);
  const key=cs.join('\n');
  if(key!==chipKey){chipKey=key;$('chips').innerHTML=cs.map((c,i)=>`<label><input type="radio" name="c" id="cat${i}" value="${esc(c)}"><span>${esc(c)}</span></label>`).join('')}
  const pick=cs.includes(now)?now:cs[0];
  for(const r of document.querySelectorAll('#chips input'))if(r.value===pick&&!r.checked)r.checked=true;
}
const skey=x=>x.c+'\n'+x.m;
function fixedLeft(){
  if(ym>today().slice(0,7)||conf.skip?.includes(ym))return[];
  const have={};for(const x of items(ym))have[skey(x)]=(have[skey(x)]||0)+1;
  return items(shift(ym,-1)).filter(x=>x.f&&!(have[skey(x)]-->0));
}

/* 입력 */
const vals=()=>({amt:$('amt').value,memo:$('memo').value,c:$('f').elements.c?.value,date:$('date').value,pay:$('pay').value,fix:$('fix').checked,touched,catTouched});
function fill(v){$('amt').value=v.amt;$('memo').value=v.memo;chips(v.c);$('date').value=v.date;$('pay').value=v.pay;$('fix').checked=v.fix;touched=v.touched;catTouched=v.catTouched}
const err=t=>{$('ferr').textContent=t||'';$('ferr').hidden=!t};
function tick(){const t=today();if(t!==dateSeen){dateSeen=t;if(!edit)touched=false}if(!edit&&!touched)$('date').value=t}
function mode(on){$('del').hidden=$('cancel').hidden=!on;$('save').textContent=on?'수정 저장':'지출 추가';err()}
function openEdit(x){
  draft=vals();edit={m:x.d.slice(0,7),id:x.id,t:x.t};$('home').style.minHeight=$('home').offsetHeight+'px';$('edp').append($('f'));mode(true);
  fill({amt:won(x.a),memo:x.m,c:x.c,date:x.d,pay:x.p,fix:x.f,touched:true,catTouched:true});$('ed').showModal();
}
$('ed').addEventListener('close',()=>{if(!edit)return;edit=null;$('home').append($('f'));$('home').style.minHeight='';mode(false);fill(draft);tick()});
$('cancel').onclick=()=>$('ed').close();
$('del').onclick=async()=>{try{const b=await apply([[edit.m,edit.id,null]]);$('ed').close();toast('지출을 지웠습니다.',b)}catch(e){err(why(e))}};
const comma=e=>{const n=digits(e.target.value);e.target.value=n?won(n):''};
$('amt').addEventListener('input',comma);$('bud').addEventListener('input',comma);
$('plus').innerHTML=[[1000,'+1천'],[5000,'+5천'],[10000,'+1만'],[50000,'+5만']].map(([n,l])=>`<button type="button" data-n="${n}">${l}</button>`).join('');
$('plus').onclick=e=>{const n=+e.target.dataset.n;if(n)$('amt').value=won(digits($('amt').value)+n)};
$('date').addEventListener('input',()=>touched=true);
$('chips').addEventListener('change',()=>catTouched=true);
$('memo').addEventListener('change',()=>{if(catTouched)return;const m=$('memo').value.trim(),h=m&&all().filter(x=>x.m===m).sort((a,b)=>(b.t||0)-(a.t||0))[0];if(h&&cats().includes(h.c))chips(h.c)});
$('f').addEventListener('submit',async e=>{
  e.preventDefault();if(!ready||$('save').disabled)return;tick();
  const a=digits($('amt').value),d=$('date').value;
  if(!a){err('금액을 적어 주세요.');$('amt').focus();return}
  if(!/^\d{4}-\d\d-\d\d$/.test(d)){err('날짜를 골라 주세요.');$('date').focus();return}
  err();$('save').disabled=true;
  const x={d,a,c:$('f').elements.c.value,m:$('memo').value.trim(),p:$('pay').value,f:$('fix').checked,t:edit?.t||Date.now()},m=d.slice(0,7);
  const was=edit,id=was?.id||Date.now().toString(36)+Math.random().toString(36).slice(2,7),ops=[[m,id,x]];
  if(was&&was.m!==m)ops.push([was.m,id,null]);
  try{
    const b=await apply(ops);
    if(was)$('ed').close();else{ls.set('expense-pay',x.p);$('amt').value=$('memo').value='';$('fix').checked=false;catTouched=false;$('amt').focus({preventScroll:true})}
    ym=m;cat='';render();
    toast(was?'지출을 고쳤습니다.':`${+m.slice(5)}월 ${+d.slice(8)}일에 ${won(a)}원을 적었습니다.`,b);
  }catch(e){err(why(e))}
  $('save').disabled=!ready;
});
function toast(t,ops){clearTimeout(toastT);undoOps=ops;$('toast').firstElementChild.textContent=t;$('toast').lastElementChild.hidden=!ops;$('toast').hidden=false;toastT=setTimeout(()=>$('toast').hidden=true,7000)}
$('toast').lastElementChild.onclick=async()=>{const o=undoOps;undoOps=null;if(!o)return;try{await apply(o);toast('되돌렸습니다.')}catch(e){toast(why(e))}};

/* 이동·필터 */
const go=m=>{ym=m;cat='';query=$('q').value='';render()};
$('prev').onclick=()=>go(shift(ym,-1));$('next').onclick=()=>go(shift(ym,1));$('now').onclick=()=>go(today().slice(0,7));
$('bars').onclick=e=>{const b=e.target.closest('button');if(b){go(b.dataset.m);document.querySelector(`#bars [data-m="${ym}"]`).focus({preventScroll:true})}};
$('cats').onclick=e=>{const b=e.target.closest('button');if(b){cat=cat===b.dataset.c?'':b.dataset.c;query=$('q').value='';render()}};
$('q').addEventListener('input',()=>{query=$('q').value;render()});
$('clear').onclick=()=>{cat=query=$('q').value='';render()};
$('list').onclick=e=>{const b=e.target.closest('.item');if(!b||!ready)return;const x=items(b.dataset.m).find(x=>x.id===b.dataset.id);if(x)openEdit(x)};
$('fixgo').onclick=async()=>{
  const n=lastDay(ym),now=Date.now(),b=$('fixgo');b.disabled=true;
  const ops=fixedLeft().map((x,i)=>[ym,now.toString(36)+'f'+i,{d:ym+'-'+pad(Math.min(n,+x.d.slice(8))),a:x.a,c:x.c,m:x.m,p:x.p,f:true,t:now+i}]);
  try{toast(`고정지출 ${ops.length}건을 넣었습니다.`,await apply(ops))}catch(e){toast(why(e))}b.disabled=false;
};
const saveConf=c=>store.conf(JSON.parse(JSON.stringify({...conf,...c})));
$('fixno').onclick=async()=>{try{await saveConf({skip:[...(conf.skip||[]),ym].slice(-24)})}catch(e){toast(why(e))}};
$('setb').onclick=()=>{$('bud').value=conf.budget?won(conf.budget):'';$('catl').value=cats().join('\n');$('serr').hidden=true;$('sd').showModal()};
$('sx').onclick=()=>$('sd').close();
$('sf').addEventListener('submit',async e=>{e.preventDefault();
  const c=[...new Set($('catl').value.split('\n').map(s=>s.trim().slice(0,20)).filter(Boolean))];
  try{await saveConf({budget:digits($('bud').value),cats:c});$('sd').close();render();toast('예산과 분류를 저장했습니다.')}catch(e){$('serr').textContent=why(e);$('serr').hidden=false}});
$('csv').onclick=async()=>{
  const y=ym.slice(0,4),c=s=>{s=String(s);if(/^[=+\-@]/.test(s))s="'"+s;return'"'+s.replace(/"/g,'""')+'"'};
  const r=all().filter(x=>x.d.startsWith(y)).sort((a,b)=>a.d.localeCompare(b.d));
  if(!r.length){toast(y+'년에 저장할 지출이 없습니다.');return}
  const text='\ufeff'+['날짜,금액,분류,어디에,결제,고정지출',...r.map(x=>[x.d,x.a,c(x.c),c(x.m),c(x.p),x.f?'예':''].join(','))].join('\r\n');
  try{await store.save(`가계부_${y}.csv`,text)}catch{toast('파일을 저장하지 않았습니다.')}
};
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();render()}});

/* 백업 */
const berr=t=>{$('berr').textContent=t||'';$('berr').hidden=!t};
$('bakb').onclick=()=>{berr();$('bd').showModal()};
$('bx').onclick=()=>$('bd').close();
$('bout').onclick=()=>{saveFile('가계부_백업_'+today()+'.json',JSON.stringify({app:KEY,version:1,...read()},null,1),'application/json');$('bd').close()};
$('bin').onclick=()=>$('bfile').click();
const okItem=(m,x)=>x===null||x&&typeof x==='object'&&/^\d{4}-\d\d-\d\d$/.test(x.d)&&x.d.startsWith(m)&&Number.isSafeInteger(x.a)&&x.a>0;
$('bfile').addEventListener('change',async()=>{
  const file=$('bfile').files[0];$('bfile').value='';if(!file)return;
  let b;try{b=JSON.parse(await file.text())}catch{}
  if(b?.app!==KEY||typeof b.months!=='object'||!b.months){berr('이 가계부의 백업 파일이 아닙니다.');return}
  try{
    const d=read();let n=0,bad=0;
    for(const[m,v]of Object.entries(b.months)){
      if(!/^\d{4}-\d\d$/.test(m))continue;
      const it={...d.months[m]?.items};
      for(const[id,x]of Object.entries(v?.items||{})){
        if(!okItem(m,x)){bad++;continue}
        if(x)n++;
        it[id]=x&&{d:x.d,a:x.a,c:String(x.c||'기타'),m:String(x.m||''),p:String(x.p||''),f:!!x.f,t:+x.t||0};
      }
      d.months[m]={items:it};
    }
    const c=b.conf||{};
    if(Number.isSafeInteger(c.budget))d.conf.budget=c.budget;
    if(Array.isArray(c.cats))d.conf.cats=c.cats.map(String);
    if(Array.isArray(c.skip))d.conf.skip=c.skip.map(String);
    put(d);$('bd').close();toast(`지출 ${n}건을 불러왔습니다.${bad?` 읽을 수 없는 ${bad}건은 뺐습니다.`:''}`);
  }catch(e){berr(why(e))}
});

const lastPay=ls.get('expense-pay');if(lastPay)$('pay').value=lastPay;if(!$('pay').value)$('pay').selectedIndex=0;
chips();tick();load();
