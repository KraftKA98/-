import assert from 'node:assert/strict';
import { assessSpeech } from '../../stt/quality-v137.js';
const samples=new Float32Array(16000*3);
assert.equal(assessSpeech(samples).speech,false);
let state=812;for(let i=0;i<samples.length;i++){state=(1664525*state+1013904223)>>>0;samples[i]=(state/2**32-.5)*.4;}
assert.equal(assessSpeech(samples).reason,'noise');
// A quiet periodic signal is retained for recognition, not mistaken for silence.
for(let i=0;i<samples.length;i++)samples[i]=.001*Math.sin(i*2*Math.PI*180/16000)*(.6+.4*Math.sin(i/1200));
assert.equal(assessSpeech(samples).speech,true);
samples[0]=NaN;assert.equal(assessSpeech(samples).speech,false);
const sparse=new Float32Array(16000*180);for(let i=1000;i<1400;i++)sparse[i]=.01*Math.sin(i*2*Math.PI*180/16000);
assert.equal(assessSpeech(sparse).speech,true);
console.log('PASS silence, stationary white noise, quiet periodic signal, invalid audio, sparse signal in long clip');
