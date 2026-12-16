/* ANIME VAULT 5.5 server. Zero dependencies, Node 18+.  Run: node server.js */
"use strict";
const http=require("http"),fs=require("fs"),path=require("path"),crypto=require("crypto");
const PORT=process.env.PORT||3000,DATA=process.env.DATA_DIR||path.join(__dirname,"data"),PUB=path.join(__dirname,"public");
const UPSTREAM=process.env.ANILIST_URL||"https://graphql.anilist.co";
fs.mkdirSync(DATA,{recursive:true});
const FILE=path.join(DATA,"db.json"),KEYF=path.join(DATA,"secret.key");
if(!fs.existsSync(KEYF))fs.writeFileSync(KEYF,crypto.randomBytes(32).toString("hex"),{mode:0o600});
const SECRET=fs.readFileSync(KEYF,"utf8");
const db=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,"utf8")):{users:{},catalog:{}};
const save=()=>{fs.writeFileSync(FILE+".tmp",JSON.stringify(db));fs.renameSync(FILE+".tmp",FILE);};

/* auth */
const sig=d=>crypto.createHmac("sha256",SECRET).update(d).digest("base64url");
const tokenFor=u=>{const d=Buffer.from(JSON.stringify({uid:u.id,exp:Date.now()+30*864e5})).toString("base64url");return d+"."+sig(d);};
function verify(t){
 const[d,s]=String(t||"").split(".");if(!d||!s)return null;
 const ok=sig(d);if(s.length!==ok.length||!crypto.timingSafeEqual(Buffer.from(s),Buffer.from(ok)))return null;
 try{const p=JSON.parse(Buffer.from(d,"base64url"));return p.exp>Date.now()?p:null;}catch{return null;}
}
const hash=(pw,salt)=>crypto.scryptSync(String(pw),salt,64).toString("hex");
const pub=u=>({id:u.id,email:u.email,name:u.name,created:u.created,count:u.vault.length});
const tries={};
const rate=req=>{const ip=req.socket.remoteAddress,n=tries[ip]=(tries[ip]||[]).filter(t=>t>Date.now()-6e4);n.push(Date.now());if(n.length>10)fail(429,"Too many attempts. Wait a minute and try again.");};
const fail=(code,msg)=>{throw Object.assign(new Error(msg),{code});};
const me=req=>{const p=verify((req.headers.authorization||"").replace("Bearer ",""));return p&&db.users[p.uid]||fail(401,"Please log in again");};

/* catalog: AniList is used as an upstream source, everything is cached in our own database */
const MF="id title{romaji english} coverImage{large} bannerImage description(asHtml:false) episodes genres averageScore seasonYear season popularity trending studios(isMain:true){nodes{name}} nextAiringEpisode{episode airingAt}";
const norm=m=>({cid:"al-"+m.id,title:m.title.english||m.title.romaji,image:m.coverImage.large,banner:m.bannerImage,
 description:(m.description||"").replace(/<[^>]*>/g,""),genres:m.genres||[],episodes:m.episodes||0,score:m.averageScore||0,
 year:m.seasonYear,season:m.season,studio:m.studios?.nodes?.[0]?.name||"Unknown",next:m.nextAiringEpisode||null,
 popularity:m.popularity||0,trending:m.trending||0});
async function upstream(args,vars){
 try{
  const r=await fetch(UPSTREAM,{method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(5000),
   body:JSON.stringify({query:`query${vars?"($q:String)":""}{Page(perPage:12){media(type:ANIME,${args}){${MF}}}}`,variables:vars||{}})});
  return((await r.json()).data?.Page?.media||[]).map(norm);
 }catch{return null;}
}
const SEASON=()=>["WINTER","SPRING","SUMMER","FALL"][Math.floor(new Date().getMonth()/3)];
async function searchCatalog(mode,q){
 const Y=new Date().getFullYear();
 const up=mode==="search"?(q?await upstream("search:$q,sort:SEARCH_MATCH",{q}):[]):
  await upstream({trending:"sort:TRENDING_DESC",season:`season:${SEASON()},seasonYear:${Y},sort:POPULARITY_DESC`,top:"sort:SCORE_DESC"}[mode]||"sort:TRENDING_DESC");
 if(up&&up.length){up.forEach(e=>db.catalog[e.cid]=e);save();return{items:up,source:"anilist"};}
 let l=Object.values(db.catalog);const ql=String(q||"").toLowerCase();
 if(mode==="search")l=l.filter(e=>(e.title+" "+(e.genres||[]).join(" ")).toLowerCase().includes(ql));
 if(mode==="season"){const s=l.filter(e=>e.year===Y&&e.season===SEASON());if(s.length)l=s;}
 const key={trending:"trending",season:"popularity"}[mode]||"score";
 return{items:l.sort((a,b)=>(b[key]||0)-(a[key]||0)).slice(0,12),source:"local"};
}
function mergeVault(u,items,tombs){
 const map={},tomb={};
 [...(u.tombs||[]),...tombs].forEach(t=>{if(t&&t.id&&(tomb[t.id]||0)<t.t)tomb[t.id]=t.t;});
 [...u.vault,...items].forEach(i=>{if(i&&i.id&&(!map[i.id]||(i.updated||0)>(map[i.id].updated||0)))map[i.id]=i;});
 u.vault=Object.values(map).filter(i=>!((tomb[i.id]||0)>=(i.updated||0)));
 u.tombs=Object.entries(tomb).filter(([id,t])=>t>Date.now()-90*864e5&&!u.vault.some(i=>i.id===id)).map(([id,t])=>({id,t}));
}

/* http */
const send=(res,code,obj)=>{res.writeHead(code,{"Content-Type":"application/json"});res.end(JSON.stringify(obj));};
const body=req=>new Promise((ok,no)=>{let b="";req.on("data",c=>{b+=c;if(b.length>5e6){no(Object.assign(new Error("Too large"),{code:413}));req.destroy();}});
 req.on("end",()=>{try{ok(b?JSON.parse(b):{});}catch{no(Object.assign(new Error("Bad JSON"),{code:400}));}});});
async function route(req,res,u){
 const k=req.method+" "+u.pathname;
 if(k==="GET /api/health")return send(res,200,{ok:true,users:Object.keys(db.users).length,catalog:Object.keys(db.catalog).length});
 if(k==="POST /api/register"){
  rate(req);const b=await body(req),email=String(b.email||"").trim().toLowerCase(),name=String(b.name||"").trim();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))fail(400,"Enter a valid email");
  if(String(b.password||"").length<8)fail(400,"Password must be at least 8 characters");
  if(!name||name.length>30)fail(400,"Enter a display name (up to 30 characters)");
  if(Object.values(db.users).some(x=>x.email===email))fail(409,"That email already has an account");
  const salt=crypto.randomBytes(16).toString("hex"),user={id:crypto.randomUUID(),email,name,salt,hash:hash(b.password,salt),created:Date.now(),vault:[],tombs:[]};
  db.users[user.id]=user;save();return send(res,200,{token:tokenFor(user),user:pub(user)});
 }
 if(k==="POST /api/login"){
  rate(req);const b=await body(req),email=String(b.email||"").trim().toLowerCase(),user=Object.values(db.users).find(x=>x.email===email);
  const good=user&&crypto.timingSafeEqual(Buffer.from(hash(b.password||"",user.salt)),Buffer.from(user.hash));
  if(!good)fail(401,"Wrong email or password");
  return send(res,200,{token:tokenFor(user),user:pub(user)});
 }
 if(k==="GET /api/me")return send(res,200,{user:pub(me(req))});
 if(k==="DELETE /api/me"){const user=me(req);delete db.users[user.id];save();return send(res,200,{ok:true});}
 if(k==="POST /api/sync"){
  const user=me(req),b=await body(req);
  if(!Array.isArray(b.items)||b.items.length>5000)fail(400,"Bad vault");
  mergeVault(user,b.items,Array.isArray(b.tombs)?b.tombs:[]);save();return send(res,200,{items:user.vault});
 }
 if(k==="GET /api/catalog/search")return send(res,200,await searchCatalog(u.searchParams.get("mode")||"trending",u.searchParams.get("q")));
 if(k==="GET /api/catalog/recs"){
  const g=(u.searchParams.get("genres")||"").split(",").filter(Boolean),ex=new Set((u.searchParams.get("exclude")||"").split(","));
  return send(res,200,{items:Object.values(db.catalog).filter(e=>!ex.has(e.cid)&&(e.genres||[]).some(x=>g.includes(x))).sort((a,b)=>(b.score||0)-(a.score||0)).slice(0,8)});
 }
 if(k==="POST /api/catalog"){
  me(req);const b=await body(req),title=String(b.title||"").trim();
  if(!title||title.length>120)fail(400,"Enter a title (up to 120 characters)");
  const e={cid:"c-"+crypto.randomBytes(6).toString("hex"),title,image:/^https?:\/\//.test(b.image||"")?b.image:"",banner:null,description:"",
   genres:String(b.genres||"").split(",").map(s=>s.trim()).filter(Boolean).slice(0,8),episodes:Math.max(0,parseInt(b.episodes)||0),score:0,year:new Date().getFullYear(),studio:"Custom entry",next:null,custom:true};
  db.catalog[e.cid]=e;save();return send(res,200,{item:e});
 }
 fail(404,"Not found");
}
const MIME={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".svg":"image/svg+xml",".webmanifest":"application/manifest+json",".png":"image/png",".json":"application/json"};
function serveStatic(res,p){
 const f=path.join(PUB,p==="/"?"index.html":decodeURIComponent(p));
 if(!f.startsWith(PUB+path.sep)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end("Not found");}
 res.writeHead(200,{"Content-Type":MIME[path.extname(f)]||"application/octet-stream"});fs.createReadStream(f).pipe(res);
}
const server=http.createServer(async(req,res)=>{
 res.setHeader("Access-Control-Allow-Origin","*");res.setHeader("Access-Control-Allow-Headers","Content-Type, Authorization");
 res.setHeader("Access-Control-Allow-Methods","GET,POST,DELETE,OPTIONS");
 if(req.method==="OPTIONS"){res.writeHead(204);return res.end();}
 try{const u=new URL(req.url,"http://x");return u.pathname.startsWith("/api/")?await route(req,res,u):serveStatic(res,u.pathname);}
 catch(e){send(res,e.code||500,{error:e.code?e.message:"Server error"});if(!e.code)console.error(e);}
});
module.exports={server};
if(require.main===module)server.listen(PORT,()=>console.log(`Anime Vault running at http://localhost:${PORT}`));
