const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/app.js','utf8');
const body=source.slice(0,source.indexOf("document.addEventListener('keydown'"));
function context(){
 const nodes=new Map();
 const make=()=>({innerHTML:'',onclick:null});
 const get=id=>{if(!nodes.has(id))nodes.set(id,make());return nodes.get(id)};
 const c=vm.createContext({document:{getElementById:get},localStorage:{setItem(){},removeItem(){}},console});
 vm.runInContext(body+'\nglobalThis.testAPI={stagesFor,nextAfter,stageNumber,syntaxScore,results,stageEnd,setSession:s=>S=s};',c);
 return {api:c.testAPI,root:get('app')};
}
test('les 31 sélections possibles, ordre et étapes suivantes ; anciennes sessions conservées',()=>{
 const {api}=context(),keys=['conj','nat','func','syn','rec'];
 for(let mask=1;mask<32;mask++){
  const enabled=Object.fromEntries(keys.map((k,i)=>[k,!!(mask&(1<<i))])),c={enabled};
  const expect=keys.filter(k=>enabled[k]);
  api.setSession({c});
  assert.equal(JSON.stringify(api.stagesFor(c)),JSON.stringify(expect));
  for(let i=0;i<expect.length;i++){
   assert.equal(api.stageNumber(expect[i]),(i+1)+'/'+expect.length);
   const next=expect[i+1];assert.equal(api.nextAfter(expect[i]),next==='rec'?'reading':next||'results');
  }
 }
 for(const c of [{enabled:{conj:true,nat:true,func:true,rec:true}},{}]){
  api.setSession({c});
  assert(!api.stagesFor(c).includes('syn'));assert.equal(api.nextAfter('nat'),c.enabled?'func':'reading')
 }
});
test('bilan imprimable et note globale : pondération exacte et ordre des sections',()=>{
 const {api,root}=context();
 const c={name:'Élève test',className:'5e',enabled:{conj:true,nat:true,func:true,syn:true,rec:true},conjType:'qcm',conjCorrection:'end',synLevel:0,recCorrection:'end',keep:true};
 const syn={phrases:Array(10).fill({}),scores:{verbs:9,links:8,bounds:15,natures:16,functions:6},max:{verbs:10,links:10,bounds:20,natures:20,functions:8}};
 const correct=Array(10).fill({correct:true});
 api.setSession({c,created:'2026-12-24',conj:correct,nat:correct,func:correct,syn,rec:{numero:1,titre:'Récit',etoiles:5,answers:Array(10).fill(0),qcm:Array(10).fill({reponse:0})}});
 const r=api.syntaxScore(syn);
 assert.equal(r.points,54/68*10);assert.equal(r.total,10);
 api.results();
 assert.match(root.innerHTML,/Analyse des propositions grammaticales<\/td><td>7,94 \/ 10/);
 assert.match(root.innerHTML,/47,94 \/ 50/);assert.match(root.innerHTML,/19 \/ 20/);
 assert(root.innerHTML.indexOf('Analyse des propositions grammaticales</td>')<root.innerHTML.indexOf('Compréhension de l’écrit</td>'));
 api.stageEnd('syn');assert.match(root.innerHTML,/54 \/ 68 points, ramené sur 10/);assert.match(root.innerHTML,/Passer à l’étape suivante/);
 // Une évaluation avec Syntaxe seul se termine correctement.
 c.enabled={conj:false,nat:false,func:false,syn:true,rec:false};
 api.stageEnd('syn');assert.match(root.innerHTML,/Voir les résultats/);
 api.results();assert.match(root.innerHTML,/16 \/ 20/);
});
