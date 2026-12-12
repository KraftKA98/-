import assert from 'node:assert/strict';
import {LocalSpeechClient,decodeVoice} from '../../stt/client-v135.js';
let passed=0;
const check=(name,ok)=>{assert(ok,name);passed++;console.log('ok '+name)};
const timers=new Map();let serial=0;
const nativeSet=globalThis.setTimeout,nativeClear=globalThis.clearTimeout;
globalThis.setTimeout=(callback,ms)=>{const id=++serial;timers.set(id,{callback,ms});return id};
globalThis.clearTimeout=id=>timers.delete(id);
let workers=[];
class WorkerFixture {
 constructor(){workers.push(this);this.terminated=false}
 postMessage(data,transfer){this.sent=data;this.transfer=transfer}
 terminate(){this.terminated=true}
 emit(data){this.onmessage({data:{id:this.sent.id,...data}})}
}
globalThis.Worker=WorkerFixture;
try{
 const client=new LocalSpeechClient();let progress=0;
 let job=client.transcribe(new Float32Array(16000),()=>progress++),worker=workers.at(-1);
 check('audio is transferred to worker without a second copy',worker.transfer.length===1&&worker.transfer[0]===worker.sent.samples.buffer);
 worker.emit({type:'progress',id:999});check('unrelated worker response ignored',progress===0);
 worker.emit({type:'progress',phase:'recognize'});check('progress delivered',progress===1);
 worker.emit({type:'done',text:'Тест'});check('result delivered',await job==='Тест');
 job=client.transcribe(new Float32Array(16000),()=>{});const failure=job.catch(e=>e.code);client.stop();
 check('cancel terminates inference and rejects pending job',worker.terminated&&await failure==='cancelled');
 job=client.transcribe(new Float32Array(16000),()=>{});worker=workers.at(-1);const timeout=job.catch(e=>e.code);
 const limit=[...timers.values()].find(t=>t.ms===600000);assert(limit);limit.callback();
 check('timeout is reported separately from manual cancel',await timeout==='timeout'&&worker.terminated);
 job=client.transcribe(new Float32Array(16000),()=>{});worker=workers.at(-1);const runtime=job.catch(e=>e.message);worker.onerror();
 check('failed model can be retried',await runtime==='model_unavailable'&&worker.terminated);
 let duration=1;
 globalThis.OfflineAudioContext=class{
  async decodeAudioData(){return{duration,sampleRate:16000,length:3,numberOfChannels:2,getChannelData:c=>c===0?new Float32Array([1,0,-1]):new Float32Array([0,1,0])}}
 };
 const mono=await decodeVoice(new ArrayBuffer(1));check('stereo is mixed to mono',Array.from(mono).join(',')==='0.5,0.5,-0.5');
 duration=182;let code;try{await decodeVoice(new ArrayBuffer(1))}catch(e){code=e.code}
 check('overlong decoded recordings rejected',code==='duration');
 console.log(`Passed ${passed} speech-client checks`);
}finally{globalThis.setTimeout=nativeSet;globalThis.clearTimeout=nativeClear}
