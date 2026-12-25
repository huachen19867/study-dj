'use strict';
const $ = id => document.getElementById(id);
const stations = [...window.STATIONS].sort((a,b) => a.tile-b.tile);
const byId = id => stations.find(s => s.id === id);
const enhanced = location.hostname === '127.0.0.1' && location.port === '18724';
if(enhanced) setInterval(()=>fetch('/ping').catch(()=>{}),45000);
function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem('hanane.'+key)) ?? fallback; }
  catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem('hanane.'+key,JSON.stringify(value)); }
  catch { $('notice').textContent = '浏览器未允许本地存储，关闭后记录可能丢失。'; }
}
function icon(key) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  for (const [k,v] of Object.entries({viewBox:'0 0 24 24', fill:'none', stroke:'currentColor',
    'stroke-width':1.9,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true})) svg.setAttribute(k,v);
  for (const [tag,attrs] of window.icons[key]) {
    const el = document.createElementNS(svg.namespaceURI,tag);
    for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
    svg.append(el);
  }
  return svg;
}
function button(el,key,label,pressed) {
  el.replaceChildren(icon(key));
  el.title=label;
  el.setAttribute('aria-label',label);
  if (pressed!=null) el.setAttribute('aria-pressed',pressed);
  return el;
}
document.querySelectorAll('[data-icon]').forEach(el=>el.replaceChildren(icon(el.dataset.icon)));
const likes = new Set(read('likes',[]));
const recent = read('recent',[]);
const songs = read('songs',[]);
const studyStations=['peacefulpiano','groovesalad','deepspaceone','rainsongs',
  'lofi','classical','chillsynth','ambient'].map(byId);
const rotationMs=18*60*1000;
let studyMode=read('studyMode',false);
let current = byId(read('station','jpop')) || stations[0];
let volume = read('volume',45), muted = false, tab = studyMode?'study':'all', mode = read('mode','manual');
let state = '待播放', song = '', audio = null, stopMeta, watchdog, started = 0, lastEntry;
let stopAt = 0, slot = null, closeSource;
let category=read('category','');
if(!stations.some(s=>s.category===category)) category='';
function queue() {
  if(studyMode) return studyStations;
  return category ? stations.filter(s=>s.category===category) : stations;
}
let shuffled=[], position=-1;
function resetShuffle() {
  shuffled=[]; position=-1;
}
function randomOrder(items) {
  for(let i=items.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}
function shuffleStep(items,s,dir) {
  if(shuffled[position]!==s) {
    shuffled=[s,...randomOrder(items.filter(item=>item!==s))];
    position=0;
  }
  if(dir<0 && position>0) return shuffled[--position];
  if(position===shuffled.length-1) {
    // Keep the last round for the previous button, and avoid a repeat at the boundary.
    const next=randomOrder([...items]);
    if(next[0]===s) [next[0],next[1]]=[next[1],next[0]];
    shuffled=shuffled.slice(-items.length);
    position=shuffled.length-1;
    shuffled.push(...next);
  }
  return shuffled[++position];
}
function adjacent(s,dir) {
  const items=queue(), i=items.indexOf(s);
  if(mode==='shuffle' && items.length>1) return shuffleStep(items,s,dir);
  if(i<0) return dir>0 ? items[0] : items[items.length-1];
  return items[(i+dir+items.length)%items.length];
}
if(!queue().includes(current)) current=queue()[0];
const schedule = [[0,'ambient'],[6,'classical'],[9,'lofi'],[12,'jpop'],[14,'rpg'],[17,'groove'],[19,'mellow'],[22,'jazz']];
function dayStation() {
  const hour = new Date().getHours();
  const i=schedule.findLastIndex(([h])=>h<=hour);
  const items=queue();
  return category || studyMode ? items[i%items.length] : byId(schedule[i][1]);
}
function element(tag,cl,text) {
  const el = document.createElement(tag);
  if(cl) el.className=cl;
  if(text) el.textContent=text;
  return el;
}
function art(s) {
  const el = element('span','art');
  if(s.tile>=20 && s.tile<=23) {
    el.style.background='url("assets/study.png") '+(s.tile%2*100)+'% '+(s.tile>21?100:0)+'% / 200% 200%';
    return el;
  }
  if(s.tile>=16) {
    el.style.background='url("assets/'+s.id+'.svg") center / cover';
    return el;
  }
  el.style.backgroundPosition=(s.tile%4*100/3)+'% '+Math.floor(s.tile/4)*100/3+'%';
  return el;
}
function copy(name, detail) {
  const el = element('span','copy');
  el.append(element('strong','',name),element('small','',detail));
  el.title=name;
  return el;
}
function stationGrid(items) {
  const grid=element('div','grid');
  for (const s of items) {
    const card=element('button','station'+(s===current?' current':''));
    card.append(art(s),copy(s.name,s.genre));
    if (s===current) card.append(icon(audio?'AudioLines':'Headphones'));
    card.setAttribute('aria-label','收听 '+s.name+' '+s.genre);
    card.onclick=()=>s===current && audio ? stop() : play(s);
    grid.append(card);
  }
  $('list').append(grid);
}
function songIndex(entry) {
  return songs.findIndex(e=>e.id===entry.id && e.title===entry.title);
}
function toggleSong(entry) {
  const i=songIndex(entry);
  if (i<0) songs.unshift({...entry});
  else songs.splice(i,1);
  save('songs',songs); draw(); drawList();
}
function historyRows(items) {
  for (const entry of items) {
    const s=byId(entry.id);
    if(!s) continue;
    const row=element('div','row');
    const date=new Date(entry.at);
    const two=n=>String(n).padStart(2,'0');
    const stamp=two(date.getMonth()+1)+'/'+two(date.getDate())+' '+two(date.getHours())+':'+two(date.getMinutes());
    const time=element('time','',stamp);
    time.dateTime=date.toISOString(); time.title=date.toLocaleString();
    row.append(art(s),copy(entry.title||s.name,entry.title?s.name:'未提供曲名'),time);
    if(entry.title) {
      const saved=songIndex(entry)>=0;
      const star=button(element('button',saved?'marked':''),'Star',saved?'取消收藏曲目':'收藏曲目',saved);
      star.onclick=()=>toggleSong(entry);
      row.append(star);
      const search=element('a');
      search.href=searchUrl(entry.title);
      search.target='_blank'; search.rel='noopener noreferrer';
      search.title='搜索这首歌'; search.setAttribute('aria-label',search.title);
      search.append(icon('Search')); row.append(search);
    }
    const listen=button(element('button'),'Radio','收听 '+s.name+' 当前直播');
    listen.onclick=()=>play(s);
    row.append(listen); $('list').append(row);
  }
}
function drawList() {
  const list=$('list'); list.replaceChildren();
  document.querySelectorAll('[data-tab]').forEach(el=>el.setAttribute('aria-current',el.dataset.tab===tab));
  $('categoryTab').hidden=tab!=='all';
  $('categoryLabel').textContent=category || '全部电台';
  $('category').value=category;
  if(tab==='all' || tab==='study') stationGrid(queue());
  if(tab==='recent') historyRows(recent);
  if(tab==='likes') {
    if (likes.size) stationGrid(stations.filter(s=>likes.has(s.id)));
    if (songs.length) { list.append(element('h2','','收藏的曲目')); historyRows(songs); }
  }
  if (!list.children.length) list.append(element('p','empty',tab==='likes'?'点爱心收藏电台，点星标留住喜欢的歌。':'开始收听后，这里会记下时间和曲目。'));
}
function searchUrl(title) { return 'https://www.bing.com/search?q='+encodeURIComponent(title+' 音乐'); }
function updateCountdown() {
  const show=started && (mode==='shuffle'||mode==='rotate');
  $('countdown').hidden=!show;
  if(!show) return;
  const seconds=Math.max(0,Math.ceil((rotationMs-Date.now()+started)/1000));
  $('countdown').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' 后换台';
}
function draw() {
  updateCountdown();
  window.radioScene.setPlaying(state==='直播中',studyMode);
  $('genre').textContent=current.genre;
  $('state').textContent=state;
  $('name').textContent=current.name;
  $('name').classList.toggle('long',current.name.length>16);
  $('track').textContent=song || (state==='连接失败' ? '打开电台官网' : audio && !current.hls && !current.noTitles ? '查看电台曲目' : '前往电台官网');
  $('track').title=song ? '搜索 '+song : current.site;
  $('track').href=song ? searchUrl(song) : current.site;
  $('saveSong').hidden=!song;
  if(song) {
    const saved=songIndex({id:current.id,title:song})>=0;
    button($('saveSong'),'Star',saved?'取消收藏曲目':'收藏曲目',saved);
  }
  button($('play'),audio?'Pause':'Play',audio?'暂停':'播放');
  button($('like'),'Heart',likes.has(current.id)?'取消喜欢电台':'喜欢电台',likes.has(current.id));
  document.title=audio?(song||current.name)+' · 花音电台':'花音电台 · Study DJ';
}
function record(title) {
  if (!started) return;
  if (lastEntry && lastEntry.title===title) return;
  if (lastEntry && !lastEntry.title) lastEntry.title=title;
  else {
    lastEntry={id:current.id,title,at:Date.now()};
    recent.unshift(lastEntry);
    if(recent.length>500) recent.length=500;
  }
  save('recent',recent);
  if(tab==='recent') drawList();
}
function release() {
  clearTimeout(watchdog);
  stopMeta?.(); stopMeta=null;
  closeSource?.(); closeSource=null;
  const old=audio; audio=null; started=0; lastEntry=null;
  if(old) { old.pause(); old.removeAttribute('src'); old.load(); }
}
function stop(label='已暂停') {
  release(); state=label; song=''; $('notice').textContent=''; draw(); drawList();
}
function sourcesFor(s) {
  const urls=[s.url];
  if(enhanced && s.interval) urls.unshift('/stream/'+s.id);
  // The MP3 fallback lacks CORS. In local Edge, retry Ogg before native MP3.
  if(s.backup && edgeMp3 && !enhanced) urls.push(s.url);
  if(s.backup) urls.push(enhanced ? '/stream/'+s.id : s.backup);
  if(s.soma) urls.push('https://ice6.somafm.com/'+s.soma+'-128-mp3',
                       'https://ice5.somafm.com/'+s.soma+'-128-mp3');
  return urls;
}
// On Edge a never-ending MP3 can stay at HAVE_NOTHING even after HTTP 200.
// Feed complete chunks to the browser's MPEG parser, retaining a short rolling buffer.
function streamMp3(a,url,onFailure) {
  const source=new MediaSource(), controller=new AbortController();
  const blob=URL.createObjectURL(source);
  const {signal}=controller;
  source.addEventListener('sourceopen',async()=>{
    if(signal.aborted) return;
    try {
      const buffer=source.addSourceBuffer('audio/mpeg');
      const response=await fetch(url,{signal,cache:'no-store'});
      if(!response.ok || !response.body) throw Error('HTTP '+response.status);
      const reader=response.body.getReader();
      const update=action=>new Promise((resolve,reject)=>{
        buffer.onupdateend=resolve;
        buffer.onerror=()=>reject(Error('MP3 解析失败'));
        buffer.onabort=()=>reject(Error('读取已取消'));
        action();
      });
      let trimAt=90;
      while(!signal.aborted) {
        const {value,done}=await reader.read();
        if(done) throw Error('直播流已结束');
        if(signal.aborted) return;
        if(a.currentTime>=trimAt) {
          await update(()=>buffer.remove(0,a.currentTime-30));
          trimAt=a.currentTime+60;
        }
        await update(()=>buffer.appendBuffer(value));
      }
    } catch(error) {
      if(!signal.aborted) onFailure('直播流读取失败',error);
    }
  },{once:true});
  a.src=blob;
  return ()=>{ controller.abort(); URL.revokeObjectURL(blob); };
}
const edgeMp3=/Edg\//.test(navigator.userAgent) && window.MediaSource?.isTypeSupported('audio/mpeg');
function streamHls(a,url,onFailure) {
  if(!window.Hls?.isSupported()) {
    if(a.canPlayType('application/vnd.apple.mpegurl')) {
      a.src=url;
      return;
    }
    queueMicrotask(()=>onFailure('此浏览器无法播放 HLS 直播'));
    return;
  }
  const hls=new Hls({enableWorker:false,backBufferLength:30,liveSyncDurationCount:2});
  hls.on(Hls.Events.ERROR,(_,data)=>{
    if(data.fatal) onFailure('国风直播加载失败',data.error);
  });
  hls.loadSource(url);
  hls.attachMedia(a);
  return ()=>hls.destroy();
}
function play(s, remaining) {
  release();
  if(studyMode && !studyStations.includes(s)) {
    studyMode=false; save('studyMode',false); resetShuffle();
    if(tab==='study') tab='all';
    slot=dayStation();
  }
  if(!studyMode && category && category!==s.category) {
    category=''; save('category',''); slot=dayStation(); resetShuffle();
  }
  if(shuffled[position]!==s) resetShuffle();
  remaining ??= queue().length-1;
  current=s; save('station',s.id); song=''; state='连接中';
  const urls=sourcesFor(s);
  let attempt=0, source=0, nativeOnly=false;
  $('notice').textContent='';
  $('state').title='';

  function finish(reason) {
    remaining=Math.min(remaining,queue().length-1);
    if((mode==='rotate' || mode==='shuffle') && remaining>0 && navigator.onLine && reason!=='请点击播放') {
      play(adjacent(s,1),remaining-1);
      $('notice').textContent=s.name+' 暂时连不上，已自动换台。';
      return;
    }
    stop('连接失败');
    $('notice').textContent=navigator.onLine ? reason+'。' : '网络已断开，联网后请重试。';
    const retry=element('button','','重新播放');
    retry.onclick=()=>play(s);
    $('notice').append(retry);
    if(s.id==='cinema') {
      const other=element('button','','改听 Soundtrack 影视金曲');
      other.onclick=()=>play(byId('soundtrack'));
      $('notice').append(other);
    }
  }

  function connect() {
    const a=audio=new Audio();
    const url=urls[source], relayed=url.startsWith('/');
    const buffered=!s.hls && edgeMp3 && !nativeOnly && s.id!=='mellow' && (s.id!=='jpop' || relayed);
    let retired=false, liveAt=0;
    const active=()=>audio===a && !retired;
    a.volume=volume/100; a.muted=muted;
    draw(); drawList();

    function failed(reason, error) {
      if(!active()) return;
      retired=true;
      clearTimeout(watchdog);
      stopMeta?.(); stopMeta=null;
      closeSource?.(); closeSource=null;
      const detail=a.error?.message || error?.message || reason;
      console.warn('[花音电台]',s.name,url,detail);
      $('state').title=detail;
      a.pause(); a.removeAttribute('src'); a.load();
      if(error?.name==='NotAllowedError') return finish('请点击播放');
      // Give an established stream a fresh retry budget after a later dropout.
      if(liveAt && Date.now()-liveAt>=30000) {
        attempt=0; remaining=queue().length-1;
      }
      if(attempt>=2) return finish(reason);
      // A blocked cross-origin fetch can still work with the native audio element.
      nativeOnly=buffered && !relayed && error?.name==='TypeError';
      if(!nativeOnly) source=(source+1)%urls.length;
      attempt++;
      state=urls[source]!==url ? '切换线路' : '重新连接';
      song=''; draw();
      // Retain this audio identity during backoff so pause, timer and station
      // changes can cancel pending work without starting another player.
      watchdog=setTimeout(()=>{
        if(audio===a) connect();
      },attempt===1 ? 350 : 1600);
    }
    function wait() {
      if(!active()) return;
      clearTimeout(watchdog);
      watchdog=setTimeout(()=>failed('连接超时'),s.hls ? 23000 : s.zeno ? 18000 : liveAt ? 15000 : 12000);
      if(liveAt) {state='缓冲中'; draw();}
    }
    a.onerror=()=>failed(a.error?.code===3?'音频解码失败':'直播流连接失败');
    a.onended=()=>failed('电台中断了直播');
    a.onwaiting=wait;
    a.onplaying=()=>{
      if(!active()) return;
      clearTimeout(watchdog); state='直播中'; draw();
      $('state').title=url===s.backup?'备用 MP3 直播流':new URL(url,location.href).hostname;
      if(liveAt) return;
      liveAt=Date.now();
      if(!started) {started=liveAt; record(''); updateCountdown();}
      stopMeta=watchSong(s,title=>{
        if(!active() || !title || title===song) return;
        song=title; record(title); draw();
      },relayed);
    };
    a.onpause=()=>{if(active() && !a.error && !a.ended) stop();};
    wait();
    if(s.hls) closeSource=streamHls(a,url,failed);
    else if(buffered) closeSource=streamMp3(a,url,failed);
    else a.src=url;
    a.play().catch(err=>failed('直播流无法播放',err));
  }
  connect();
}
function step(dir) {
  play(adjacent(current,dir));
}
function setVolume() {
  const value=muted?0:volume;
  if(audio) { audio.volume=volume/100; audio.muted=muted; }
  $('level').value=value;
  $('level').style.setProperty('--v',value+'%');
  $('value').textContent=value+'%';
  button($('mute'),value?'Volume2':'VolumeX',value?'静音':'恢复音量');
}
$('mute').onclick=()=>{ muted=!muted; if(!volume){volume=45; muted=false;} setVolume(); };
$('level').oninput=e=>{ volume=Number(e.target.value); muted=false; save('volume',volume); setVolume(); };
$('play').onclick=()=>audio ? stop() : play(queue().includes(current)?current:queue()[0]);
$('previous').onclick=()=>step(-1);
$('next').onclick=()=>step(1);
$('like').onclick=()=>{
  if(likes.has(current.id)) likes.delete(current.id); else likes.add(current.id);
  save('likes',[...likes]); draw(); drawList();
};
$('saveSong').onclick=()=>{if(song)toggleSong({id:current.id,title:song,at:lastEntry?.at||Date.now()});};
function selectLibrary(nextStudy) {
  studyMode=nextStudy;
  save('studyMode',studyMode);
  resetShuffle();
  tab=studyMode?'study':'all';
  slot=dayStation();
  if(!audio && !queue().includes(current)) {
    current=mode==='day' ? slot : mode==='shuffle' ? randomOrder([...queue()])[0] : queue()[0];
    state='待播放'; song=''; $('notice').textContent='';
    $('state').title='';
  }
  draw(); drawList();
}
document.querySelectorAll('[data-tab]').forEach(el=>el.onclick=()=>{
  tab=el.dataset.tab;
  if((tab==='study'||tab==='all') && (tab==='study')!==studyMode) selectLibrary(tab==='study');
  else drawList();
});
$('category').onchange=e=>{
  category=e.target.value;
  save('category',category);
  selectLibrary(false);
};
function setMode() {
  const changed=mode!==$('mode').value;
  mode=$('mode').value; save('mode',mode);
  if(changed) resetShuffle();
  updateCountdown();
  $('modeIcon').replaceChildren(icon(mode==='shuffle'?'Shuffle':'Repeat'));
  $('modeLabel').textContent=$('mode').selectedOptions[0].text;
  if(mode==='shuffle' && changed && !audio) {
    current=randomOrder([...queue()])[0]; state='待播放'; song='';
    $('notice').textContent=''; $('state').title=''; draw(); drawList();
  }
  if(mode==='day') {
    slot=dayStation();
    if(audio && current!==slot) play(slot);
    else if(!audio) {current=slot; song=''; state='待播放'; draw(); drawList();}
  }
}
$('mode').value=mode; $('mode').onchange=setMode;
function tick() {
  if(stopAt && Date.now()>=stopAt) {
    stopAt=0; $('timer').value='0'; stop('定时结束');
  }
  $('timerLabel').textContent=stopAt?Math.ceil((stopAt-Date.now())/60000)+' 分钟后关闭':'定时关闭';
  $('timer').parentElement.classList.toggle('timed',!!stopAt);
  updateCountdown();
  if((mode==='rotate' || mode==='shuffle') && started && Date.now()-started>=rotationMs) {
    step(1);
  }
  if(mode==='day' && dayStation()!==slot) setMode();
}
$('timer').onchange=e=>{stopAt=+e.target.value?Date.now()+60000*e.target.value:0;tick();};
setInterval(tick,1000);
window.addEventListener('pagehide',()=>stop());
window.radioScene.init(read('petals',false),enabled=>save('petals',enabled));
setMode(); setVolume(); draw(); drawList();
