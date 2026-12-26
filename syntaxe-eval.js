/** Intégration de Syntaxe dans Eval. Règles et corpus partagés avec le site de référence. */
import * as E from "../syntaxe/engine.js?v=20261224-eval";
export const LEVELS=["Aléatoire","Facile","Intermédiaire","Difficile"];
const BASE="../syntaxe/data/";
const sum=o=>Object.values(o).reduce((a,b)=>a+b,0);
export async function loadCorpus(){
  const json=async path=>{const r=await fetch(BASE+path,{cache:"no-store"});if(!r.ok)throw Error("Corpus de Syntaxe indisponible");return r.json()};
  const meta=await json("index.json");
  if(meta.version_schema!==1||!Array.isArray(meta.fichiers)||!meta.natures||!meta.fonctions)throw Error("Corpus de Syntaxe incompatible");
  const phrases=(await Promise.all(meta.fichiers.map(json))).flat();
  if(phrases.length!==500||new Set(phrases.map(p=>p.id)).size!==500||phrases.some(p=>!Array.isArray(p.tokens)||p.verbes_conjugues?.length!==2||p.propositions?.length!==2))throw Error("Corpus de Syntaxe incomplet");
  return {phrases,natures:meta.natures,fonctions:meta.fonctions};
}
function fresh(s){
  Object.assign(s,{phase:"verb",corrected:false,selection:[],none:false,firstBounds:[],secondBounds:[],bounds:null,natureAnswers:{},choice:null});
}
export function createSession(corpus,count,level){
  const phrases=E.draw(corpus.phrases,count,level);
  const s={phrases,index:0,scores:Object.fromEntries(E.SKILLS.map(([key])=>[key,0])),max:E.maxScores(phrases),labels:corpus.natures,functions:corpus.fonctions,finished:false};
  fresh(s);return s;
}
export function rawScore(s){return {points:sum(s.scores),total:sum(s.max)}}
export function weightedScore(s){
  const {points,total}=rawScore(s);
  return {points:total?points/total*s.phrases.length:0,total:s.phrases.length};
}
export function scoreText(n){return n.toLocaleString("fr-FR",{maximumFractionDigits:2})}
const current=s=>s.phrases[s.index];
const propById=(s,id)=>current(s).propositions.find(p=>p.id===id);
const toSet=a=>new Set(a);
function setPhase(s,phase){Object.assign(s,{phase,corrected:false,selection:[],none:false,choice:null})}
function nextPhrase(s){
  s.index++;
  if(s.index>=s.phrases.length){s.finished=true;return}
  fresh(s);
}
export function toggle(s,i){
  if(s.finished||s.corrected||!["verb","link","bound1","bound2"].includes(s.phase))return false;
  const p=current(s);
  if(!p.tokens.find(t=>t.id===i)?.cliquable)return false;
  if(s.phase==="bound2"&&E.isSecondBoundaryLocked(p,toSet(s.firstBounds),i))return false;
  i=E.anchor(p,i,s.phase);
  const selected=toSet(s.selection);selected.has(i)?selected.delete(i):selected.add(i);
  s.selection=[...selected];if(s.phase==="link")s.none=false;return true;
}
export function toggleNone(s){
  if(s.finished||s.corrected||s.phase!=="link")return false;
  s.none=!s.none;s.selection=[];return true;
}
export function choose(s,k){
  if(s.finished||s.corrected)return false;
  if(["nature1","nature2"].includes(s.phase)&&E.NATURES.includes(k)||s.phase==="function"&&E.FUNCTIONS.includes(k)){s.choice=k;return true}
  return false;
}
export function canAdvance(s){
  return !s.finished&&(s.corrected||!(s.phase==="link"&&!s.selection.length&&!s.none)&&(!["nature1","nature2","function"].includes(s.phase)||!!s.choice));
}
/** Une seule transition par clic ; le score est ajouté une seule fois. L'état est entièrement sérialisable. */
export function advance(s){
  if(!canAdvance(s))return false;
  const p=current(s),ph=s.phase,selection=toSet(s.selection);
  if(s.corrected){
    if(ph==="verb")setPhase(s,"link");
    else if(ph==="link")setPhase(s,"bound1");
    else if(ph==="bound2")setPhase(s,"nature1");
    else if(ph==="nature2"){if(p.propositions.some(x=>x.fonction))setPhase(s,"function");else nextPhrase(s)}
    else if(ph==="function")nextPhrase(s);
    return true;
  }
  if(ph==="verb"){s.scores.verbs+=E.scoreVerbs(p,selection);s.corrected=true}
  else if(ph==="link"){s.scores.links+=E.scoreLinks(p,selection,s.none);s.corrected=true}
  else if(ph==="bound1"){s.firstBounds=[...s.selection];setPhase(s,"bound2")}
  else if(ph==="bound2"){
    s.secondBounds=[...s.selection];s.bounds=E.resolveBounds(p,toSet(s.firstBounds),toSet(s.secondBounds));
    s.scores.bounds+=s.bounds.score;s.corrected=true
  }else if(ph==="nature1"||ph==="nature2"){
    const id=s.bounds.order[ph==="nature1"?0:1];
    s.natureAnswers[id]=s.choice;s.scores.natures+=E.scoreNature(propById(s,id),s.choice);
    if(ph==="nature1")setPhase(s,"nature2");else s.corrected=true
  }else if(ph==="function"){
    s.scores.functions+=E.scoreFunction(p.propositions.find(x=>x.fonction),s.choice);s.corrected=true
  }else return false;
  return true;
}
const instructions={
  verb:"Cliquez sur le ou les verbes conjugués.",
  link:"Cliquez sur le ou les mots de liaison.",
  bound1:"Pour commencer, cliquez sur le premier et le dernier mot d’une seule proposition.",
  bound2:"Cliquez sur le premier et le dernier mot de la seconde proposition.",
  nature1:"Quelle est la nature de la proposition surlignée ?",
  nature2:"Quelle est la nature de la proposition surlignée ?",
  function:"Quelle est la fonction de cette proposition ?"
};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function choiceLabel(s,key,isFunction){return (isFunction?s.functions:s.labels)[key]}
function colorsFor(s,ids){
  const m=new Map();ids.forEach((id,j)=>propById(s,id).mots.forEach(i=>m.set(i,j===0?"turquoise":"pink")));return m;
}
function boundaryWordsFor(s,ids){
  const p=current(s),words=new Set();
  for(const id of ids){
    const prop=propById(s,id),first=prop.mots[0],last=prop.mots.at(-1);
    // Les bornes attendues gardent la couleur de sélection, y compris les groupes de liaison solidaires.
    for(const i of E.expanded(p,new Set([first,last]),"bound1"))if(prop.mots.includes(i))words.add(i);
  }
  return words;
}
/** Reproduit les sélections et marques du site Syntaxe, sans afficher de réponse avant validation. */
export function renderSentence(target,s,{interactive=false,verbMode="all",linkMode="all",turquoise=new Set(),pink=new Set(),good=new Set(),bad=new Set(),clauseColors=null,boundaryWords=null,onToggle=()=>{}}={}){
  const p=current(s),l=E.linkWords(p),selection=toSet(s.selection);
  const activeVerbs=p.verbes_conjugues.filter(v=>verbMode==="all"||(verbMode==="selected"&&selection.has(v.mots[0])));
  const solid=new Set(activeVerbs.flatMap(v=>v.mots)),dotted=new Set();
  for(const v of activeVerbs)for(let i=v.mots[0]+1;i<v.mots.at(-1);i++)if(!solid.has(i))dotted.add(i);
  if(verbMode==="selected")for(const i of selection)if(!solid.has(i))solid.add(i);
  const selectedLinks=linkMode==="selected"?E.expanded(p,selection,"link"):new Set();
  const framed=l.length>0&&(linkMode==="all"||selectedLinks.has(l[0]));
  const colorAt=i=>clauseColors?.get(i)??(turquoise.has(i)?"turquoise":pink.has(i)?"pink":"");
  const frag=document.createDocumentFragment();
  let group=null,chunk=null,previous=null;
  const parent=()=>group??frag;
  for(const t of p.tokens){
    const i=t.id;
    if(previous){
      const gap=p.phrase.slice(previous.fin,t.debut);
      if(gap){
        chunk=null;
        const space=document.createElement("span");space.className="space";space.textContent=gap;
        const a=colorAt(previous.id),b=colorAt(i);
        if(a&&a===b&&(clauseColors||(l.includes(previous.id)&&l.includes(i)))){
          space.classList.add(a);
          if(boundaryWords&&!(boundaryWords.has(previous.id)&&boundaryWords.has(i)&&l.includes(previous.id)&&l.includes(i)))space.classList.add("clause-interior");
        }
        if(good.has(previous.id)&&good.has(i))space.classList.add("good-mark");
        if(bad.has(previous.id)&&bad.has(i))space.classList.add("bad-mark");
        const bridge=activeVerbs.find(v=>v.mots[0]<=previous.id&&v.mots.at(-1)>=i);
        if(bridge)space.classList.add(solid.has(previous.id)&&solid.has(i)?"verbe-solid":"verbe-dotted");
        parent().append(space)
      }
    }
    if(framed&&i===l[0]){group=document.createElement("span");group.className="link-mark";frag.append(group);chunk=null}
    if(!chunk){chunk=document.createElement("span");chunk.className="chunk";parent().append(chunk)}
    const el=document.createElement("span");el.textContent=t.texte;el.className=t.cliquable?"token":"punct";
    if(t.cliquable){
      el.dataset.index=i;
      const c=colorAt(i);if(c){
        el.classList.add(c);
        if(boundaryWords&&!boundaryWords.has(i))el.classList.add("clause-interior");
      }
      if(solid.has(i))el.classList.add("verbe-solid");
      else if(dotted.has(i))el.classList.add("verbe-dotted");
      if(selectedLinks.has(i)&&!l.includes(i))el.classList.add("link-mark");
      if(good.has(i))el.classList.add("good-mark");
      if(bad.has(i))el.classList.add("bad-mark");
      const locked=interactive&&s.phase==="bound2"&&E.isSecondBoundaryLocked(p,toSet(s.firstBounds),i);
      if(locked){el.title="Déjà sélectionné au premier passage";el.setAttribute("aria-disabled","true")}
      if(interactive&&!locked){
        el.setAttribute("role","button");el.tabIndex=0;
        el.setAttribute("aria-pressed",String(selection.has(E.anchor(p,i,s.phase))));
        el.addEventListener("click",()=>onToggle(i,false));
        el.addEventListener("keydown",ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();onToggle(i,true)}})
      }
    }else if(dotted.has(i))el.classList.add("verbe-dotted");
    chunk.append(el);
    if(framed&&i===l.at(-1)){group=null;chunk=null}
    previous=t
  }
  if(previous&&previous.fin<p.phrase.length)frag.append(document.createTextNode(p.phrase.slice(previous.fin)));
  target.replaceChildren(frag)
}
function feedback(s){
  if(!s.corrected)return "";
  const p=current(s);
  if(s.phase==="verb")return E.scoreVerbs(p,toSet(s.selection))===1?"Bonne réponse !":"Les verbes conjugués sont surlignés en vert ; les mots incorrectement sélectionnés, en rouge.";
  if(s.phase==="link")return E.scoreLinks(p,toSet(s.selection),s.none)?"Bonne réponse !":p.introducteur?"Le mot de liaison est surligné en vert.":"Il n’y a aucun mot de liaison dans cette phrase.";
  if(s.phase==="bound2")return s.bounds.score===2?"Les deux propositions sont correctement délimitées !":s.bounds.score===1?"Une proposition est correctement délimitée.":"Incorrect. Observe la délimitation des deux propositions.";
  if(s.phase==="function")return s.choice===p.propositions.find(x=>x.fonction).fonction?"Bonne réponse !":"Réponse incorrecte. La bonne réponse est indiquée en vert.";
  return "";
}
export function skillsMarkup(s){
  return '<table class="result-table sx-skills"><thead><tr><th>Compétence</th><th>Résultat</th></tr></thead><tbody>'+E.SKILLS.map(([key,label])=>'<tr><td>'+esc(label)+'</td><td>'+(s.max[key]?scoreText(s.scores[key])+' / '+s.max[key]:'Non évaluée')+'</td></tr>').join('')+'</tbody></table>';
}
/** Vue intégrée dans le panneau d'Eval : chaque action est sauvegardée par l'appelant. */
export function render(root,s,stageNumber,save,done){
  if(s.finished){done();return}
  const p=current(s),ph=s.phase,c=s.corrected,selection=toSet(s.selection);
  const isFunction=ph==="function",isNature=ph==="nature1"||ph==="nature2";
  const choices=isFunction||isNature&&!c;
  const title=c&&ph==="nature2"?"Correction":c&&ph==="bound2"?"Ta réponse":instructions[ph];
  root.innerHTML='<div class="eval-syntaxe"><p class="progress">'+esc(stageNumber)+' · Analyse des propositions grammaticales · Phrase '+(s.index+1)+' / '+s.phrases.length+'</p><h2 class="sx-instruction" tabindex="-1">'+esc(title)+'</h2><div class="sx-work '+(choices?'with-choices':'')+'"><div class="sx-choices" id="sx-left"></div><div class="sx-sentence-area"><div class="sx-card"><div class="sentence" id="sx-sentence" aria-label="Phrase à analyser"></div><div id="sx-extra"></div></div><div class="sx-card sx-correction hidden" id="sx-correction"><p class="muted">Correction</p><div class="sentence" id="sx-correct-sentence"></div></div><div id="sx-nature-correction"></div></div><div class="sx-choices" id="sx-right"></div></div><p class="sx-feedback" aria-live="polite">'+esc(feedback(s))+'</p><div class="actions sx-actions"><button id="sx-next" '+(canAdvance(s)?'':'disabled')+'>'+(c||ph==="bound1"?"Suivant":"Valider")+'</button></div></div>';
  const $=id=>root.querySelector("#"+id);
  const refresh=(focus=null)=>{save();render(root,s,stageNumber,save,done);if(focus&&!s.finished)root.querySelector(focus)?.focus({preventScroll:true})};
  const options={interactive:!c&&["verb","link","bound1","bound2"].includes(ph),onToggle:(i,keyboard)=>{if(toggle(s,i))refresh(keyboard?'[data-index="'+i+'"]':null)}};
  if(ph==="verb"){
    options.verbMode=c?"all":"selected";options.linkMode="none";
    if(c){options.good=new Set(p.verbes_conjugues.flatMap(v=>v.mots));options.bad=new Set([...E.expanded(p,selection,"verb")].filter(i=>!options.good.has(i)))}
  }else if(ph==="link"){
    options.linkMode=c?"all":"selected";
    const l=new Set(E.linkWords(p));
    if(c){options.good=l;options.bad=new Set([...E.expanded(p,selection,"link")].filter(i=>!l.has(i)))}
    const none=document.createElement("button");none.type="button";none.id="sx-none";none.className="secondary sx-none";
    none.textContent="Aucun mot de liaison";none.setAttribute("aria-pressed",String(s.none));none.disabled=c;
    if(c){if(!l.size)none.classList.add("correct");else if(s.none)none.classList.add("wrong")}
    none.onclick=()=>{if(toggleNone(s))refresh("#sx-none")};$("sx-extra").append(none);
    if(!c){const help=document.createElement("details");help.className="sx-link-help";help.innerHTML='<summary>Les mots de liaison</summary><p>Ce sont les conjonctions de coordination ou de subordination, les pronoms relatifs et les mots interrogatifs qui introduisent une proposition.</p><p>Une locution ou un mot interrogatif précédé d’une préposition se sélectionne d’un seul clic.</p>';$("sx-extra").append(help)}
  }else if(ph==="bound1"||ph==="bound2"){
    options.turquoise=E.expanded(p,toSet(ph==="bound1"?s.selection:s.firstBounds),"bound1");
    if(ph==="bound2")options.pink=E.expanded(p,c?toSet(s.secondBounds):selection,"bound2");
    if(c){$("sx-correction").classList.remove("hidden");renderSentence($("sx-correct-sentence"),s,{clauseColors:colorsFor(s,s.bounds.order),boundaryWords:boundaryWordsFor(s,s.bounds.order)})}
  }else if(isNature){
    if(c){
      options.clauseColors=colorsFor(s,s.bounds.order);
      $("sx-nature-correction").innerHTML=s.bounds.order.map((id,j)=>{
        const pr=propById(s,id),a=s.natureAnswers[id],ok=a===pr.nature;
        return '<div class="sx-nature-item '+(j===0?"turquoise":"pink")+'"><strong class="good">'+esc(choiceLabel(s,pr.nature,false))+'</strong><span class="'+(ok?"good":"bad")+'">'+(ok?"Bonne réponse !":"Ta réponse : "+esc(choiceLabel(s,a,false)))+'</span></div>'
      }).join("");
    }else{
      const k=ph==="nature1"?0:1;options.clauseColors=new Map(propById(s,s.bounds.order[k]).mots.map(i=>[i,k===0?"turquoise":"pink"]))
    }
  }else if(isFunction){
    const sub=p.propositions.find(x=>x.fonction);
    options.clauseColors=new Map(sub.mots.map(i=>[i,s.bounds.order.indexOf(sub.id)===0?"turquoise":"pink"]))
  }
  renderSentence($("sx-sentence"),s,options);
  if(choices){
    const keys=isFunction?E.FUNCTIONS:E.NATURES,mid=Math.ceil(keys.length/2);
    keys.forEach((key,i)=>{
      const b=document.createElement("button");b.type="button";b.className="choice-button";b.dataset.answer=key;b.textContent=choiceLabel(s,key,isFunction);
      b.setAttribute("aria-pressed",String(s.choice===key));b.disabled=c;
      if(c&&isFunction){
        const correct=p.propositions.find(x=>x.fonction).fonction;
        if(key===correct)b.classList.add("correct");else if(key===s.choice)b.classList.add("wrong")
      }
      b.onclick=()=>{if(choose(s,key))refresh('[data-answer="'+key+'"]')};$(i<mid?"sx-left":"sx-right").append(b)
    });
  }
  $("sx-next").onclick=()=>{if(advance(s))refresh(s.corrected?"#sx-next":".sx-instruction")};
}
