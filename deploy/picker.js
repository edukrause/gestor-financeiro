;(()=>{
  // Abre os campos de seleção (<select>) na mesma janela "Selecionar ..." usada pelo campo Categoria,
  // no lugar da lista padrão do Android/navegador. O valor continua sendo do <select>, então o resto do sistema não muda.
  const setValue=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set;
  let seq=0,current=null,openedAt=0,dlg=null;
  const usable=s=>s instanceof HTMLSelectElement&&!s.multiple&&s.size<=1&&!s.disabled;
  function labelOf(sel){
    if(sel.getAttribute('aria-label'))return sel.getAttribute('aria-label');
    const l=sel.closest('label')||(sel.id&&document.querySelector(`label[for="${CSS.escape(sel.id)}"]`));
    if(!l)return '';
    const c=l.cloneNode(true);c.querySelectorAll('select,option,.sr-only').forEach(n=>n.remove());
    return c.textContent.replace(/\*/g,'').trim();
  }
  function el(tag,props={},kids=[]){const e=document.createElement(tag);for(const[k,v]of Object.entries(props))k==='text'?e.textContent=v:e.setAttribute(k,v);e.append(...kids);return e}
  function finish(){if(!dlg)return;const d=dlg,s=current;dlg=null;current=null;d.open&&d.close();d.remove();s&&s.isConnected&&s.focus({preventScroll:true})}
  function close(){if(!dlg||dlg.classList.contains('modal-leaving'))return;
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}
    dlg.classList.add('modal-leaving');const d=dlg;d.addEventListener('animationend',()=>d===dlg&&finish(),{once:true});setTimeout(()=>d===dlg&&finish(),250)}
  function open(sel){
    if(!usable(sel)||dlg)return;
    current=sel;openedAt=Date.now();
    const id=`gf-select-${++seq}`,name=labelOf(sel);
    const items=[...sel.options].map((o,i)=>{
      const chosen=i===sel.selectedIndex;
      const b=el('button',{type:'button','aria-pressed':String(chosen),'data-i':String(i)},[el('span',{text:o.textContent})]);
      if(chosen)b.append(el('span',{'aria-hidden':'true',text:'✓'}));
      if(o.disabled)b.disabled=true;
      return el('li',{},[b]);
    });
    const fechar=el('button',{class:'header-button',type:'button',text:'Fechar'});
    dlg=el('dialog',{class:'category-picker-dialog modal-motion gf-select-dialog','aria-labelledby':`${id}-title`},[
      el('h2',{id:`${id}-title`,text:name?`Selecionar ${name.toLocaleLowerCase('pt-BR')}`:'Selecionar'}),
      el('ul',{class:'category-picker-options'},items),
      el('div',{class:'form-actions'},[fechar]),
    ]);
    dlg.addEventListener('click',e=>{
      if(e.target===dlg||e.target===fechar){close();return}
      const b=e.target.closest('button[data-i]');b&&choose(+b.dataset.i);
    });
    dlg.addEventListener('cancel',e=>{e.preventDefault();close()});
    dlg.addEventListener('keydown',e=>{
      const list=[...dlg.querySelectorAll('button[data-i]:not(:disabled)')],at=list.indexOf(document.activeElement);
      const go=i=>{e.preventDefault();list[(i+list.length)%list.length]?.focus()};
      if(e.key==='ArrowDown')go(at+1);else if(e.key==='ArrowUp')go(at<0?list.length-1:at-1);
      else if(e.key==='Home')go(0);else if(e.key==='End')go(list.length-1);
    });
    document.body.append(dlg);
    dlg.showModal();
    (dlg.querySelector('button[aria-pressed=true]')||dlg.querySelector('button[data-i]'))?.focus();
  }
  function choose(i){
    const sel=current;close();
    if(!sel||sel.selectedIndex===i)return;
    setValue.call(sel,sel.options[i].value);
    sel.dispatchEvent(new Event('input',{bubbles:true}));
    sel.dispatchEvent(new Event('change',{bubbles:true}));
  }
  const target=e=>e.target instanceof Element?e.target.closest('select'):null;
  document.addEventListener('mousedown',e=>{const s=target(e);if(usable(s)&&e.button===0){e.preventDefault();s.focus({preventScroll:true});open(s)}},true);
  document.addEventListener('click',e=>{const s=target(e);if(usable(s)){e.preventDefault();Date.now()-openedAt>400&&open(s)}},true);
  document.addEventListener('keydown',e=>{const s=target(e);if(usable(s)&&(e.key==='Enter'||e.key===' '||e.key==='F4'||(e.altKey&&e.key==='ArrowDown'))){e.preventDefault();open(s)}},true);
})();
