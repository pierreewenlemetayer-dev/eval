import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as E from "../syntaxe/engine.js";
import * as S from "./syntaxe-eval.js";
const index=JSON.parse(readFileSync(new URL("../syntaxe/data/index.json",import.meta.url)));
const corpus={phrases:index.fichiers.flatMap(f=>JSON.parse(readFileSync(new URL("../syntaxe/data/"+f,import.meta.url)))),natures:index.natures,fonctions:index.fonctions};
const one=p=>{const s=S.createSession(corpus,5,0);s.phrases=[p];s.max=E.maxScores([p]);return s};
const reload=s=>JSON.parse(JSON.stringify(s));
function perfect(s,reverse=false){
  while(!s.finished){
    const p=s.phrases[s.index],l=E.linkWords(p);
    for(const v of p.verbes_conjugues)assert.ok(S.toggle(s,v.mots.at(-1)));
    assert.ok(S.advance(s));assert.equal(s.corrected,true);
    s=reload(s);assert.ok(S.advance(s));assert.equal(s.phase,"link");
    assert.equal(S.canAdvance(s),false);
    if(l.length)assert.ok(S.toggle(s,l.at(-1)));else assert.ok(S.toggleNone(s));
    assert.ok(S.advance(s));s=reload(s);assert.ok(S.advance(s));
    const ps=reverse?[...p.propositions].reverse():p.propositions;
    for(const i of E.boundaryPairs(p,ps[0])[0])assert.ok(S.toggle(s,i));
    assert.ok(S.advance(s));s=reload(s);assert.equal(s.phase,"bound2");
    for(const i of s.firstBounds)assert.equal(S.toggle(s,i),false);
    for(const i of E.boundaryPairs(p,ps[1])[0])assert.ok(S.toggle(s,i));
    assert.ok(S.advance(s));assert.equal(s.bounds.score,2,p.id);
    assert.ok(S.advance(s));assert.equal(s.phase,"nature1");
    assert.equal(S.canAdvance(s),false);
    assert.ok(S.choose(s,ps[0].nature));assert.ok(S.advance(s));
    assert.ok(S.choose(s,ps[1].nature));assert.ok(S.advance(s));s=reload(s);
    assert.ok(S.advance(s));
    const sub=p.propositions.find(x=>x.fonction);
    if(sub){assert.equal(s.phase,"function");assert.ok(S.choose(s,sub.fonction));assert.ok(S.advance(s));s=reload(s);assert.ok(S.advance(s))}
  }
  assert.deepEqual(s.scores,s.max);
  return s
}
test("les cinq passes, les deux ordres et les reprises JSON sur l'ensemble des 500 phrases",()=>{
  for(const p of corpus.phrases)for(const rev of [false,true])assert.equal(S.weightedScore(perfect(one(p),rev)).points,1,p.id);
});
test("tirages, niveaux et scores ramenés sur 5, 10, 20",()=>{
  for(const n of [5,10,20])for(const level of [0,1,2,3]){
    for(let i=0;i<20;i++){
      const s=S.createSession(corpus,n,level);
      assert.equal(s.phrases.length,n);assert.equal(new Set(s.phrases.map(p=>p.id)).size,n);
      if(level)assert.ok(s.phrases.every(p=>p.niveau===level));
      else {const counts=[1,2,3].map(l=>s.phrases.filter(p=>p.niveau===l).length);assert.ok(Math.max(...counts)-Math.min(...counts)<=1)}
    }
    const s=perfect(S.createSession(corpus,n,level));
    assert.deepEqual(S.weightedScore(s),{points:n,total:n});
    assert.equal(S.rawScore(s).total,n*6.8);
    s.scores.verbs-=0.5;
    assert.equal(S.weightedScore(s).points,(n*6.8-0.5)/(n*6.8)*n);
  }
});
test("sélections erronées, locutions, verrous, non cumul de points",()=>{
  const p=corpus.phrases.find(p=>E.linkWords(p).length>1&&p.verbes_conjugues.some(v=>v.mots.length>1));
  assert.ok(p);
  const s=one(p),l=E.linkWords(p),v=p.verbes_conjugues.find(v=>v.mots.length>1);
  S.toggle(s,v.mots[0]);S.toggle(s,v.mots.at(-1));assert.equal(s.selection.length,0);
  S.toggle(s,v.mots.at(-1));S.advance(s);assert.equal(s.scores.verbs,.5);
  S.advance(s);assert.equal(s.scores.verbs,.5);
  S.toggle(s,v.mots[0]);S.toggle(s,v.mots.at(-1));assert.equal(s.selection.length,2);
  S.toggle(s,l.at(-1));assert.equal(s.selection.length,3);
  S.advance(s);assert.equal(s.scores.links,0);S.advance(s);
  for(const pr of p.propositions)for(const i of E.boundaryPairs(p,pr)[0])S.toggle(s,i);
  S.advance(s);for(const i of s.firstBounds)assert.equal(S.toggle(s,i),false);
  S.advance(s);assert.equal(s.scores.bounds,0);
  assert.equal(s.scores.verbs,.5);
});
test("chargement du corpus partagé et absence de données périmées",async()=>{
  const old=global.fetch;
  global.fetch=async(path,opts)=>{assert.equal(opts.cache,"no-store");return {ok:true,json:async()=>JSON.parse(readFileSync(new URL(path,import.meta.url)))}};
  try{const c=await S.loadCorpus();assert.equal(c.phrases.length,500);assert.deepEqual(c.natures,index.natures)}finally{global.fetch=old}
});
