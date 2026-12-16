/* Shared: escaping, themed popups, theme + accent preferences */
function escapeHTML(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function showPopup(msg,cancel=false){
 return new Promise(res=>{
  const o=document.createElement("div");o.className="popup-overlay";
  o.innerHTML=`<div class="popup-box"><p>${escapeHTML(msg).replace(/\n/g,"<br>")}</p><div class="actions">${cancel?'<button class="ghost c">Cancel</button>':""}<button class="ok">OK</button></div></div>`;
  const done=v=>{o.remove();res(v)};
  o.querySelector(".ok").onclick=()=>done(true);
  o.querySelector(".c")?.addEventListener("click",()=>done(false));
  o.addEventListener("click",e=>{if(e.target===o)done(false)});
  document.body.appendChild(o);
 });
}
const showConfirm=m=>showPopup(m,true);
function updateThemeIcon(){const b=document.getElementById("themeBtn");if(b)b.textContent=document.body.classList.contains("light")?"☀":"☾";}
function applyPrefs(){
 let t=localStorage.getItem("av-theme");
 if(!t)t=localStorage.getItem("anime-theme")==="light"?"light":"dark";
 document.body.classList.toggle("light",t==="light");
 document.body.classList.toggle("amoled",t==="amoled");
 const a=localStorage.getItem("av-accent");
 if(a)document.documentElement.style.setProperty("--accent",a);
 updateThemeIcon();
}
