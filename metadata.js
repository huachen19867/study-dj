'use strict';
// The player keeps audio independent of title lookup. A failed lookup never stops a stream.
function watchSong(station, emit, relayed) {
  if(station.hls) return; // No track listing in this station's playlist.
  if(station.zeno && !relayed && window.EventSource) {
    const feed=new EventSource('https://api.zeno.fm/mounts/metadata/subscribe/'+station.zeno);
    feed.onmessage=event=>{
      let data;
      try { data=JSON.parse(event.data); } catch { return; }
      if(data.streamTitle) emit(data.streamTitle.trim());
    };
    return ()=>feed.close();
  }
  const controller = new AbortController();
  const {signal}=controller;
  let socket, heartbeat, timer, blocked=false;
  function show(title,artist) {
    if(!signal.aborted && title) emit([title,artist].filter(Boolean).join('  ·  ').trim());
  }
  function listenMoe() {
    if(signal.aborted) return;
    socket=new WebSocket('wss://listen.moe/gateway_v2');
    socket.onmessage=event=>{
      let msg;
      try {msg=JSON.parse(event.data);} catch {return;}
      if(msg.op===0) {
        clearInterval(heartbeat);
        heartbeat=setInterval(()=>{
          if(socket.readyState===WebSocket.OPEN) socket.send('{"op":9}');
        },msg.d?.heartbeat || 45000);
      }
      const song=msg.d?.song;
      if(msg.op===1 && song) show(song.title,song.artists?.map(a=>a.name).join(' / '));
    };
    socket.onclose=()=>{
      clearInterval(heartbeat);
      if(!signal.aborted) timer=setTimeout(listenMoe,15000);
    };
  }
  async function poll() {
    const timeout=AbortSignal.any([signal,AbortSignal.timeout(10000)]);
    async function json(url) {
      const r=await fetch(url,{signal:timeout,cache:'no-store'});
      if(!r.ok) throw Error(r.status);
      return r.json();
    }
    try {
      if(station.id==='soundtrack') {
        const item=await json('https://api.laut.fm/station/soundtrack/current_song');
        if(item.type==='song') show(item.title,item.artist?.name);
      } else if(station.soma) {
        const data=await json('https://somafm.com/songs/'+station.soma+'.json');
        const item=data.songs?.[0];
        show(item?.title,item?.artist);
      } else if(station.fip) {
        const data=await json('https://api.radiofrance.fr/livemeta/pull/'+station.fip);
        const now=Date.now()/1000;
        const item=Object.values(data.steps||{}).find(x=>x.embedType==='song' && x.start<=now && now<x.end);
        show(item?.title,item?.highlightedArtists?.join(' / ') || item?.authors);
      } else if(relayed) {
        const data=await json('/title/'+station.id);
        show(data.title);
      } else {
        show(await icyTitle(station,timeout));
      }
    } catch(e) {
      // A CORS denial on a stream is persistent for this session.
      if(station.interval && !relayed && e.name==='TypeError') blocked=true;
    }
    if(!signal.aborted && !blocked) timer=setTimeout(poll,relayed ? 5000 : 21000);
  }
  if(station.id==='jpop') listenMoe(); else poll();
  return ()=>{
    controller.abort(); clearTimeout(timer); clearInterval(heartbeat); socket?.close();
  };
}

async function icyTitle(station,signal) {
  const response=await fetch(station.url,{signal,headers:{'Icy-MetaData':'1'},cache:'no-store'});
  const reader=response.body.getReader();
  try {
    const offset=Number(response.headers.get('icy-metaint'))||station.interval;
    if(offset<1 || offset>131072) return;
    const bytes=new Uint8Array(offset+4081);
    let n=0;
    while(n<=offset || n<offset+1+bytes[offset]*16) {
      const {value,done}=await reader.read();
      if(done) return;
      const chunk=value.subarray(0,bytes.length-n);
      bytes.set(chunk,n); n+=chunk.length;
    }
    const metadata=new TextDecoder().decode(bytes.subarray(offset+1,offset+1+bytes[offset]*16));
    return metadata.match(/^StreamTitle='(.*?)';/)?.[1];
  } finally { await reader.cancel(); }
}
