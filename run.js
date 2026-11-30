const Q=require('./engine.js'),T=require('./tests.js');
let fails=[];
function run(list,mode){return list.map(c=>{const r=Q.analyze(c.text,{mode});const ok=(c.label==='fraud')===r.alarm;if(!ok)fails.push([c.label,r.score,c.text,r.hits.map(h=>h.feature+'+'+h.weight).join(' ')]);return {c,r}})}
const calls=run(T.CALLS,'call'),sms=run(T.SMS,'sms');
const cnt=(a,f)=>a.filter(f).length;
const bn=calls.filter(x=>x.c.set==='bio_new');
console.log('bio fraud→high',cnt(bn,x=>x.c.label==='fraud'&&x.r.alarm),'/',cnt(bn,x=>x.c.label==='fraud'));
console.log('bio normal→FA',cnt(bn,x=>x.c.label==='normal'&&x.r.alarm),'/',cnt(bn,x=>x.c.label==='normal'));
console.log('all fraud',cnt(calls,x=>x.c.label==='fraud'&&x.r.alarm),'/',cnt(calls,x=>x.c.label==='fraud'));
console.log('all normal FA',cnt(calls,x=>x.c.label==='normal'&&x.r.alarm),'/',cnt(calls,x=>x.c.label==='normal'));
console.log('sms fake',cnt(sms,x=>x.c.label==='fraud'&&x.r.alarm),'/16; sms FA',cnt(sms,x=>x.c.label==='normal'&&x.r.alarm));
fails.forEach(f=>console.log('FAIL',JSON.stringify(f)));
const ex=Q.analyze('Включите видеозвонок и покажите лицо в камеру. Никому об этом не говорите.');console.log(ex.score,ex.hits.map(h=>h.feature));
const ex2=Q.analyze('Бейнеқоңырауды қосып, бетіңізді камераға көрсетіңіз. Бұл туралы ешкімге айтпаңыз.');console.log(ex2.score,ex2.hits.map(h=>h.feature));
console.log(JSON.stringify(Q.analyze('Мама, включи видеозвонок, покажу тебе внуков.').notes));
