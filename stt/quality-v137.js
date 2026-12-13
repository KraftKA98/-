// Conservative local preflight. This is a signal check, not a guarantee of speech accuracy.
export function assessSpeech(samples) {
  if (!(samples instanceof Float32Array) || samples.length < 1600) return { speech:false, reason:'silent' };
  let peak=0,totalEnergy=0,frames=0,voiced=0,noisy=0;
  // Measure the whole clip: a short word between sampled analysis frames must not disappear.
  for(let i=0;i<samples.length;i++){const v=samples[i];if(!Number.isFinite(v))return {speech:false,reason:'invalid'};peak=Math.max(peak,Math.abs(v));totalEnergy+=v*v;}
  const step=Math.max(640,Math.ceil(samples.length/1500/640)*640);
  for(let start=0;start+640<=samples.length;start+=step){
    let sum=0,cross=0;
    for(let i=0;i<640;i++){const v=samples[start+i];if(!Number.isFinite(v))return {speech:false,reason:'invalid'};peak=Math.max(peak,Math.abs(v));sum+=v*v;if(i&&v*samples[start+i-1]<0)cross++;}
    const rms=Math.sqrt(sum/640);
    if(rms<0.00005)continue;
    frames++;let best=0;
    // At 8 kHz, periodic voice has correlation in roughly the 60–400 Hz range.
    for(let lag=20;lag<=132;lag+=4){let a=0,b=0,c=0;for(let i=0;i<160;i++){const x=samples[start+i*2],y=samples[start+(i+lag)*2];a+=x*y;b+=x*x;c+=y*y;}best=Math.max(best,a/Math.sqrt(b*c+1e-24));}
    if(best>0.4)voiced++;
    if(cross/640>0.32&&best<0.4)noisy++;
  }
  if(peak<0.00005||Math.sqrt(totalEnergy/samples.length)<0.00002)return {speech:false,reason:'silent'};
  if(frames>=3&&voiced===0&&noisy/frames>0.9)return {speech:false,reason:'noise'};
  return {speech:true,reason:'signal',peak};
}
