/* Public position descriptions. Private attachments remain in the existing corporate file flow. */
(()=>{
 const read=value=>{
  if(!value.trim())return null;
  const lines=value.trim().split(/\r?\n/).filter(v=>v.trim()).map((v,i)=>{
   const fields=v.split(/[;\t]/).map(x=>x.trim());
   const [name,quantity,amount]=fields;
   if(!name||!/^\d{1,4}$/.test(quantity)||!+quantity||!/^\d{1,9}([.,]\d{1,2})?$/.test(amount)||!+amount.replace(',','.')||fields.length>9||fields.some(x=>x.length>280))
    throw Error('Строка '+(i+1)+' · проверь название, количество и цену. Разделитель — точка с запятой.');
   fields[1]=String(+quantity);fields[2]=amount.replace(',','.');
   return Array.from({length:9},(_,j)=>fields[j]||'');
  });
  if(lines.length<2||lines.length>50||new Blob([JSON.stringify(lines)]).size>50000)throw Error('Добавь от 2 до 50 позиций, максимум 50 КБ.');
  const count=lines.reduce((n,row)=>n+Number(row[1]),0);
  const sum=lines.reduce((n,row)=>n+Math.round(Number(row[2])*100)*Number(row[1]),0)/100;
  if(count>10000||sum>1000000000)throw Error('Превышен лимит количества или бюджета');
  return {lines,count,sum};
 };
 function sync(form){
  const el=form.elements, raw=el.corp_lines153;
  if(!raw)return;
  const preview=form.querySelector('[data-preview153]');
  const locked=!!raw.value.trim();
  form.querySelector('[data-estimate153]').hidden=!locked;
  const withVAT=el.corp_vat.value==='with';
  form.querySelector('[data-rate153]').hidden=!withVAT;
  el.corp_tax153.disabled=!locked||!withVAT;
  el.corp_freight153.disabled=!locked;
  el.corp_qty.readOnly=el.corp_amount.readOnly=locked;
  raw.setCustomValidity('');
  try{
   const parsed=read(raw.value);
   if(!parsed){preview.textContent='';return}
   const {lines,sum,count}=parsed;
   el.corp_qty.value=count;el.corp_amount.value=sum;el.corp_mode.value='total';
   const rate=el.corp_tax153.valueAsNumber,shipping=el.corp_freight153.valueAsNumber;
   const rub=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
   const tax=withVAT&&rate>=0&&rate<=100?'В том числе НДС · '+rub(sum*rate/(100+rate)):
    el.corp_vat.value==='without'?'Без НДС':'НДС уточняется';
   const delivery=shipping>=0?'Доставка · '+rub(shipping)+' · всего '+rub(sum+shipping):'Стоимость доставки неизвестна';
   preview.textContent=lines.map(([title,q,price,unit])=>title+' · '+q+' '+(unit||'шт.')+' × '+rub(+price)).join('\n')+
    '\nТовары · '+rub(sum)+'\n'+tax+'\n'+delivery;
  }catch(e){preview.textContent=e.message;raw.setCustomValidity(e.message)}
 }
 function bind(form){
  const file=form.querySelector('[data-import153]');
  file?.addEventListener('change',async()=>{
   const f=file.files[0];if(!f)return;
   try{
    if(f.size>50000)throw Error('Файл должен быть не больше 50 КБ');
    const raw=await f.text();
    read(raw);
    const el=form.elements.corp_lines153;
    el.value=raw;el.dispatchEvent(new Event('input',{bubbles:true}));
   }catch(e){toast(e.message)}finally{file.value=''}
  });
 }
 async function show(box,id){
  const actor=user?.id;
  if(!actor)return;
  async function call(action,data={}){
   const res=await loadDeadlineV601(db.rpc('gimmi_lots_v153',{p_request:id,p_action:action,p_data:data}),12000);
   if(res.error)throw res.error;
   return res.data;
  }
  const area=document.createElement('div');
  box.append(area);
  function draw(model){
   if(actor!==user?.id||!area.isConnected||!model)return;
   area.innerHTML='<h4>Состав закупки</h4><p class="small">Распределение помогает согласовать поставки. Сделка оформляется отдельно.</p>';
   if(model.owner){
    const chosen=(model.bids||[]).filter(b=>b.chosen);
    const amount=chosen.reduce((sum,b)=>sum+Math.round(b.amount*100),0)/100;
    const subtotal=document.createElement('p');
    subtotal.textContent='Выбрано '+chosen.length+' из '+model.lines.length+' · '+amount.toLocaleString('ru-RU')+' ₽ без доставки. НДС и доставку уточни у поставщиков.';
    area.append(subtotal);
   }
   model.lines.forEach(([name,q,cost,unit,...info],i)=>{
    const pos=i+1;
    const section=document.createElement('section');section.className='panel153';
    const title=document.createElement('b');title.textContent=name+' · '+q+' '+(unit||'шт.')+' × '+money(+cost);
    const note=document.createElement('p');note.className='small';note.textContent=info.filter(Boolean).join(' · ');
    section.append(title,note);
    function action(label,run){
     const button=document.createElement('button');button.type='button';button.className='btn ghost block';button.textContent=label;
     button.onclick=async()=>{
      if(user?.id!==actor||area.inert)return;
      area.inert=true;
      try{draw(await run())}catch{toast('Проверь цену и актуальность предложения. Открой закупку снова.')}finally{area.inert=false}
     };
     section.append(button);
    }
    const bids=(model.bids||[]).filter(x=>x.pos===pos);
    for(const b of bids){
     const text=b.name+' · '+money(b.amount)+(b.chosen?' · выбрано':'');
     if(model.owner&&!b.chosen)action('Выбрать · '+text,()=>call('choose',{revision:model.revision,pos,seller:b.seller,amount:b.amount}));
     else {const p=document.createElement('p');p.textContent=text;section.append(p)}
    }
    if(!model.owner&&!model.preview&&!bids.some(x=>x.chosen)){
     const input=document.createElement('input');input.className='field';input.type='number';input.placeholder='Сумма за позицию, ₽';input.min='0.01';input.step='0.01';input.required=true;
     section.append(input);
     action('Предложить цену позиции',()=>{if(!input.reportValidity())return model;return call('bid',{revision:model.revision,pos,amount:input.value})});
    }
    area.append(section);
   });
   if(model.preview)area.insertAdjacentHTML('beforeend','<p class="small">Цены по позициям доступны продавцу с действующим предложением.</p>');
  }
  try{draw(await call('get'))}catch{area.textContent='Состав закупки сейчас недоступен.'}
 }
 window.lots153={sync,bind,show,read};
})();
