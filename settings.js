const KEY="anime-vault-v5",$=id=>document.getElementById(id),ls=localStorage;
applyPrefs();
$("theme").value=ls.getItem("av-theme")||(ls.getItem("anime-theme")==="light"?"light":"dark");
$("theme").onchange=e=>{ls.setItem("av-theme",e.target.value);applyPrefs();};
["#ff5c8a","#ffb938","#7aa2ff","#5fd3b4","#b388ff"].forEach(c=>{
 const b=document.createElement("button");b.style.background=c;b.setAttribute("aria-label","Accent "+c);
 b.onclick=()=>{ls.setItem("av-accent",c);applyPrefs();};$("swatches").appendChild(b);
});
$("apiUrl").value=ls.getItem("av-api")||"";
$("apiUrl").onchange=e=>{ls.setItem("av-api",e.target.value.trim());showPopup("Server address saved.");};
$("exportBtn").onclick=()=>{
 const u=URL.createObjectURL(new Blob([ls.getItem(KEY)||"[]"],{type:"application/json"}));
 const a=document.createElement("a");a.href=u;a.download="anime-vault-backup.json";a.click();
 setTimeout(()=>URL.revokeObjectURL(u),1000);
};
$("importFile").onchange=e=>{
 const f=e.target.files[0];if(!f)return;const r=new FileReader();
 r.onload=()=>{try{const d=JSON.parse(r.result);if(!Array.isArray(d))throw 0;ls.setItem(KEY,JSON.stringify(d));showPopup("Backup imported.");}catch{showPopup("That is not a valid backup file.");}};
 r.readAsText(f);e.target.value="";
};
$("restoreBtn").onclick=async()=>{
 const b=ls.getItem("av-backup");
 if(!b)return showPopup("No auto-backup yet.");
 if(await showConfirm("Replace your vault with the last auto-backup?")){ls.setItem(KEY,b);showPopup("Restored.");}
};
$("clearBtn").onclick=async()=>{if(await showConfirm("Delete every anime in your vault? This can't be undone.")){ls.setItem(KEY,"[]");showPopup("Vault cleared.");}};
