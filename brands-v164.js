/* Справочник марок (аудит 164.3.136, PERF-005). Названия — около 40 КБ — нужны в поле «Бренд / марка», поиске по марке и формах, поэтому
   загружаются вместе с кодом окон (late-v164.js): brands-data, product-catalog, car-brands, product-brands, model-keys-v138 и
   brand-book-v164.js, который собирает их вместе. Здесь — пустые таблицы и то, что нужно на старте. Пока справочника нет, марка
   показывается буквами, а canonicalBrand возвращает название как есть; brandsReadyV164() — справочник на месте. */
const categoryBrands = {}, subcategoryBrands = {}, brandAliases = {}, carBrandByName = new Map(), productBrandByName = new Map(), canonicalBrandIndex = new Map();
const brandsReadyV164 = () => canonicalBrandIndex.size > 0;
const loadBrandsV164 = () => (brandsReadyV164() ? Promise.resolve(true) : gimmiLate.load());
function brandsForCategory(category) {
  if (subcategoryBrands[category]) return [...new Set(subcategoryBrands[category])];
  const group = categoryGroup(category)?.[1];
  if (group === 'Услуги')
    return [
      ...new Set([...categoryBrands['Бытовая техника'], ...categoryBrands['Компьютеры'], ...categoryBrands['Авто']])
    ];
  if (group) return [...new Set(categoryBrands[group] || [])];
  return [...new Set(Object.values(categoryBrands).flat())];
}
function categoryHasBrand(category) {
  const group = categoryGroup(category)?.[1];
  return (
    !!group &&
    !['Недвижимость', 'Работа', 'Путешествия', 'Цветы и подарки'].includes(group) &&
    !(
      group === 'Животные' &&
      [
        'Собаки',
        'Кошки',
        'Птицы',
        'Другие питомцы',
        'Грызуны и кролики',
        'Рептилии и амфибии',
        'Сельскохозяйственные животные',
        'Лошади'
      ].includes(category)
    )
  );
}
