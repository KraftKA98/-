/* Voice-to-text in personal chats. Audio/text stay in this tab; only public model files are cached. */
(() => {
  'use strict';
  const me = () => typeof user !== 'undefined' ? user?.id : null;
  const stamp = () => accountStampV29();
  const meta = new Map(), states = new Map(), texts = new Map();
  const ACCEPT = 'gimi_local_speech_download_v135';
  let owner = stamp(), active = null, client = null, modulePromise = null, agreed = false;
  const key = (chat, id) => stamp() + ':' + chat + ':' + id;
  const chat = id => getChatStateV37('direct', id);
  const alive = s => !!s && s.kind === 'direct' && validChatV37(s);
  const current = job => active === job && !job.cancelled && accountCurrentV29(job.stamp) && alive(job.chat);
  async function bounded(work) {
    let timer;try{return await Promise.race([work(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('read_timeout'),{code:'network_timeout'})),30000);})]);}finally{clearTimeout(timer);}
  }
  try { agreed = localStorage.getItem(ACCEPT) === '1'; } catch { /* consent can stay in memory */ }
  function cancel() {
    const job = active; active = null;
    if (job) { job.cancelled = true; states.delete(job.key); draw(job.chat, job.id); }
    client?.stop();
  }
  function reset(clearTexts = false) {
    cancel(); meta.clear(); states.clear();
    if (clearTexts) texts.clear();
    document.querySelectorAll('[data-transcript-local-v135]').forEach(n => n.remove());
    owner = stamp();
  }
  function control(action, label) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mini-link';
    b.dataset.transcriptActV135 = action; b.textContent = label; return b;
  }
  function draw(s, id) {
    if (!alive(s)) return;
    const k = key(s.id, id), state = states.get(k);
    for (const box of s.host.querySelectorAll('[data-transcript-local-v135]')) {
      if (box.dataset.transcriptLocalV135 !== id) continue;
      const signature = JSON.stringify(state || null);
      if (box.dataset.drawV135 === signature) continue;
      const rect=box.getBoundingClientRect(), pane=s.scroller.getBoundingClientRect();
      const visible=rect.bottom>pane.top&&rect.top<pane.bottom;
      box.dataset.drawV135 = signature; box.replaceChildren();
      const note = (text, cls='voice-text-note-v123') => {
        const p = document.createElement('p');p.className='small '+cls;p.textContent=text;box.append(p);return p;
      };
      const actions = (...buttons) => { const row=document.createElement('div');row.className='voice-text-actions-v123';row.append(...buttons);box.append(row); };
      if (!state) { box.append(control('show','Показать текст')); continue; }
      if (state.phase === 'intro') {
        note('Распознавание на вашем устройстве. При первом запуске загрузится около 70 МБ. Модель сохраняется в браузере; если Safari очистит хранилище, потребуется повторная загрузка. На телефоне обработка может занять несколько минут.');
        actions(control('agree','Распознать'),control('hide','Не сейчас'));continue;
      }
      if (state.phase === 'ready') {
        const body=note(state.text || 'Не удалось разобрать речь. Прослушайте запись.','voice-text-body-v123');
        body.classList.toggle('voice-collapsed-v137',!state.expanded);
        if(state.text){
          const expand=control('expand',state.expanded?'Свернуть':'Развернуть');expand.setAttribute('aria-expanded',String(!!state.expanded));box.append(expand);
          requestAnimationFrame(()=>{if(expand.isConnected&&!state.expanded)expand.hidden=body.scrollHeight<=body.clientHeight+1;});
        }
        note('Автоматическая расшифровка · возможны ошибки.');
        actions(...(state.text?[control('copy','Копировать')]:[]),control('hide','Скрыть'));
        if(visible){s.followBottom=false;requestAnimationFrame(()=>{if(alive(s)&&box.isConnected)box.scrollIntoView({block:'nearest'});});}
        continue;
      }
      if (state.phase === 'error') {
        note(state.message,'voice-text-state-v123');actions(control('show','Повторить'),control('hide','Скрыть'));continue;
      }
      const p = note(state.message || 'Готовим запись…','voice-text-state-v123');p.setAttribute('role','status');
      const progress=document.createElement('progress');progress.className='voice-progress-v137';progress.setAttribute('aria-label',state.percent==null?'Подготовка расшифровки':'Загрузка текущего файла модели');
      if(state.percent!=null){progress.max=100;progress.value=state.percent;}box.append(progress);
      box.append(control('cancel','Отменить'));
    }
  }
  function set(s,id,state) { states.set(key(s.id,id),state);draw(s,id); }
  function decorate(s) {
    if (owner !== stamp()) reset(true);
    if (!me() || !alive(s)) return;
    for (const cell of s.host.querySelectorAll('[data-voice-message-v55]')) {
      const id = cell.dataset.voiceMessageV55;
      if (!meta.has(key(s.id,id)) || !cell.firstElementChild) continue;
      let block = cell.parentElement.querySelector('[data-transcript-local-v135="'+CSS.escape(id)+'"]');
      if (!block) {
        block = document.createElement('div'); block.className='voice-text-v123 voice-local-v135';
        block.dataset.transcriptLocalV135=id;block.dataset.chatV135=s.id;
        cell.after(block);
      }
      draw(s,id);
    }
  }
  function forget(s,id) {
    const k=key(s.id,id);meta.delete(k);states.delete(k);texts.delete(k);
    if (active?.key===k) cancel();
    s.host.querySelectorAll('[data-transcript-local-v135="'+CSS.escape(id)+'"]').forEach(n=>n.remove());
  }
  const baseRpc = tradeRpcV55;
  tradeRpcV55 = async function(action,data) {
    const actor=stamp();
    let rows;
    try { rows=await baseRpc.apply(this,arguments); }
    catch(error) {
      if(action==='voice_meta' && data?.kind==='direct' && error?.code==='42501' && accountCurrentV29(actor)) {
        const s=chat(data.context_id);if(s)for(const id of data.ids||[])forget(s,id);
      }
      throw error;
    }
    if(action==='voice_meta' && data?.kind==='direct' && accountCurrentV29(actor) && Array.isArray(rows)) {
      if(owner!==stamp())reset(true);
      const s=chat(data.context_id);if(alive(s)) {
        const returned=new Set(rows.map(r=>r.message_id));
        for(const id of data.ids||[])if(!returned.has(id))forget(s,id);
        for(const row of rows)if(row?.message_id)meta.set(key(s.id,row.message_id),row);
        setTimeout(()=>decorate(s),0);
      }
    }
    return rows;
  };
  const baseLoad=loadVoiceMessagesV55;
  loadVoiceMessagesV55=async function(s){const result=await baseLoad.apply(this,arguments);decorate(s);return result;};
  function message(error) {
    if(error?.code==='timeout')return 'Распознавание заняло слишком долго. Повторите попытку или попробуйте более короткую запись.';
    if(error?.code==='network_timeout')return 'Загрузка заняла слишком долго. Проверьте соединение и повторите.';
    if(error?.code==='42501'||error?.code==='gone')return 'Запись недоступна. Обновите переписку.';
    if(error?.code==='duration')return 'Распознаются записи длительностью до трёх минут.';
    if(error?.code==='unsupported_browser')return 'Для расшифровки нужен современный браузер с поддержкой WebAssembly и Web Audio.';
    if(error?.name==='EncodingError'||error?.code==='decode')return 'Браузер не смог прочитать этот формат записи. Попробуйте открыть переписку в другом браузере.';
    if(navigator.onLine===false)return 'Нет соединения. Для загрузки записи и первого запуска модели нужен интернет.';
    return 'Не удалось получить текст. Проверьте соединение и повторите. На старых устройствах может не хватать памяти.';
  }
  async function show(s,id,accept=false) {
    if(!me()||!alive(s))return;
    if(active)return toast('Дождитесь текущей расшифровки или нажмите «Отменить».');
    s.followBottom=false;
    const job={chat:s,id,key:key(s.id,id),stamp:stamp(),cancelled:false};active=job;
    set(s,id,{phase:'pending',message:'Проверяем доступ к записи…'});
    try {
      const rows=await bounded(()=>tradeRpcV55('voice_meta',{kind:'direct',context_id:s.id,ids:[id]}));
      if(!current(job))return;
      const row=rows.find(r=>r.message_id===id);
      if(!row)throw Object.assign(Error('gone'),{code:'gone'});
      if(texts.has(job.key)){set(s,id,{phase:'ready',text:texts.get(job.key)});return;}
      if(!window.Worker||!window.WebAssembly)throw Object.assign(Error('unsupported_browser'),{code:'unsupported_browser'});
      if(!agreed&&!accept){set(s,id,{phase:'intro'});return;}
      agreed=true;try{localStorage.setItem(ACCEPT,'1');}catch{/* no persistent transcript data */}
      if(!['audio/webm','audio/ogg','audio/mp4'].includes(row.mime)||Number(row.size)>10485760||!(Number(row.duration_ms)>0)||Number(row.duration_ms)>180000)throw Object.assign(Error('duration'),{code:'duration'});
      set(s,id,{phase:'pending',message:'Загружаем запись…'});
      const {data:blob,error}=await bounded(()=>db.storage.from('hochu-voice-v55').download(row.path,undefined,{cache:'no-store'}));
      if(!current(job))return;
      if(error)throw error;
      if(!blob||blob.size<1||blob.size>10485760)throw Error('invalid_file');
      modulePromise ||= import('./stt/client-v135.js?v=137').catch(error=>{modulePromise=null;throw error;});
      const module=await modulePromise;if(!current(job))return;
      set(s,id,{phase:'pending',message:'Готовим запись…'});
      const samples=await module.decodeVoice(await blob.arrayBuffer());
      if(!current(job)){samples.fill(0);return;}
      client ||= new module.LocalSpeechClient();
      const text=await client.transcribe(samples,p=>{
        if(!current(job))return;
        const percent=p.phase==='model'&&Number.isFinite(p.fileTotal)&&p.fileTotal>0&&p.fileLoaded>=0&&p.fileLoaded<=p.fileTotal?Math.round(p.fileLoaded/p.fileTotal*100):null;
        const message=p.phase==='model'?'Загружаем модель'+(percent!=null?' · текущий файл '+percent+'%':p.loaded>0?' · '+Math.round(p.loaded/1048576)+' МБ':'')+'…':'Распознаём запись…'+(p.chunks>0?' Обработано частей: '+p.chunks:'');
        set(s,id,{phase:'pending',message,percent});
      });
      if(!current(job))return;
      // Recheck after processing: a removed message or revoked chat must not reveal a stale result.
      const fresh=await bounded(()=>tradeRpcV55('voice_meta',{kind:'direct',context_id:s.id,ids:[id]}));
      if(!current(job))return;
      if(!fresh.some(r=>r.message_id===id))throw Object.assign(Error('gone'),{code:'gone'});
      texts.set(job.key,text);if(texts.size>30)texts.delete(texts.keys().next().value);
      set(s,id,{phase:'ready',text});
    } catch(error) {
      if(current(job)&&error?.code!=='cancelled')set(s,id,{phase:'error',message:message(error)});
    } finally {if(active===job)active=null;}
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('[data-transcript-act-v135]'),box=button?.closest('[data-transcript-local-v135]');
    if(!box||button.disabled)return;
    const s=chat(box.dataset.chatV135),id=box.dataset.transcriptLocalV135;if(!alive(s))return;
    event.preventDefault();const action=button.dataset.transcriptActV135;
    if(action==='cancel'){cancel();return;}
    if(action==='hide'){states.delete(key(s.id,id));draw(s,id);return;}
    if(action==='expand'){const state=states.get(key(s.id,id));if(state?.phase==='ready')set(s,id,{...state,expanded:!state.expanded});return;}
    if(action==='copy'){
      const text=states.get(key(s.id,id))?.text;
      if(text){if(!navigator.clipboard?.writeText)return toast('Выделите текст и скопируйте его вручную.');navigator.clipboard.writeText(text).then(()=>toast('Текст скопирован')).catch(()=>toast('Не удалось скопировать. Выделите текст вручную.'));}return;
    }
    if(action==='show'||action==='agree')void show(s,id,action==='agree');
  });
  const baseCleanup=cleanupChatV37;
  cleanupChatV37=function(){reset();return baseCleanup.apply(this,arguments);};
  const baseAccount=setAccountV29;
  setAccountV29=function(next){if((next?.id||null)!==(me()||null))reset(true);return baseAccount.apply(this,arguments);};
  let queued=false;
  new MutationObserver(()=>{
    if(queued)return;queued=true;setTimeout(()=>{
      queued=false;if(owner!==stamp())reset(true);
      const s=[...messageWindowsV29.values()].find(alive);if(s)decorate(s);
      if(active&&!alive(active.chat))cancel();
    },60);
  }).observe(document.getElementById('modal'),{childList:true,subtree:true});
})();
