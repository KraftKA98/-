// Пока своего сервера нет — общие серверы STUN; когда он задан (TURN_URLS, TURN_SHARED_SECRET), в ответе только он (аудит, п. 190).
export const fallbackIce=[{urls:'stun:stun.cloudflare.com:3478'},{urls:'stun:stun.l.google.com:19302'}];
// Свой сервер отвечает и на запросы STUN — адрес тот же, без «?transport=» и пароля.
export const ownStun=urls=>[...new Set(urls.map(x=>x.replace(/^turn/,'stun').replace(/\?.*$/,'')))];
export async function makeIceConfig(userId,urlsJson,sharedSecret,now=Date.now()){
 if(!urlsJson&&!sharedSecret)return {iceServers:fallbackIce,relay:false,ttl:7500};
 if(!urlsJson||!sharedSecret)throw Error('Incomplete TURN configuration');
 const urls=JSON.parse(urlsJson);if(!Array.isArray(urls)||!urls.length||urls.length>5||urls.some(x=>typeof x!=='string'||!/^turns?:[^\s/@]+(?::\d+)?(?:\?transport=(?:tcp|udp))?$/.test(x)))throw Error('Invalid TURN URLs');
 const username=String(Math.floor(now/1000)+7500)+':'+userId;
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(sharedSecret),{name:'HMAC',hash:'SHA-1'},false,['sign']);
 const signature=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(username)));
 const credential=btoa(String.fromCharCode(...signature));
 return {iceServers:[{urls:ownStun(urls)},{urls,username,credential}],relay:true,ttl:7500};
}
