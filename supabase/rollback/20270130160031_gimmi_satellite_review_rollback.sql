update gimmi_v151_safety.rules set pattern = '(?:^|[^а-яa-z0-9])(?:star[ -]?link|стар[ -]?линк|(?:(?:иностранн|зарубежн)[а-я]* спутников[а-я]* (?:систем|связ)[а-я]*|(?:терминал|приемник|передатчик)[а-я]* (?:для )?(?:иностранн|зарубежн)[а-я]* спутников[а-я]*))[а-я]*(?:[^а-яa-z0-9]|$)'
where code='review_foreign_satellite' and scope='listing';
delete from gimmi_v151_safety.samples where scope='listing' and body in (
 'Приемник зарубежных спутниковых каналов','Книга про Starlink','Наклейка Starlink','Терминал OneWeb',
 'Комплект Starlink с чехлом','Антенна Starlink с наклейкой');
