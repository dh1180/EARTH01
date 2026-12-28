import { WorldMap, project } from './render.js';
import { labels, terrain, valid, key, MIN, MAX } from './world.js';
import { drawArt, svg } from './art.js';
import { makePostcard } from './postcard.js';
import { applyTo, rewind, describe, findSpot, dayOf } from './timeline.js';

const $=id=>document.getElementById(id);
const bind=(id,fn)=>$(id).onclick=fn;
const dialog=$('modal'), body=$('body');
const tools=['hand','house','road','tree','flower','farm','wall','bridge','flag','erase'];
const tiles=new Map();
let state,stream,connected=false,syncing,syncTimer,skew=0,working=false;
let recent=[],hasMore=false,playback,playTimer,toastTimer,cardUrl;
const spot=findSpot(new URLSearchParams(location.search));
const map=new WorldMap($('world'),select,coordinates);
for(const i of document.querySelectorAll('[data-svg]'))i.innerHTML=svg(i.dataset.svg);
for(const i of document.querySelectorAll('[data-art]'))i.append(drawArt(i.dataset.art));

const now=()=>Date.now()+skew;
const dateText=t=>new Date(t).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const center=()=>({x:Math.round(map.cx),y:Math.round(map.cy)});
const locationText=({x,y})=>'X '+x+'  Y '+y;
const nationFor=id=>state?.nations.find(n=>n.id===id);
function coordinates(){
  $('xy').textContent=locationText(map.selected||map.hover||center());
}
function toast(message){
  clearTimeout(toastTimer);
  $('notice').textContent=message;$('notice').hidden=false;
  toastTimer=setTimeout(()=>$('notice').hidden=true,2600);
}
function modal(title,html){
  $('heading').textContent=title;
  body.innerHTML=html;
  body.scrollTop=0;
  if(!dialog.open)dialog.showModal();
}
function fail(error){
  if(!dialog.open)return toast(error.message);
  const message=body.querySelector('.error')||document.createElement('p');
  message.className='error';message.textContent=error.message;
  body.append(message);message.scrollIntoView({block:'nearest'});
}
bind('dismiss',()=>dialog.close());
dialog.addEventListener('click',e=>{
  const r=dialog.getBoundingClientRect();
  if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))dialog.close();
});
dialog.onclose=()=>{
  if(cardUrl){URL.revokeObjectURL(cardUrl);cardUrl=null}
  body.replaceChildren();
};
async function api(path,data){
  let res;
  try{
    res=await fetch('/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
  }catch{throw new Error('연결을 확인하고 다시 시도해 주세요.')}
  const json=await res.json();
  if(!res.ok)throw new Error(json.error);
  return json;
}
function refreshHUD(){
  if(!state)return;
  const {me,online}=state;
  $('username').textContent=me.name;
  $('profile').title=me.name+' · 내 정보';
  $('day').textContent=dayOf(state.createdAt,now());
  $('live').classList.toggle('on',connected);
  $('count').textContent=connected?online+'명 접속 중':'연결 중';
  $('remain').textContent=me.remaining;
  for(const [j,bar] of [...$('meter').children].entries())bar.classList.toggle('full',j<me.remaining);
}
function scheduleSync(delay=750){
  if(syncTimer)return;
  syncTimer=setTimeout(()=>{syncTimer=null;sync()},delay);
}
function sync(){
  if(syncing){scheduleSync();return syncing}
  syncing=(async()=>{
      try{
        const next=await api('world');
        if(next.seq<state?.seq){
          // Catch up a snapshot in flight without discarding newer live events.
          const delta=recent.filter(e=>e.seq>next.seq).reverse();
          if(delta.length!==state.seq-next.seq){scheduleSync();return}
          for(const e of delta){
            if(e.playerId===next.me.id&&e.at<next.resetAt)next.me.remaining=Math.max(0,next.me.remaining-1);
          }
          next.tiles=[...tiles.values()];next.seq=state.seq;next.recent=recent;
        }
        const first=!state;
        if(connected&&state)next.online=state.online;
        state=next; skew=state.now-Date.now();
        map.playerId=state.me.id;
        tiles.clear();
        for(const t of state.tiles)tiles.set(key(t.x,t.y),t);
        recent=state.recent;hasMore=recent.length<state.seq;
        if(!playback)map.setData(tiles,state.nations);
        $('loading').hidden=true;
        refreshHUD();
        if(first&&spot)go(spot);
        if(map.selected)inspect();
        if(!stream)connect();
      }catch(e){
        if(!state)$('loading').textContent='접속을 다시 시도하는 중…';
        else toast(e.message);
        scheduleSync(5000);
      }finally{syncing=null}
  })();
  return syncing;
}
function connect(){
  stream=new EventSource('/api/live');
  const on=(type,fn)=>stream.addEventListener(type,e=>fn(JSON.parse(e.data)));
  on('ready',data=>{
    connected=true;
    if(data.seq!==state.seq||stream.reconnecting)sync();
    stream.reconnecting=false;refreshHUD();
  });
  on('presence',({online})=>{state.online=online;refreshHUD()});
  on('build',receive);
  on('refresh',()=>scheduleSync());
  stream.onerror=()=>{
    connected=false;stream.reconnecting=true;refreshHUD();
    if(stream.readyState===EventSource.CLOSED){stream.close();stream=null;setTimeout(sync,4000)}
  };
}
function receive(e){
  if(e.seq<=state.seq)return;
  if(e.seq!==state.seq+1){sync();return}
  applyTo(tiles,e);
  state.seq=e.seq;
  recent.unshift(e);
  if(recent.length>100){recent.pop();hasMore=true}
  if(state.me.id===e.playerId)state.me.remaining=Math.max(0,state.me.remaining-1);
  if(!playback){
    if(map.visible(e)){
      map.flash={...e,start:performance.now()};map.invalidate();
    }
    if(map.selected?.x===e.x&&map.selected.y===e.y)inspect();
  }
  refreshHUD();
}
for(let j=0;j<10;j++)$('meter').append(document.createElement('i'));
for(const [index,kind] of tools.entries()){
  const b=document.createElement('button');
  const title=kind==='hand'?'탐색':labels[kind];
  b.className='tool';b.dataset.kind=kind;b.title=title+' ('+index+')';b.ariaLabel=title;
  const cap=document.createElement('small');cap.textContent=index;
  b.append(drawArt(kind),title,cap);
  b.onclick=()=>choose(kind);
  $('tools').append(b);
}
function choose(kind){
  map.tool=kind==='hand'?null:kind;
  for(const b of $('tools').children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
  $('world').classList.toggle('placing',!!map.tool);
  map.dirty=true;
  if(map.selected)inspect();
}
function select(point){
  if(!state||playback)return;
  if(point&&!valid(point.x,point.y)){toast('세계의 끝이에요.');return}
  map.selected=point;map.hover=null;
  if(point){
    const [,v]=project(point.x-map.cx,point.y-map.cy);
    const bottom=map.h/2-map.lift+v*map.scale;
    if(bottom>map.h-(map.h<=520?165:map.w<=455?250:235))map.move(point.x,point.y);
  }
  coordinates();inspect();
}
function go(point){
  map.move(point.x,point.y);select(point);
}
function home(){
  map.scale=map.initialScale();map.move(0,0);select(null);choose('hand');
}
function inspect(){
  const box=$('inspect'),p=map.selected;
  map.dirty=true;
  box.hidden=!p;
  if(!p)return;
  const {x,y}=p, cell=tiles.get(key(x,y)),t=terrain(x,y),tool=map.tool;
  const mine=cell?.playerId===state.me.id,eraser=tool==='erase';
  const occupied=cell||t.fixture;
  const obj=occupied||t.decor;
  const good=tool&&map.allowed(p);
  const canAct=good&&state.me.remaining>0;
  let title=labels[obj?.kind||t.type],desc=locationText(p);
  if(cell)title+=' · '+cell.name;
  if(t.fixture)desc+=' · 시작 마을';
  if(cell?.nationId)desc+=' · '+(nationFor(cell.nationId)?.name||'');
  if(tool){
    if(good){
      title=eraser?labels[cell.kind]+' 철거':labels[tool]+' 짓기';
      desc+=state.me.remaining?' · 1칸 사용':' · 자정에 충전';
    }else if(eraser)desc='직접 지은 칸만 철거할 수 있어요';
    else if(occupied)desc='이미 건물이 있는 칸이에요';
    else desc=tool==='bridge'?'물 위에 놓아 주세요':'여기에는 다리만 놓을 수 있어요';
  }
  box.innerHTML='<div><strong></strong><small></small></div><button id="spotShare" aria-label="이 칸 공유">'+svg('share')+'</button><button class="x" id="clear" aria-label="선택 취소">'+svg('close')+'</button>';
  box.querySelector('strong').textContent=title;
  box.querySelector('small').textContent=desc;
  const action=document.createElement('button');
  action.className='gold';
  if(canAct){
    action.textContent=eraser?'철거하기':'짓기';
    action.disabled=working;
    action.onclick=()=>build({...p,kind:tool,expectedSeq:cell?.seq||0});
  }else if(!tool&&!occupied){
    const water=t.type==='water'||t.type==='river';
    action.textContent=water?'다리 놓기':'집 짓기';
    action.onclick=()=>choose(water?'bridge':'house');
  }else if(!tool&&mine){
    action.textContent='철거 선택';action.onclick=()=>choose('erase');
  }else if(tool&&!occupied&&!eraser&&!good){
    const next=tool==='bridge'?'road':'bridge';
    action.textContent=labels[next]+' 선택';action.onclick=()=>choose(next);
  }else action.hidden=true;
  $('spotShare').before(action);
  bind('clear',()=>select(null));bind('spotShare',share);
}
async function build(plan){
  if(working||playback)return;
  working=true;inspect();
  try{
    const {event,me}=await api('build',plan);
    receive(event);
    if(state.seq===event.seq)state.me=me;
    if(map.selected?.x===plan.x&&map.selected.y===plan.y)select(null);
    refreshHUD();toast(describe(event)+' 완료!  ·  오늘 '+state.me.remaining+'칸 남음');
  }catch(e){fail(e);await sync()}
  finally{working=false;inspect()}
}
bind('home',home);bind('locate',home);
bind('plus',()=>map.zoom(map.scale*1.25));
bind('minus',()=>map.zoom(map.scale/1.25));
bind('grid',()=>{
  map.grid=!map.grid;$('grid').setAttribute('aria-pressed',String(map.grid));map.invalidate();
});
bind('coords',()=>{
  const {x,y}=map.selected||center();
  modal('좌표로 이동','<p>X와 Y는 각각 −5000부터 4999까지 입력할 수 있어요.</p>'+
    '<form><div class="row">'+[x,y].map((value,i)=>'<label>'+(i?'Y':'X')+'<input type="number" name="'+(i?'y':'x')+'" required step="1" min="'+MIN+'" max="'+MAX+'" value="'+value+'"></label>').join('')+
    '</div><div class="actions"><button class="btn gold">이동하기</button></div></form>');
  body.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    const p=findSpot(new FormData(e.target));
    if(!p)return toast('정수 좌표를 입력해 주세요.');
    dialog.close();go(p);
  };
});
document.addEventListener('keydown',e=>{
  if(dialog.open||e.ctrlKey||e.metaKey||e.altKey||!state)return;
  if(e.key==='Escape'){
    if(playback)exitReplay();
    else {select(null);choose('hand')}
  }
  if(/^[0-9]$/.test(e.key)&&!playback)choose(tools[Number(e.key)]);
  const dirs={ArrowUp:[-1,-1],ArrowDown:[1,1],ArrowLeft:[-1,1],ArrowRight:[1,-1]};
  const d=dirs[e.key];
  if(d){
    e.preventDefault();
    if(!playback)select(null);
    map.move(map.cx+d[0]*.5,map.cy+d[1]*.5);
  }
  if(e.key==='Enter'&&e.target.tagName!=='BUTTON')select(center());
  if(e.key==='+'||e.key==='=')$('plus').click();
  if(e.key==='-')$('minus').click();
});
bind('help',()=>modal('지구 1섭에 오신 걸 환영해요',
  '<p><strong>단 하나의 지도, 매일 열 칸.</strong><br>모두 같은 땅에 살아요. 함께 지은 마을은 다음 날에도 그대로 남아요.</p>'+
  '<h3>첫 집 짓기</h3><p>아래에서 집을 고르고 초원이나 모래밭을 누르세요. 미리 본 위치가 마음에 들면 짓기를 눌러요. 나무와 바위가 있는 자연 지형도 개척할 수 있어요.</p>'+
  '<h3>오늘의 블록</h3><p>짓기와 철거에 각각 한 칸씩 쓰고, 한국 시간 자정에 다시 10칸으로 채워져요. 철거는 내 건물만 가능해요. 시작 마을은 보호돼요.</p>'+
  '<h3>세계 탐험</h3><p>드래그로 이동하고 휠 또는 두 손가락으로 확대해요. 좌표를 누르면 멀리 이동할 수 있고, 공유로 친구를 초대할 수 있어요.</p>'+
  '<p>순위에서 국가에 가입하면 새로 짓는 칸에 국경이 생겨요. 기록에서는 과거의 지도도 볼 수 있어요.</p>'+
  '<h3>키보드</h3><p>방향키로 이동 · Enter로 선택 · 0~9로 도구 전환 · +와 −로 확대 및 축소 · Esc로 취소</p>'+
  '<h3>내 주민 정보</h3><p>로그인 없이 브라우저 쿠키로 주민을 구분해요. 쿠키 삭제 시 원래 주민으로 돌아올 수 없으니 주의하세요. 공개되는 이름에 개인정보를 쓰지 마세요.</p>'));
function action(label,fn,gold=false){
  const b=document.createElement('button');
  b.className='btn'+(gold?' gold':'');b.textContent=label;b.onclick=fn;
  return b;
}
function line(label,sub,fn){
  const row=document.createElement(fn?'button':'div');row.className='line';
  const name=document.createElement('span');name.textContent=label;
  const small=document.createElement('small');small.textContent=sub;
  name.append(small);row.append(name);
  if(fn)row.onclick=fn;
  return row;
}
function jumpTo(e){dialog.close();choose('hand');go({x:e.x,y:e.y})}
function showProfile(){
  if(!state)return;
  const mine=[...tiles.values()].filter(t=>t.playerId===state.me.id).reverse();
  modal('내 주민 정보','<div class="line" id="identity"><span></span></div><form><label>공개 닉네임<div class="row"><input name="name" required maxlength="16" placeholder="닉네임 입력"><button class="btn gold">저장</button></div></label></form>'+
    '<p class="muted">닉네임은 공개돼요. 이 브라우저의 쿠키를 지우면 기존 건물을 관리할 수 없어요.</p>'+
    '<h3>내 건물 · '+mine.length+'칸</h3><div class="list"></div>');
  $('identity').prepend(drawArt('avatar'));
  $('identity').querySelector('span').textContent=state.me.name+' · '+(nationFor(state.me.nationId)?.name||'무소속');
  $('identity').append(action('국가',()=>ranks()));
  if(!state.me.name.startsWith('주민#'))body.querySelector('input').value=state.me.name;
  body.querySelector('form').onsubmit=e=>{e.preventDefault();change('profile',{name:e.target.elements.name.value})};
  const list=body.querySelector('.list');
  if(!mine.length)list.textContent='첫 건물을 지으면 여기서 다시 찾아갈 수 있어요.';
  for(const t of mine){
    const r=line(labels[t.kind],locationText(t)+' · '+dateText(t.at),()=>jumpTo(t));
    r.prepend(drawArt(t.kind));list.append(r);
  }
}
bind('profile',showProfile);
async function change(path,data){
  if(working)return;
  working=true;
  try{
    const updated=await api(path,data);
    Object.assign(state,updated);
    refreshHUD();
    if(dialog.open)dialog.close();
    toast(path==='profile'?'닉네임을 저장했어요.':state.me.nationId?'국가에 합류했어요.':'국가에서 나왔어요.');
    await sync();
  }catch(e){fail(e)}finally{working=false;inspect()}
}
function ranks(type='nation'){
  if(!state)return;
  const country=type==='nation';
  modal('세계 순위','<div class="tabs"></div><p>'+(country?'국가에 가입하면 앞으로 짓는 칸에 국가 색이 표시돼요. 이미 지은 땅의 소속은 유지돼요.':'현재 남아 있는 건물 수로 집계한 상위 10명이에요.')+'</p><div class="list"></div>');
  const tabs=body.querySelector('.tabs');
  tabs.append(action('국가',()=>ranks(),country),action('주민',()=>ranks('people'),!country));
  const list=body.querySelector('.list');
  const rows=country?state.nations:state.leaders;
  if(!rows.length)list.textContent=country?'아직 국가가 없어요. 첫 나라를 세워 보세요!':'첫 건물을 지어 순위에 올라 보세요!';
  for(const [i,r] of rows.entries()){
    const mine=country?state.me.nationId===r.id:state.me.id===r.id;
    const row=line((i+1)+'위  '+r.name+(mine?' · 나':''),r.tiles+'칸'+(country?' · 주민 '+r.members+'명':''));
    if(country){
      const flag=document.createElement('i');flag.style.backgroundColor=r.color;row.prepend(flag);
      row.append(action(mine?'탈퇴':state.me.nationId?'이적':'가입',()=>change('nations',{id:mine?null:r.id}),!mine));
    }
    list.append(row);
  }
  if(country){
    const form=document.createElement('form');
    form.innerHTML='<h3>새 국가 세우기</h3><div class="row"><input name="name" placeholder="국가 이름" aria-label="국가 이름" required maxlength="16"><input type="color" name="color" aria-label="국가 색" value="#ff5858"><button class="btn gold">건국</button></div>';
    form.onsubmit=e=>{e.preventDefault();change('nations',Object.fromEntries(new FormData(form)))};
    body.append(form);
  }
}
bind('nations',async()=>{await sync();ranks()});
function showHistory(){
  if(!state)return;
  modal('세계 기록','<p>인류의 시작 · '+dateText(state.createdAt)+' (한국 시간)</p>'+
    '<div class="actions"><button id="rewind" class="btn gold">시간 되돌리기</button></div><div class="list" id="log"></div>');
  const list=$('log');
  if(!recent.length){
    $('rewind').disabled=true;
    list.textContent='아직 기록이 없어요. 첫 블록을 놓아 역사를 시작해 보세요!';
    return;
  }
  const snapshot={events:[...recent],tiles:new Map(tiles)};
  const playbackLabel=()=>$('rewind').textContent='최근 '+snapshot.events.length+'건 재생';
  playbackLabel();
  bind('rewind',()=>startReplay(snapshot));
  const render=events=>{
    for(const e of events){
      const row=line(e.name+' · '+describe(e),locationText(e)+' · '+dateText(e.at),()=>jumpTo(e));
      row.prepend(drawArt(e.kind));list.append(row);
    }
  };
  render(recent);
  let before=recent.at(-1).seq;
  const more=action('이전 기록 더 보기',async()=>{
    more.disabled=true;
    try{
      const page=await api('history?before='+before+'&limit=100');
      if(!list.isConnected)return;
      if(page.events.length)before=page.events.at(-1).seq;
      snapshot.events.push(...page.events);
      playbackLabel();
      render(page.events);more.hidden=!page.hasMore;
    }catch(e){fail(e)}finally{more.disabled=false}
  });
  more.hidden=!hasMore;
  list.after(more);
}
bind('history',showHistory);
function startReplay(snapshot){
  dialog.close();select(null);choose('hand');
  playback=snapshot;
  $('replay').hidden=false;$('dock').hidden=true;
  document.querySelector('nav').hidden=true;document.querySelector('.spot').hidden=true;
  $('seek').max=playback.events.length;$('seek').value=0;
  const last=playback.events.at(-1);
  map.move(last.x,last.y);
  seek();togglePlay();
}
function seek(){
  const {events,tiles:current}=playback;
  const offset=events.length-Number($('seek').value);
  map.setData(rewind(current,events,offset),state.nations);
  const e=events[offset];
  $('stamp').textContent=e?'#'+e.seq+' · '+describe(e):'기록 재생 전';
  $('here').disabled=!e;
}
function stop(){
  clearInterval(playTimer);playTimer=null;
  $('play').innerHTML=svg('play');$('play').ariaLabel='기록 재생';
}
function togglePlay(){
  if(playTimer){stop();return}
  if($('seek').value===$('seek').max){$('seek').value=0;seek()}
  $('play').innerHTML=svg('pause');$('play').ariaLabel='일시 정지';
  playTimer=setInterval(()=>{
    $('seek').stepUp();seek();
    if($('seek').value===$('seek').max)stop();
  },Math.max(180,Math.min(750,16000/playback.events.length)));
}
function exitReplay(){
  stop();playback=null;map.setData(tiles,state.nations);
  $('replay').hidden=true;$('dock').hidden=false;
  document.querySelector('nav').hidden=false;document.querySelector('.spot').hidden=false;
}
$('seek').oninput=()=>{stop();seek()};
bind('play',togglePlay);bind('exit',exitReplay);
bind('here',()=>{
  const e=playback.events[playback.events.length-Number($('seek').value)];
  if(e)map.move(e.x,e.y);
});
async function share(){
  if(!state||playback)return;
  const p=map.selected||center(),{x,y}=p;
  const url=new URL('/',location.href);
  url.search=new URLSearchParams({x,y});
  modal('이 위치 공유','<img hidden id="preview" alt="공유용 지도 엽서"><p id="range"></p><input readonly aria-label="좌표 주소" id="url"><div class="actions"><button id="copy" class="btn gold">링크 복사</button><a id="tweet" target="_blank" rel="noopener noreferrer" class="btn">X에 공유</a></div><div id="save" class="actions"></div>');
  $('url').value=url.href;
  $('url').onclick=e=>e.target.select();
  $('tweet').href='https://twitter.com/intent/tweet?'+new URLSearchParams({text:'지구 1섭 · '+locationText(p)+'\n여기 같이 지을 사람? #지구1섭',url:url.href});
  bind('copy',async()=>{
    try{await navigator.clipboard.writeText(url.href);$('copy').textContent='복사 완료!'}
    catch{$('url').select();$('copy').textContent=document.execCommand('copy')?'복사 완료!':'주소를 복사하세요'}
  });
  const image=$('preview');
  const count=recent.filter(e=>{
    const [u,v]=project(e.x-x,e.y-y);
    return Math.abs(u)<216&&Math.abs(v)<108;
  }).length;
  const before=count?map.capture(x,y,rewind(tiles,recent)):null;
  $('range').textContent=count?'최근 '+recent.length+'건 중 이 주변의 변경 '+count+'건을 비교했어요.':'링크를 열면 이 위치로 바로 이동해요.';
  try{
    const blob=await makePostcard({...p,day:dayOf(state.createdAt,now()),before,after:map.capture(x,y),changes:count});
    if(!image.isConnected||!dialog.open)return;
    cardUrl=URL.createObjectURL(blob);image.src=cardUrl;image.hidden=false;
    const save=document.createElement('a');save.className='btn';save.textContent='엽서 저장';save.href=cardUrl;save.download='EARTH01_'+x+'_'+y+'.png';
    $('save').append(save);
    if(navigator.share)$('save').append(action('보내기',async()=>{
      const files=[new File([blob],save.download,{type:blob.type})];
      try{await navigator.share({title:'지구 1섭',url:url.href,...(navigator.canShare?.({files})?{files}:{})})}
      catch(e){if(e.name!=='AbortError')fail(e)}
    }));
  }catch(e){fail(e)}
}
bind('share',share);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state)sync()});
setInterval(()=>{
  if(!state)return;
  if(now()>=state.resetAt&&!syncing)sync();
  refreshHUD();
},10000);
choose('hand');
sync();
