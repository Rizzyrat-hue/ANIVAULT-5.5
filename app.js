/* ANIME VAULT 5.5 - own accounts, own catalog, cloud sync */
const KEY="anime-vault-v5",OLD="anime-vault-v3";
const $=s=>document.querySelector(s),E=escapeHTML;
const TIERS=["S","A","B","C","D"],ST={plan:"Planned",unfinished:"In progress",watched:"Completed"};
const AL={plan:"PLANNING",unfinished:"CURRENT",watched:"COMPLETED"},FROM={PLANNING:"plan",COMPLETED:"watched"};
let cur=null,drag=null,last=null;
const S={view:"discover",filter:"all",sort:"added",lq:"",q:"",res:[],recs:[],mode:"trending",me:null,loading:0};

/* ---------- data ---------- */
const uid=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2);
function load(){
 let d=JSON.parse(localStorage.getItem(KEY)||"null")||JSON.parse(localStorage.getItem(OLD)||"[]");
 return d.filter(x=>x&&x.title).map(x=>({tags:[],rewatches:0,genres:[],notes:"",added:Date.now(),status:"plan",tier:"A",episodesWatched:0,totalEpisodes:0,rating:8,...x,cid:x.cid||(x.anilistId?"al-"+x.anilistId:undefined),updated:x.updated||x.added||1}));
}
let db=load();
function save(){
 const j=JSON.stringify(db);localStorage.setItem(KEY,j);
 const day=new Date().toDateString();
 if(localStorage.getItem("av-bday")!==day){localStorage.setItem("av-backup",j);localStorage.setItem("av-bday",day);}
 queueSync();
}
const clean=h=>new DOMParser().parseFromString(h||"","text/html").body.textContent;
const toItem=(m,x={})=>({id:uid(),cid:m.cid,title:m.title,image:m.image||"icon.svg",banner:m.banner,description:m.description||"",
 genres:m.genres||[],totalEpisodes:m.episodes||0,episodesWatched:0,rating:m.score?Math.round(m.score/10):8,status:"plan",tier:"A",
 favorite:false,notes:"",tags:[],rewatches:0,studio:m.studio||"Unknown",seasonYear:m.year,next:m.next,added:Date.now(),updated:Date.now(),...x});
function upd(id,p,sync=1,again=0){
 const a=db.find(x=>x.id===id);if(!a)return;
 Object.assign(a,p,{updated:Date.now()});
 if(p.episodesWatched!==undefined&&a.totalEpisodes&&a.episodesWatched>=a.totalEpisodes)a.status="watched";
 save();render();if(again)openSheet(id);
}

/* ---------- server: accounts, catalog, sync ---------- */
const API_BASE=()=>(localStorage.getItem("av-api")||(typeof AV_API!=="undefined"?AV_API:"")).replace(/\/$/,"");
const token=()=>localStorage.getItem("av-token");
async function api(path,o={}){
 const r=await fetch(API_BASE()+"/api"+path,{method:o.method||"GET",
  headers:{"Content-Type":"application/json",...(token()?{Authorization:"Bearer "+token()}:{})},body:o.body?JSON.stringify(o.body):undefined});
 const j=await r.json().catch(()=>({}));
 if(!r.ok)throw Object.assign(new Error(j.error||"Request failed"),{status:r.status});
 return j;
}
async function discover(mode,q){
 S.mode=mode;S.loading=1;render();
 try{const r=await api(`/catalog/search?mode=${mode}&q=${encodeURIComponent(q||"")}`);S.res=r.items;S.src=r.source;}
 catch(e){S.res=[];toast("Can't reach your server. Check the address in Settings.");}
 S.loading=0;render();
}
function tomb(id){const t=JSON.parse(localStorage.getItem("av-tomb")||"[]");t.push({id,t:Date.now()});localStorage.setItem("av-tomb",JSON.stringify(t));}
let syncTimer=null;
function queueSync(){if(!token())return;clearTimeout(syncTimer);syncTimer=setTimeout(()=>sync(),1500);}
async function sync(manual){
 if(!token())return;
 try{
  const r=await api("/sync",{method:"POST",body:{items:db,tombs:JSON.parse(localStorage.getItem("av-tomb")||"[]")}});
  db=r.items;localStorage.setItem(KEY,JSON.stringify(db));localStorage.removeItem("av-tomb");
  S.synced=Date.now();render();if(manual)toast("Synced");
 }catch(e){if(e.status===401)logout(true);else if(manual)toast("Sync failed. Your data is safe on this device.");}
}
function logout(quiet){localStorage.removeItem("av-token");S.me=null;render();if(!quiet)toast("Logged out");}
async function loadMe(){
 if(!token())return;
 try{S.me=(await api("/me")).user;sync();}catch(e){if(e.status===401)logout(true);}
 if(S.view==="me")render();
}
async function loadRecs(){
 const g={};db.forEach(a=>a.genres.forEach(x=>g[x]=(g[x]||0)+1));
 const top=Object.entries(g).sort((a,b)=>b[1]-a[1]).slice(0,2).map(x=>x[0]);
 if(!top.length||S.recs.length)return;
 try{
  S.recs=(await api(`/catalog/recs?genres=${encodeURIComponent(top.join(","))}&exclude=${encodeURIComponent(db.map(a=>a.cid).filter(Boolean).join(","))}`)).items;
  if(S.view==="stats")render();
 }catch(e){}
}

/* ---------- views ---------- */
const bar=a=>a.totalEpisodes?Math.min(100,a.episodesWatched/a.totalEpisodes*100):0;
const cell=(l,v)=>`<div class="cell"><b>${v}</b><span>${l}</span></div>`;
const chip=(on,act,v,l,x="")=>`<button class="chip${on?" on":""}" data-act="${act}" data-v="${v}" ${x}>${l}</button>`;
const poster=(a,mv)=>`<article class="poster t-${a.tier}" data-act="open" data-id="${a.id}" draggable="true">
 <img loading="lazy" alt="" src="${E(a.image)}"><span class="seal">${a.tier}</span>
 <div class="cap"><b>${a.favorite?"♥ ":""}${E(a.title)}</b><i>★ ${a.rating} · ${a.episodesWatched}/${a.totalEpisodes||"?"}</i></div>
 <u style="width:${bar(a)}%"></u>
 ${mv?`<select class="mv" data-in="tier" data-id="${a.id}" aria-label="Move to tier">${TIERS.map(t=>`<option${t===a.tier?" selected":""}>${t}</option>`).join("")}</select>`
  :a.status!=="watched"?`<button class="plus" data-act="plus" data-id="${a.id}" aria-label="Watched one more episode">+1</button>`:""}
</article>`;
const row=(m,i)=>{const own=db.some(a=>a.cid===m.cid);
 return `<div class="row"><img alt="" src="${E(m.image||"icon.svg")}"><div><h3>${E(m.title)}</h3>
 <p class="mute">★ ${m.score?(m.score/10).toFixed(1):"–"} · ${m.episodes||"?"} eps · ${E((m.genres||[]).slice(0,3).join(", "))}</p>
 <p class="desc">${E((m.description||"").slice(0,150))}</p></div>
 <button ${own?"disabled":""} data-act="add" data-i="${i}">${own?"In vault":"Add"}</button></div>`;};
function vDiscover(){
 return `<h1 class="big">Find your next obsession</h1>
 <form class="find" data-form="search"><input name="q" placeholder="Search the catalog…" value="${E(S.q)}" aria-label="Search the catalog"><button>Search</button></form>
 <div class="chips">${[["trending","Trending"],["season","This season"],["top","Top rated"]].map(([k,l])=>chip(S.mode===k,"mode",k,l)).join("")}</div>
 ${S.src==="local"?`<p class="mute">Showing your saved catalog. Live listings are unavailable right now.</p>`:""}
 <div class="results">${S.loading?`<p class="mute">Loading…</p>`:S.res.map(row).join("")||`<p class="mute">No results. Try another title, or add it yourself below.</p>`}</div>
 <details class="custom"><summary>Can't find it? Add it yourself</summary>
 <form class="auth" data-form="custom"><input name="ttl" placeholder="Title" required maxlength="120"><input name="episodes" type="number" min="0" placeholder="Episodes">
 <input name="genres" placeholder="Genres, comma separated"><input name="image" placeholder="Cover image link (optional)"><button>Add to catalog</button></form></details>`;
}
const libList=()=>{
 const q=S.lq.toLowerCase();
 return db.filter(a=>(S.filter==="all"||(S.filter==="fav"?a.favorite:a.status===S.filter))&&(a.title+" "+a.tags.join(" ")).toLowerCase().includes(q))
  .sort({added:(a,b)=>b.added-a.added,rating:(a,b)=>b.rating-a.rating,title:(a,b)=>a.title.localeCompare(b.title)}[S.sort]);
};
const grid=()=>libList().map(a=>poster(a)).join("")||`<p class="mute empty">Nothing here yet. Add something from Discover.</p>`;
function vLibrary(){
 return `<h1 class="big">Library <span class="mute">${db.length}</span></h1>
 <div class="tools"><input data-in="lq" placeholder="Search titles or tags" value="${E(S.lq)}" aria-label="Search your library">
 <select data-in="sort" aria-label="Sort">${[["added","Newest"],["rating","Rating"],["title","A–Z"]].map(([k,l])=>`<option value="${k}"${S.sort===k?" selected":""}>${l}</option>`).join("")}</select></div>
 <div class="chips">${[["all","All"],["unfinished","In progress"],["plan","Planned"],["watched","Completed"],["fav","Favorites"]].map(([k,l])=>chip(S.filter===k,"filter",k,l)).join("")}</div>
 <div class="grid" id="grid">${grid()}</div>`;
}
const vTiers=()=>`<h1 class="big">Tier list</h1>`+TIERS.map(t=>`<section class="tier t-${t}" data-tier="${t}"><div class="seal lg">${t}</div>
 <div class="strip">${db.filter(a=>a.tier===t).map(a=>poster(a,1)).join("")||`<p class="mute">Drop an anime here, or pick this tier on a card</p>`}</div></section>`).join("");
function vStats(){
 const g={};db.forEach(a=>a.genres.forEach(x=>g[x]=(g[x]||0)+1));
 const top=Object.entries(g).sort((a,b)=>b[1]-a[1])[0]?.[0]||"–",n=db.length;
 const y=new Date().getFullYear(),mo=Array(12).fill(0);
 db.forEach(a=>{const d=new Date(a.added);if(d.getFullYear()===y)mo[d.getMonth()]++;});
 const mx=Math.max(1,...mo);
 return `<h1 class="big">Your year in anime</h1><div class="cells">
 ${cell("Hours watched",Math.round(db.reduce((s,a)=>s+a.episodesWatched,0)*24/60))}${cell("Completed",(n?Math.round(db.filter(a=>a.status==="watched").length/n*100):0)+"%")}
 ${cell("Average score",n?(db.reduce((s,a)=>s+a.rating,0)/n).toFixed(1):"–")}${cell("Top genre",E(top))}
 ${cell("Rewatches",db.reduce((s,a)=>s+a.rewatches,0))}${cell("Favorites",db.filter(a=>a.favorite).length)}</div>
 <h2>Added each month</h2><div class="bars">${mo.map((c,i)=>`<div title="${c}"><u style="height:${c/mx*100}%"></u><span>${"JFMAMJJASOND"[i]}</span></div>`).join("")}</div>
 <h2>Picked for you</h2><div class="strip">${S.recs.map((m,i)=>`<article class="poster" data-act="addrec" data-i="${i}"><img alt="" src="${E(m.image||"icon.svg")}"><div class="cap"><b>${E(m.title)}</b><i>★ ${m.score?(m.score/10).toFixed(1):"–"} · tap to add</i></div></article>`).join("")||`<p class="mute">Add a few anime and your picks show up here.</p>`}</div>`;
}
function vMe(){
 const m=S.me;
 if(!token()){
  const reg=S.authTab==="register";
  return `<div class="account out"><h1 class="big">Your vault,<br>on every device</h1>
  <p class="mute">Make a free Anime Vault account to back up your library and sync it between your phone and computer.</p>
  <div class="chips">${chip(!reg,"authtab","login","Log in")}${chip(reg,"authtab","register","Create account")}</div>
  <form class="auth" data-form="auth">${reg?`<input name="nick" placeholder="Display name" maxlength="30" required autocomplete="nickname">`:""}
  <input name="email" type="email" placeholder="Email" required autocomplete="email">
  <input name="password" type="password" placeholder="Password (8+ characters)" minlength="8" required autocomplete="${reg?"new":"current"}-password">
  <button class="cta">${reg?"Create account":"Log in"}</button></form></div>`;
 }
 if(!m)return `<p class="mute">Loading your account…</p>`;
 return `<div class="banner"></div><div class="who"><div class="avatar">${E((m.name||"?")[0].toUpperCase())}</div>
 <div><h1 class="big">${E(m.name)}</h1><p class="mute">${E(m.email)}</p></div></div>
 <div class="cells">${cell("In your vault",db.length)}${cell("Completed",db.filter(a=>a.status==="watched").length)}
 ${cell("Hours",Math.round(db.reduce((s,a)=>s+a.episodesWatched,0)*24/60))}${cell("Member since",new Date(m.created).getFullYear())}</div>
 <p class="mute sync">${S.synced?"Last synced "+new Date(S.synced).toLocaleTimeString():"Not synced yet"}</p>
 <div class="actions"><button class="cta" data-act="syncnow">Sync now</button><button class="ghost" data-act="logout">Log out</button><button class="ghost danger" data-act="delacct">Delete account</button></div>`;
}
function render(){
 document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("on",b.dataset.view===S.view));
 $("#view").innerHTML={discover:vDiscover,library:vLibrary,tiers:vTiers,stats:vStats,me:vMe}[S.view]();
}
function go(v){S.view=v;render();scrollTo(0,0);if(v==="stats")loadRecs();if(v==="me"&&token()&&!S.me)loadMe();}

/* ---------- detail sheet ---------- */
const cd=ms=>{const d=Math.floor(ms/864e5),h=Math.floor(ms%864e5/36e5);return d?`${d}d ${h}h`:`${h}h ${Math.floor(ms%36e5/6e4)}m`;};
function sheetHTML(a){
 const air=a.next&&a.next.airingAt*1000>Date.now()?`<p class="air">Episode ${a.next.episode} airs in ${cd(a.next.airingAt*1000-Date.now())}</p>`:"";
 return `<div class="sh-head" style="background-image:url('${E(a.banner||a.image)}')"><button class="x" data-act="close" aria-label="Close">✕</button></div>
 <div class="sh-body t-${a.tier}"><h2>${E(a.title)}</h2><p class="mute">${E(a.studio||"")} ${a.seasonYear?"· "+a.seasonYear:""} · ${E(a.genres.join(", "))}</p>${air}
 <div class="trio"><label>Rating<input type="number" min="1" max="10" value="${a.rating}" data-in="rating"></label>
 <label>Episodes<input type="number" min="0" value="${a.episodesWatched}" data-in="ep"></label>
 <label>Rewatches<input type="number" min="0" value="${a.rewatches}" data-in="rew"></label></div>
 <div class="chips">${Object.entries(ST).map(([k,l])=>chip(a.status===k,"status",k,l)).join("")}</div>
 <div class="chips">${TIERS.map(t=>chip(a.tier===t,"tier",t,t)).join("")}</div>
 <label>Tags, comma separated<input data-in="tags" value="${E(a.tags.join(", "))}"></label>
 <label>Notes<textarea data-in="notes" rows="4">${E(a.notes)}</textarea></label>
 <p class="desc">${E(a.description)}</p>
 <div class="actions"><button data-act="fav">${a.favorite?"♥ Favorited":"♡ Favorite"}</button><button class="ghost danger" data-act="del">Delete</button></div></div>`;
}
function openSheet(id){
 const a=db.find(x=>x.id===id);if(!a)return;
 const keep=cur===id?$("#sheet").scrollTop:0;cur=id;
 $("#sheet").innerHTML=sheetHTML(a);$("#sheet").classList.add("open");$("#veil").classList.add("open");
 document.body.style.overflow="hidden";$("#sheet").scrollTop=keep;
}
function closeSheet(){cur=null;$("#sheet").classList.remove("open");$("#veil").classList.remove("open");document.body.style.overflow="";}
function toast(msg,label,fn){
 const t=$("#toast");t.innerHTML=`<span>${E(msg)}</span>${label?`<button>${label}</button>`:""}`;t.classList.add("on");
 t.querySelector("button")?.addEventListener("click",()=>{fn();t.classList.remove("on");});
 clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove("on"),label?6000:2600);
}

/* ---------- actions ---------- */
const A={
 view:t=>go(t.dataset.view),
 theme:()=>{localStorage.setItem("av-theme",document.body.classList.contains("light")?"dark":"light");applyPrefs();},
 mode:t=>discover(t.dataset.v||t.dataset.m),
 filter:t=>{S.filter=t.dataset.v;render();},
 add:t=>{const a=toItem(S.res[+t.dataset.i]);db.push(a);save();render();toast(`Added ${a.title}`);},
 addrec:t=>{const m=S.recs.splice(+t.dataset.i,1)[0],a=toItem(m);db.push(a);save();render();toast(`Added ${a.title}`);},
 open:t=>openSheet(t.dataset.id),close:closeSheet,
 plus:t=>{const a=db.find(x=>x.id===t.dataset.id);upd(a.id,{episodesWatched:a.episodesWatched+1,status:a.status==="plan"?"unfinished":a.status});},
 status:t=>upd(cur,{status:t.dataset.v},1,1),tier:t=>upd(cur,{tier:t.dataset.v},0,1),
 fav:()=>upd(cur,{favorite:!db.find(x=>x.id===cur).favorite},0,1),
 del:()=>{
  const i=db.findIndex(x=>x.id===cur),a=db.splice(i,1)[0];tomb(a.id);closeSheet();save();render();
  toast(`Deleted ${a.title}`,"Undo",()=>{a.updated=Date.now();db.push(a);save();render();});
 },
 authtab:t=>{S.authTab=t.dataset.v;render();},syncnow:()=>sync(1),logout:()=>logout(),
 delacct:async()=>{
  if(!await showConfirm("Delete your account and cloud backup? Your library on this device stays."))return;
  try{await api("/me",{method:"DELETE"});logout(true);toast("Account deleted");}catch(e){toast("Could not delete the account");}
 }
};
document.addEventListener("click",e=>{const t=e.target.closest("[data-act]");if(t&&!t.disabled)A[t.dataset.act]?.(t);});
document.addEventListener("change",e=>{
 const k=e.target.dataset.in;if(!k)return;
 const v=e.target.value,id=e.target.dataset.id||cur,n=Math.max(0,parseInt(v)||0),a=db.find(x=>x.id===id);
 if(k==="sort"){S.sort=v;return render();}
 if(!a||(v===""&&["rating","ep","rew"].includes(k)))return;
 ({rating:()=>upd(id,{rating:Math.min(10,Math.max(1,n))}),ep:()=>upd(id,{episodesWatched:Math.min(n,a.totalEpisodes||Infinity)}),
  rew:()=>upd(id,{rewatches:n},0),tier:()=>upd(id,{tier:v},0),notes:()=>upd(id,{notes:v.trim()},0),
  tags:()=>upd(id,{tags:v.split(",").map(s=>s.trim()).filter(Boolean)},0)})[k]?.();
});
document.addEventListener("input",e=>{if(e.target.dataset.in==="lq"){S.lq=e.target.value;$("#grid").innerHTML=grid();}});
document.addEventListener("submit",async e=>{
 const f=e.target.dataset.form,b=e.target;if(!f)return;
 e.preventDefault();
 try{
  if(f==="search"){S.q=b.q.value.trim();if(S.q)discover("search",S.q);}
  if(f==="custom"){
   const m=(await api("/catalog",{method:"POST",body:{title:b.ttl.value,episodes:b.episodes.value,genres:b.genres.value,image:b.image.value}})).item;
   S.res=[m,...S.res];render();toast("Added to the catalog. Tap Add to put it in your vault.");
  }
  if(f==="auth"){
   const reg=S.authTab==="register";
   const r=await api(reg?"/register":"/login",{method:"POST",body:{email:b.email.value,password:b.password.value,name:reg?b.nick.value:undefined}});
   localStorage.setItem("av-token",r.token);S.me=r.user;render();await sync(1);
  }
 }catch(x){toast(f==="custom"&&!token()?"Log in first (Me tab) to add entries":x.message);}
});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeSheet();});
document.addEventListener("dragstart",e=>{drag=e.target.closest?.(".poster")?.dataset.id||null;});
document.addEventListener("dragover",e=>{if(drag&&e.target.closest?.("[data-tier]"))e.preventDefault();});
document.addEventListener("drop",e=>{const z=e.target.closest?.("[data-tier]");if(z&&drag){e.preventDefault();upd(drag,{tier:z.dataset.tier},0);drag=null;}});

/* ---------- boot ---------- */
(function boot(){
 applyPrefs();render();loadMe();discover("trending");
 if("serviceWorker"in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});
})();
