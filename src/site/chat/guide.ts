export function initGuide() {
  // Let the active progress bar keep time so switching tabs or pausing stays in sync.
  const guide=document.querySelector<HTMLElement>('.chat-page-guide');
  if(guide){
    const steps=Array.from(guide.querySelectorAll<HTMLElement>('.guide-step'));
    const controls=Array.from(guide.querySelectorAll<HTMLElement>('.guide-controls button'));
    const toggle=guide.querySelector<HTMLElement>('.guide-toggle');
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    let current=0;

    // Reveal whole letters even with proportional fonts.
    const query=guide.querySelector<HTMLElement>('.guide-query span');
    query?.replaceChildren(...Array.from(query.textContent,(letter,index)=>{
      const glyph=document.createElement('span');
      glyph.textContent=letter;
      glyph.style.setProperty('--letter',String(index));
      return glyph;
    }));

    const selectStep=(index: number)=>{
      steps[current].hidden=true;
      controls[current].removeAttribute('aria-current');
      current=index;
      guide.dataset.step=String(index+1);
      controls[index].setAttribute('aria-current','step');
      steps[index].hidden=false;
    }

    const pauseGuide=(paused: boolean)=>{
      guide.classList.toggle('is-paused',paused);
      const label=paused?'Play guide':'Pause guide';
      toggle?.setAttribute('aria-label',label);
    }

    for(const [index,control] of controls.entries()){
      control.addEventListener('click',()=>{
        pauseGuide(true);
        selectStep(index);
      });
    }
    toggle?.addEventListener('click',()=>pauseGuide(!guide.classList.contains('is-paused')));
    guide.addEventListener('animationend',event=>{
      if(event.animationName==='guideProgress' && event.target===controls[current]){
        selectStep((current+1)%steps.length);
      }
    });
    pauseGuide(motion.matches);
    motion.addEventListener?.('change',()=>pauseGuide(motion.matches));
  }
}
