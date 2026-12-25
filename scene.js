'use strict';
// Only the blossom layers move. The portrait and landscape stay still.
window.radioScene=(()=>{
  const hero=document.querySelector('.hero');
  const motion=document.getElementById('motion');
  const label=document.getElementById('motionLabel');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let enabled,playing=false,study=false;
  const loops=[];
  function build() {
    for(const [index,layer] of hero.querySelectorAll('.blossom').entries()) {
      for(let j=0;j<(index?4:7);j++) {
        const petal=document.createElement('i');
        const size=(index?15:7)+j%3*3;
        petal.style.cssText='width:'+size+'px;left:'+(30+(j*23+index*15)%78)+'%;';
        layer.append(petal);
        const cycle=9800+((17*j+index)%6)*1290;
        const anim=petal.animate([
          {transform:'translate3d(12px,-30px,0) rotate(-16deg) rotateY(30deg)',opacity:0},
          {transform:'translate3d(-22px,60px,0) rotate(52deg) rotateY(115deg)',opacity:.86,offset:.23},
          {transform:'translate3d(-94px,175px,0) rotate(136deg) rotateY(236deg)',opacity:.92,offset:.5},
          {transform:'translate3d(-111px,300px,0) rotate(201deg) rotateY(330deg)',opacity:.7,offset:.74},
          {transform:'translate3d(-164px,460px,0) rotate(260deg) rotateY(465deg)',opacity:0}
        ],{duration:cycle,delay:-cycle*((j*0.31+0.13+index*.08)%1),iterations:Infinity});
        anim.pause();
        loops.push(anim);
      }
    }
  }
  function sync(){
    const active=enabled && playing && !document.hidden;
    hero.classList.toggle('listening',active);
    hero.querySelectorAll('.blossom').forEach(el=>el.hidden=!enabled);
    motion.setAttribute('aria-pressed',String(enabled));
    motion.title=enabled?'关闭落花':'开启落花';
    motion.setAttribute('aria-label',motion.title);
    label.textContent=enabled?'落花开':'落花关';
    for(const a of loops) {
      if(a.playbackRate!==(study ? .78 : 1)) a.updatePlaybackRate(study ? .78 : 1);
      if(active) a.play();
      else { a.pause(); if(!enabled) a.currentTime=0; }
    }
  }
  return {
    init(preference,remember) {
      enabled=preference===true && !reduced.matches;
      if(!hero.animate){motion.hidden=true; return;}
      build();
      motion.onclick=()=>{enabled=!enabled; remember(enabled); sync();};
      reduced.addEventListener('change',()=>{if(reduced.matches) {enabled=false; sync();}});
      document.addEventListener('visibilitychange',sync);
      sync();
    },
    setPlaying(next,focused) {
      if(next===playing && focused===study) return;
      playing=next; study=focused; sync();
    }
  };
})();
