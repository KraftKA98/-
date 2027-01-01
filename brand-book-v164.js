/* Справочник марок (аудит 164.3.136, PERF-005): собирает таблицы из brands-data, product-catalog, car-brands, product-brands и
   model-keys-v138 в одно целое. Выполняется один раз, в начале кода окон (windows в build.mjs); раньше это происходило на старте. */
for (const record of carBrandDirectory) carBrandByName.set(record.name, record);
categoryBrands['Авто'] = [...new Set([...categoryBrands['Авто'], ...carBrandByName.keys()])];
const commercialOrMotorcycleMakes = new Set([
  'BeiBen',
  'Berliet',
  'BharatBenz',
  'Brammo',
  'CAMC',
  'DAF',
  'DINA',
  'Eicher',
  'ERF',
  'FAW Jiefang',
  'Foden',
  'Freightliner',
  'Golden Dragon',
  'Higer',
  'Hino',
  'Hongyan',
  'IC Bus',
  'IH',
  'International',
  'Irizar',
  'Jawa',
  'КАМАЗ',
  'Kenworth',
  'King Long',
  'KTM',
  'Leyland',
  'Mack',
  'MAN',
  'МАЗ',
  'Navistar',
  'Nikola',
  'Paccar',
  'Pegaso',
  'Peterbilt',
  'Polaris',
  'Scania',
  'Setra',
  'Shacman',
  'Sinotruk',
  'Sisu',
  'Sterling',
  'UD',
  'Western Star',
  'Workhorse',
  'Yutong',
  'Zhongtong'
]);
subcategoryBrands['Легковые автомобили'] = [
  ...new Set([...carBrandByName.keys(), 'Москвич', 'Aurus', 'Belgee', 'Tank', 'Voyah', 'Evolute', 'Sollers'])
].filter(name => !commercialOrMotorcycleMakes.has(name));
subcategoryBrands['Аренда транспорта'] = subcategoryBrands['Легковые автомобили'];
Object.assign(brandAliases, {
  Acura: ['Акура'],
  'Alfa Romeo': ['Альфа Ромео'],
  Alpina: ['Альпина'],
  Alpine: ['Альпин'],
  'Aston Martin': ['Астон Мартин'],
  Audi: ['Ауди'],
  Bentley: ['Бентли'],
  Bugatti: ['Бугатти'],
  Buick: ['Бьюик'],
  BYD: ['Бид', 'Би Вай Ди'],
  Cadillac: ['Кадиллак'],
  Chevrolet: ['Шевроле'],
  Chrysler: ['Крайслер'],
  Citroën: ['Citroen', 'Ситроен'],
  Cupra: ['Купра'],
  Dacia: ['Дачия'],
  Daewoo: ['Дэу', 'Деу'],
  Daihatsu: ['Дайхатсу'],
  Datsun: ['Датсун'],
  Dodge: ['Додж'],
  Dongfeng: ['Донгфенг', 'Дунфэн'],
  EXEED: ['Exeed', 'Эксид'],
  FAW: ['ФАВ'],
  Ferrari: ['Феррари'],
  Fiat: ['Фиат'],
  Ford: ['Форд'],
  Foton: ['Фотон'],
  GAC: ['GAC Group', 'ГАК'],
  Genesis: ['Генезис'],
  'Great Wall': ['Грейт Волл'],
  Honda: ['Хонда'],
  Hongqi: ['Хончи'],
  Hummer: ['Хаммер'],
  Infiniti: ['Инфинити'],
  Isuzu: ['Исузу'],
  JAC: ['Джак'],
  Jaguar: ['Ягуар'],
  Jeep: ['Джип'],
  Jetour: ['Джетур'],
  Jetta: ['Джетта'],
  JAECOO: ['Jaecoo', 'Джейку'],
  Lamborghini: ['Ламборгини'],
  'Land Rover': ['Ленд Ровер', 'Лэнд Ровер'],
  Lexus: ['Лексус'],
  'Li Auto': ['Lixiang', 'Лисян', 'Ли Сян'],
  Lifan: ['Лифан'],
  Lincoln: ['Линкольн'],
  Lotus: ['Лотус'],
  'Lynk & Co': ['Линк энд Ко'],
  Maserati: ['Мазерати'],
  Mazda: ['Мазда'],
  McLaren: ['Макларен'],
  MINI: ['Mini', 'Мини'],
  Mitsubishi: ['Митсубиси', 'Мицубиси'],
  Nissan: ['Ниссан'],
  OMODA: ['Omoda', 'Омода'],
  Opel: ['Опель'],
  Peugeot: ['Пежо'],
  Porsche: ['Порше'],
  'Rolls-Royce': ['Роллс-Ройс', 'Роллс Ройс'],
  SEAT: ['Seat', 'Сеат'],
  Smart: ['Смарт'],
  SsangYong: ['Ссангйонг', 'Санг Енг'],
  Subaru: ['Субару'],
  Suzuki: ['Сузуки'],
  Tesla: ['Тесла'],
  Volvo: ['Вольво'],
  Wey: ['WEY', 'Вей'],
  XPeng: ['XPENG', 'Сяопэн'],
  Zeekr: ['Зикр', 'Зикер'],
  ГАЗ: ['GAZ'],
  УАЗ: ['UAZ'],
  КАМАЗ: ['Kamaz'],
  МАЗ: ['MAZ'],
  ЗАЗ: ['ZAZ'],
  BAIC: ['BAIC Motor', 'БАИК'],
  AITO: ['Аито'],
  Avatr: ['Аватр'],
  KGM: ['КГМ'],
  GMC: ['Джи Эм Си']
});
for (const record of productBrandDirectory) productBrandByName.set(record.name, record);
categoryBrands['Другое']=[...new Set(Object.entries(categoryBrands).filter(([group])=>!['Авто','Услуги','Другое'].includes(group)).flatMap(([,brands])=>brands))];
categoryBrands['Авто'] = [...new Set([...categoryBrands['Авто'], ...carMakesV138])];
subcategoryBrands['Легковые автомобили'] = [
  ...new Set([
    ...subcategoryBrands['Легковые автомобили'],
    ...carMakesV138.filter(brand => !commercialOrMotorcycleMakes.has(brand))
  ])
];
subcategoryBrands['Аренда транспорта'] = subcategoryBrands['Легковые автомобили'];
subcategoryBrands['Телефоны и аксессуары'] = [
  ...new Set([...subcategoryBrands['Телефоны и аксессуары'], ...phoneMakesV138])
];
categoryBrands['Электроника'] = [...new Set([...categoryBrands['Электроника'], ...phoneMakesV138])];
for (const brand of phoneMakesV138) {
  const record = productBrandByName.get(brand);
  if (record && !record.groups.includes('Электроника')) record.groups.push('Электроника');
}
for (const brand of brandsForCategory('')) canonicalBrandIndex.set(directoryNormalize(brand), brand);
for (const [brand, aliases] of Object.entries(brandAliases))
  for (const alias of [brand, ...aliases]) canonicalBrandIndex.set(directoryNormalize(alias), brand);
/* Марки, показанные буквами до загрузки, получают значок; поиск с маркой — другие её написания. */
document.querySelectorAll('[data-brand-wait]').forEach(el => { el.outerHTML = brandBadge(el.dataset.brandWait, el.dataset.category); });
if (typeof filterStateV54 === 'function')
  for (const [page, draw] of [['home', renderHomeFeed], ['catalog', renderCatalog]]) {
    const filter = mode === page && filterStateV54(page);
    if (filter && (filter.query || filter.brand)) queueMicrotask(draw);
  }
