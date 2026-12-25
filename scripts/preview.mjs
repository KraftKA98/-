// Build-time renderer. No external image or font references in SVG.
import sharp from 'sharp';
import {readFileSync} from 'node:fs';
const logo=readFileSync(new URL('../icon/logo.svg',import.meta.url),'utf8');
// Новый аудит, п. 565: в SVG попадают только знаки, допустимые в XML 1.0. Раньше U+FFFE в названии желания ронял рисование обложки.
const escape=s=>String(s).replace(/[^\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]|[<>]/gu,' ').replaceAll('&','&amp;');
export async function cover({title,subtitle,price,kind,url}){
 let image;
 if(url)try{
   const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(6000)});
   if(res.ok&&Number(res.headers.get('content-length'))<=10_485_760){
     const data=Buffer.from(await res.arrayBuffer());
     if(data.length<=10_485_760 && ['jpeg','png','webp'].includes((await sharp(data).metadata()).format))
       image=await sharp(data,{limitInputPixels:60000000}).rotate().resize(380,470).png().toBuffer();
   }
 }catch{/* Public photo unavailable. Keep the typography. */}
 const lines=[];let rest=String(title).trim();
 for(let i=0;i<3&&rest;i++){
   let line=rest.length>19?rest.slice(0,19).replace(/\s+\S*$/,''):rest;
   if(!line)line=rest.slice(0,19);
   lines.push(line);rest=rest.slice(line.length).trim();
 }
 if(rest)lines[2]+='…';
 const label=(x,y,size,value,color='#142F26')=>`<text x="${x}" y="${y}" font-family="DejaVu Sans" font-size="${size}" font-weight="bold" fill="${color}">${escape(value)}</text>`;
 const svg=`<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg"><rect width="1200" height="630" fill="#F7F7F2"/><circle cx="960" cy="295" r="310" fill="#EAF0E7"/><circle cx="1000" cy="285" r="119" fill="#23483A"/><circle cx="1000" cy="285" r="35" fill="#C59C56"/>${logo.replace('<svg ','<svg x="62" y="53" width="245" height="58" ')}${label(64,186,26,kind,'#58675E')}${lines.map((s,i)=>label(60,265+i*70,51,s)).join('')}${label(64,502,43,price,'#23483A')}${label(64,565,25,String(subtitle).slice(0,41),'#58675E')}</svg>`;
 return sharp(Buffer.from(svg)).composite(image?[{input:image,left:765,top:75}]:[]).png().toBuffer();
}
