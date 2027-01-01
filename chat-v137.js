/* Chat rendering keeps existing voice DOM nodes connected while new rows arrive. */
function patchChatRowsV137(s,html){
  const template=document.createElement('template');template.innerHTML=html;
  const previous=new Map([...s.host.querySelectorAll(':scope > [data-chat-message-v37]')].map(n=>[n.dataset.chatMessageV37,n]));
  const bodies=new Map(s.rows.map(r=>[r.id,r.body]));
  const nodes=[...template.content.childNodes].map(fresh=>{
    const id=fresh.dataset?.chatMessageV37,old=previous.get(id);
    if(!old||s.bodiesV137?.has(id)&&s.bodiesV137.get(id)!==bodies.get(id))return fresh;
    old.classList.toggle('is-next-v164',fresh.classList.contains('is-next-v164'));
    for(const selector of [':scope > .small.muted','.msg-meta-v164 > .dm-message-state-v238']){
      const a=old.querySelector(selector),b=fresh.querySelector(selector);
      if(a&&b&&a.textContent!==b.textContent)a.textContent=b.textContent;
    }
    return old;
  });
  const keep=new Set(nodes);for(const n of [...s.host.childNodes])if(!keep.has(n))n.remove();
  let cursor=s.host.firstChild;for(const n of nodes){if(n!==cursor)s.host.insertBefore(n,cursor);cursor=n.nextSibling;}
  s.bodiesV137=bodies;
}

(() => {
  'use strict';
  function composer(){return document.querySelector('#modal.chat-modal .chat-composer');}
  function decorate(){
    const form=composer();if(!form)return;
    let row=form.querySelector('.chat-input-row-v137');
    if(!row){row=document.createElement('div');row.className='chat-input-row-v137';form.append(row);}
    for(const el of [...form.children])if(el!==row&&el.matches('.dm-attachment-row,textarea[name=body],button[type=submit],.voice-start-v55'))row.append(el);
    row.querySelector('[type=submit]')?.setAttribute('aria-label','Отправить сообщение'); // в личном чате на кнопке одна стрелка (аудит 116, п. 697)
    for(const button of form.querySelectorAll('[data-upload-act-v127="remove"]'))if(button.textContent!=='×'){button.title=button.getAttribute('aria-label')||'Убрать вложение';button.textContent='×';}
    row.classList.toggle('chat-input-offer-v137',!row.querySelector('.dm-attachment-row'));
    const attachment=row.querySelector('.dm-attachment-row label');
    if(attachment){attachment.title='Прикрепить фото или файл до 10 МБ';attachment.querySelector('input')?.setAttribute('aria-label','Выбрать фото или файл до 10 МБ');}
    let note=form.querySelector('[data-chat-network-v137]');
    if(!note){note=document.createElement('p');note.dataset.chatNetworkV137='';note.className='chat-network-v137';note.setAttribute('role','status');note.hidden=true;form.prepend(note);}
    if(navigator.onLine===false){note.dataset.offline='1';say(form,'Нет сети.');}
    else if(note.dataset.offline==='1'){delete note.dataset.offline;if(note.querySelector('button'))say(form,'Сеть вернулась.',true);else note.hidden=true;}
  }
  /* Одна строка о связи у поля: что случилось, что сохранено и одна кнопка «Повторить». */
  function say(form,lead,retry){
    const note=form.querySelector('[data-chat-network-v137]'),old=note.querySelector('button'),bad=form.querySelector('.recovery154[data-bad]'),
      file=form.matches('.has-upload-v127')||form.elements.attachment?.files?.length;
    const text=lead+(bad?'':' Текст сохранён на этом устройстве.')+(file?' Вложение — только пока чат открыт.':'')+' ';
    note.hidden=false;
    if(note.firstChild?.nodeValue!==text){if(note.firstChild?.nodeType===3)note.firstChild.nodeValue=text;else note.prepend(text);}
    if(!retry||old)return;
    const button=document.createElement('button');button.type='button';button.className='mini-link';button.dataset.chatRetryV137='';button.textContent='Повторить';button.onclick=()=>form.requestSubmit();
    note.append(button);
  }
  const baseFail=failSubmitV52;
  failSubmitV52=function(form,message){
    const result=baseFail.apply(this,arguments),box=form?.matches?.('.chat-composer')?form.querySelector('[data-submit-feedback-v52]'):null;
    if(box?.dataset.submitFeedbackV52==='lost'){ // связь: вместо второй плашки — та же строка у поля
      box.remove();decorate();
      say(form,navigator.onLine===false?'Нет сети.':'Сообщение не отправлено: нет ответа от сервера.',true);
    }
    return result;
  };
  const baseSend=sendChatComfortV54;
  sendChatComfortV54=async function(event){
    const form=event.currentTarget?.matches?.('form')?event.currentTarget:event.target;
    if(navigator.onLine===false){event.preventDefault();decorate();failSubmitV52(form,'Нет соединения.');return;}
    form?.querySelector('[data-chat-retry-v137]')?.remove();
    const note=form?.querySelector('[data-chat-network-v137]');if(note)note.hidden=true;
    return baseSend.apply(this,arguments);
  };
  let queued=false;
  new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;decorate();});}).observe(document.getElementById('modal'),{childList:true,subtree:true});
  addEventListener('online',decorate);addEventListener('offline',decorate);
})();
