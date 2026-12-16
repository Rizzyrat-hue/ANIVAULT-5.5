/* Smoke test: real server + the real client code running as two devices.  Run: node test.js */
const fs=require("fs"),os=require("os"),path=require("path"),vm=require("vm");
process.env.DATA_DIR=fs.mkdtempSync(path.join(os.tmpdir(),"av-"));process.env.ANILIST_URL="http://127.0.0.1:9";
const {server}=require("./server");
let fails=0;const ok=(n,c)=>{console.log((c?"PASS ":"FAIL ")+n);if(!c)fails++;};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function device(store){
 const els={},L={},mk=s=>els[s]||(els[s]={innerHTML:"",scrollTop:0,style:{},dataset:{},classList:{_s:new Set(),add(c){this._s.add(c)},remove(c){this._s.delete(c)},toggle(c,f){f?this._s.add(c):this._s.delete(c)},contains(c){return this._s.has(c)}},querySelector:()=>null,appendChild(){}});
 const doc={addEventListener:(t,f)=>(L[t]=L[t]||[]).push(f),querySelector:mk,querySelectorAll:()=>[],body:mk("body"),documentElement:{style:{setProperty(){}}},getElementById:mk,createElement:()=>mk("x"+Math.random())};
 const sb={document:doc,localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=String(v),removeItem:k=>delete store[k]},location:{hash:""},history:{},scrollTo(){},navigator:{},
  setTimeout,clearTimeout,Date,JSON,Math,Array,Object,console,URLSearchParams,fetch,encodeURIComponent,decodeURIComponent,
  DOMParser:class{parseFromString(h){return{body:{textContent:String(h).replace(/<[^>]*>/g,"")}}}},crypto:{randomUUID:()=>require("crypto").randomUUID()}};
 vm.createContext(sb);
 vm.runInContext(fs.readFileSync("public/common.js","utf8")+fs.readFileSync("public/app.js","utf8")+";globalThis.T={get db(){return db},S,sync};",sb);
 const click=ds=>L.click.forEach(f=>f({target:{closest:()=>({dataset:ds,disabled:false})}}));
 const submit=o=>Promise.all(L.submit.map(f=>f({target:{dataset:{form:o.form},...o},preventDefault(){}})));
 return{get T(){return sb.T},els,store,click,submit};
}
server.listen(0,async()=>{
 const base="http://127.0.0.1:"+server.address().port,j=async(p,o={})=>{const r=await fetch(base+"/api"+p,{...o,headers:{"Content-Type":"application/json",...(o.token?{Authorization:"Bearer "+o.token}:{})},body:o.body&&JSON.stringify(o.body)});return{s:r.status,b:await r.json()};};
 try{
  /* server */
  ok("health endpoint",(await j("/health")).b.ok);
  ok("weak password rejected",(await j("/register",{method:"POST",body:{email:"x@y.co",password:"123",name:"X"}})).s===400);
  ok("bad email rejected",(await j("/register",{method:"POST",body:{email:"nope",password:"password123",name:"X"}})).s===400);
  const reg=await j("/register",{method:"POST",body:{email:"Mika@Test.co",password:"password123",name:"Mika"}});
  ok("register works, email lowercased",reg.s===200&&reg.b.user.email==="mika@test.co");
  ok("duplicate email blocked",(await j("/register",{method:"POST",body:{email:"mika@test.co",password:"password123",name:"M"}})).s===409);
  ok("wrong password blocked",(await j("/login",{method:"POST",body:{email:"mika@test.co",password:"wrongwrong"}})).s===401);
  ok("login works",(await j("/login",{method:"POST",body:{email:"mika@test.co",password:"password123"}})).s===200);
  ok("no token is rejected",(await j("/me")).s===401&&(await j("/sync",{method:"POST",body:{items:[]}})).s===401);
  ok("forged token is rejected",(await j("/me",{token:reg.b.token.slice(0,-3)+"abc"})).s===401);
  ok("password is not stored in plain text",!fs.readFileSync(path.join(process.env.DATA_DIR,"db.json"),"utf8").includes("password123"));
  const t=reg.b.token,item={id:"i1",title:"Old",updated:100};
  await j("/sync",{method:"POST",token:t,body:{items:[item],tombs:[]}});
  const m1=await j("/sync",{method:"POST",token:t,body:{items:[{id:"i1",title:"Newer",updated:200}],tombs:[]}});
  ok("sync keeps the newest edit",m1.b.items[0].title==="Newer");
  const m2=await j("/sync",{method:"POST",token:t,body:{items:[],tombs:[{id:"i1",t:300}]}});
  ok("delete (tombstone) wins over older edit",m2.b.items.length===0);
  const m3=await j("/sync",{method:"POST",token:t,body:{items:[{id:"i1",title:"Back",updated:400}],tombs:[]}});
  ok("undo (newer edit) beats the tombstone",m3.b.items.length===1);
  ok("custom entry needs login",(await j("/catalog",{method:"POST",body:{title:"X"}})).s===401);
  const c=await j("/catalog",{method:"POST",token:t,body:{title:"Home Made Show",episodes:"12",genres:"Drama, Comedy",image:"javascript:alert(1)"}});
  ok("custom entry saved, unsafe image link dropped",c.s===200&&c.b.item.image===""&&c.b.item.genres.length===2);
  const s=await j("/catalog/search?mode=search&q=home");
  ok("search falls back to own catalog when AniList is down",s.b.source==="local"&&s.b.items[0].title==="Home Made Show");
  ok("path traversal blocked",(await fetch(base+"/..%2fserver.js")).status===404);
  ok("app is served from the server",(await(await fetch(base+"/")).text()).includes("Anime Vault 5.5"));

  /* client code <-> server, two devices */
  const A=device({"av-api":base});await wait(150);
  A.click({act:"authtab",v:"register"});
  await A.submit({form:"auth",email:{value:"dev@test.co"},password:{value:"password123"},nick:{value:"Dev"}});
  ok("client registers and stores token",!!A.store["av-token"]&&A.T.S.me.name==="Dev");
  await A.submit({form:"custom",ttl:{value:"Cloud Show"},episodes:{value:"3"},genres:{value:"Action"},image:{value:""}});
  ok("client adds a catalog entry",A.T.S.res[0]?.title==="Cloud Show");
  A.click({act:"add",i:"0"});
  ok("client adds it to the vault",A.T.db.length===1&&A.T.db[0].cid.startsWith("c-"));
  await A.T.sync();
  const B=device({"av-api":base,"av-token":A.store["av-token"]});await wait(400);
  ok("second device pulls the vault",B.T.db.length===1&&B.T.db[0].title==="Cloud Show");
  B.click({act:"open",id:B.T.db[0].id});B.click({act:"del"});await B.T.sync();
  await A.T.sync();
  ok("delete on one device removes it on the other",A.T.db.length===0);
  const del=await j("/me",{method:"DELETE",token:A.store["av-token"]});
  ok("account deletion works and login then fails",del.s===200&&(await j("/login",{method:"POST",body:{email:"dev@test.co",password:"password123"}})).s===401);
 }catch(e){console.log("CRASH",e);fails++;}
 console.log(fails?`\n${fails} FAILED`:"\nAll checks passed");server.close();process.exit(fails?1:0);
});
