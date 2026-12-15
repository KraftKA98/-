/* Private composer recovery. A device-local, non-exportable key per account.
   The application never submits recovered values or stores file references. */
(() => {
  const bound = new WeakMap(), pending = new Set(), errors = new Set();
  let database;
  function open() {
    if (!database) database = new Promise((resolve,reject) => {
      const req = indexedDB.open('gimmi-composers', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('drafts');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return database;
  }
  async function use(method,...args) {
    const db = await open();
    return new Promise((resolve,reject) => {
      const tx = db.transaction('drafts',method==='get'?'readonly':'readwrite');
      const req = tx.objectStore('drafts')[method](...args);
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  async function deviceKey(actor) {
    const id='key/'+actor, existing=await use('get',id);
    if(existing) return existing;
    const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    try {await use('add',key,id);return key} catch {return use('get',id)}
  }
  function bind(root) {
    const form=root.querySelector('form[data-recover]');
    if(!form || !user?.id || bound.has(form))return;
    const actor=user.id, id=actor+'/'+form.dataset.recover, chat=form.dataset.recover.startsWith('chat');
    const current=()=>user?.id===actor && form.isConnected;
    const fields=()=>Array.from(form.elements).filter(e=>e.name && (chat?e.name==='body':
      /^(price|description|delivery|condition|warranty|model|brand|alt_diff_v117|alternative_note|detail_\w+)$/.test(e.name)) &&
      /^(textarea|text|number|select-one|date)$/.test(e.type));
    const status=document.createElement('small');
    status.className='recovery154';status.setAttribute('role','status');form.append(status);
    const encoding=new TextEncoder(), additionalData=encoding.encode(id);
    const key=deviceKey(actor);
    let rev=0, queue=Promise.resolve();
    const fail=()=>{if(current()){status.textContent='Не удалось сохранить черновик';errors.add(status)}};
    const save=(clear=false)=>{
      const n=++rev;
      const values=clear?{}:Object.fromEntries(fields().map(e=>[e.name,e.value]));
      if(!clear)status.textContent='Сохраняется…';
      queue=queue.then(async()=>{
        if(n!==rev)return;
        const empty=!Object.values(values).some(Boolean);
        if(!chat && !empty)values.__alternative=!!form.elements.alt_offer_v117?.checked;
        if(empty)await use('delete',id);
        else{
          const iv=crypto.getRandomValues(new Uint8Array(12));
          const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},await key,encoding.encode(JSON.stringify(values)));
          if(n===rev)await use('put',{iv,cipher,at:Date.now()},id);
        }
        if(n===rev){errors.delete(status);if(current())status.textContent=empty?'':'Сохранено на устройстве'}
      }).catch(fail);
      const job=queue;pending.add(job);job.finally(()=>pending.delete(job));
    };
    bound.set(form,save);
    form.addEventListener('input',e=>{if(current() && fields().includes(e.target))save()});
    Promise.all([key,use('get',id)]).then(async([secret,row])=>{
      if(!row||rev||!current())return;
      if(Date.now()-row.at>30*86400000)return use('delete',id);
      const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData},secret,row.cipher);
      const values=JSON.parse(new TextDecoder().decode(bytes));
      if(!current()||rev)return;
      const resume=document.createElement('button');
      resume.type='button';resume.className='mini-link';resume.textContent='Вернуть черновик';
      resume.addEventListener('click',()=>{
        if(!current()||rev)return;
        for(const e of fields())if(typeof values[e.name]==='string')e.value=values[e.name];
        if(chat)growChatTextV54(form.elements.body);
        else if(form.elements.alt_offer_v117) {
          form.elements.alt_offer_v117.checked=!!values.__alternative;
          form.elements.alt_offer_v117.dispatchEvent(new Event('change',{bubbles:true}));
        }
        status.textContent='Черновик восстановлен';
      });
      status.replaceChildren(resume);
    }).catch(()=>{if(current()&&!rev)status.textContent='Черновики недоступны'});
  }
  window.gimmiDrafts={bind,clear:form=>bound.get(form)?.(true),async flush(){
    while(pending.size)await Promise.all([...pending]);
    for(const el of errors)if(!el.isConnected)errors.delete(el);
    if(errors.size)toast('Черновик не сохранён. Проверь данные перед обновлением.');
    return !errors.size;
  }};
})();
