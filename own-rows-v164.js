/* ГИММИ 164.3.118: запасная загрузка своих данных. Файл по требованию — нужен, только когда снимок
   gimmi_account_snapshot не пришёл или в нём ровно предел отзывов (gimmiCore.lazy из refreshAll). */
(() => {
  'use strict';
  /* Аудит 164.3.117, п. 783: запасная загрузка просит только своё — условием в самом запросе, а не одной защитой строк.
     Иначе у модератора приходит вся база, а у остальных сервер зря перебирает чужие строки. Предложения и фото
     к чужим желаниям — по автору, к своим — по списку желаний, частями по 100. Запрещает чужое по-прежнему RLS. */
  function rows(uid = user.id) {
    const pages = gimmiCore.pages,
      byParts = async (ids, make) => {
        const data = [];
        for (let i = 0; i < ids.length; i += 100) {
          const part = await pages(() => make(ids.slice(i, i + 100)));
          if (part.error) return part;
          data.push(...part.data);
        }
        return { data, error: null };
      },
      offer = () => db.from('offers').select('id,request_id,seller_id,price,description,created_at,valid_until').order('created_at', { ascending: false }).order('id'),
      mine = q => q.or(`buyer_id.eq.${uid},seller_id.eq.${uid}`),
      offersOwn = (async () => {
        const [sent, wishes] = await Promise.all([
          pages(() => offer().eq('seller_id', uid)),
          pages(() => db.from('requests').select('id').eq('buyer_id', uid).order('id'))
        ]);
        if (sent.error || wishes.error) return sent.error ? sent : wishes;
        const got = await byParts(wishes.data.map(r => r.id), ids => offer().in('request_id', ids));
        if (got.error) return got;
        return { data: [...sent.data, ...got.data].sort((a, b) => b.created_at.localeCompare(a.created_at)), error: null };
      })();
    return [
      offersOwn,
      offersOwn.then(rows => rows.error ? rows : byParts(rows.data.map(o => o.id), ids =>
        db.from('offer_images').select('id,offer_id,path,created_at').in('offer_id', ids).order('created_at').order('id'))),
      pages(() => mine(db.from('deals').select('id,request_id,offer_id,buyer_id,seller_id,status,selected_at,completed_at,quantity,offer_price,offer_description')).order('selected_at', { ascending: false }).order('id')),
      reviews(uid)
    ];
  }
  /* п. 747: отзывы, где человек — автор или продавец, все до одного. «Последние 500 на сайте» однажды не вмещали бы свой отзыв,
     и сайт просил бы оставить его второй раз. */
  function reviews(uid = user.id) {
    return gimmiCore.pages(() => db.from('seller_reviews').select('id,deal_id,buyer_id,seller_id,rating,comment,created_at')
      .or(`buyer_id.eq.${uid},seller_id.eq.${uid}`).order('created_at', { ascending: false }).order('id'));
  }
  window.gimmiOwnRows = { rows, reviews };
})();
