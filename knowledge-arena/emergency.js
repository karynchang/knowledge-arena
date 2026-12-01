// V20: host-only, acknowledged settlement snapshots. No database reads or writes.
import {finalView,historySummary,scoreRows,analysisRows,personalRows,awardRows} from './result-view.js?v=20.1';
const clone=x=>JSON.parse(JSON.stringify(x));
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function snapshotOf(r,scope){
 if(!r||r.owner!==scope.uid||!r.state||!scope.project||!scope.room)return null;
 const history=Object.fromEntries(Object.entries(r.history||{}).filter(([,h])=>h?.question&&!h.unsettled&&h.status!=='unplayed'&&h.status!=='early'));
 if(!Object.keys(history).length)return null;
 const {title,total,grouped,awards,createdAt}=r.state;
 return clone({schema:1,scope,createdAt,savedAt:Date.now(),title,total,grouped:grouped===true,awards:awards||{},history,players:r.players||{},reviews:r.reviews||{}});
}
const key=s=>JSON.stringify([s.project,s.uid,s.room]);
export function validBackup(b,s){return !!(b?.schema===1&&b.scope&&key(b.scope)===key(s)&&Number.isFinite(b.savedAt)&&Number.isFinite(b.createdAt)&&Number.isInteger(b.total)&&b.total>0&&b.total<=100&&b.history&&Object.keys(b.history).length>0&&Object.entries(b.history).every(([i,h])=>/^\d+$/.test(i)&&+i<b.total&&h?.question&&!h.unsettled)&&b.players&&typeof b.players==='object'&&Object.values(b.players).every(p=>typeof p.name==='string'&&Number.isFinite(p.score))&&b.reviews&&typeof b.reviews==='object'&&b.awards&&typeof b.awards==='object')}
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open('arena-host-backup-v20',1);req.onupgradeneeded=()=>req.result.createObjectStore('rooms');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function storage(scope,value){const db=await openDB();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('rooms',value?'readwrite':'readonly'),store=tx.objectStore('rooms'),req=value?store.put(value,key(scope)):store.get(key(scope));tx.oncomplete=()=>resolve(req.result);tx.onerror=tx.onabort=()=>reject(tx.error||Error('本機備份失敗'))})}finally{db.close()}}
export const readBackup=scope=>storage(scope);
export const saveBackup=b=>storage(b.scope,b);
export function downloadBackup(b){const url=URL.createObjectURL(new Blob([JSON.stringify(b)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`緊急備份-${b.scope.room}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export function exportBackup(b){if(!globalThis.XLSX)throw Error('Excel 元件未載入，請先下載 JSON 備份');const w=XLSX.utils.book_new(),add=(rows,name)=>XLSX.utils.book_append_sheet(w,XLSX.utils.json_to_sheet(rows),name);add([{房號:b.scope.room,狀態:'緊急暫定結算',備份時間:new Date(b.savedAt).toLocaleString('zh-TW'),已結算題數:Object.keys(b.history).length,總題數:b.total}],'備份說明');add(scoreRows(b.players,b.grouped,true),'成績');add(analysisRows(b.history),'題目分析');add(personalRows(b.history,b.players,b.reviews,b.grouped),'個人作答');if(Object.keys(b.awards).length)add(awardRows(b.awards,b.grouped),'已公布獎項');XLSX.writeFile(w,`緊急成績-${b.scope.room}.xlsx`)}
export function backupView(root,b,tab='score',group='member'){root.innerHTML=`<h2>緊急暫定結算</h2><p>${escape(b.title)} · 房號 ${escape(b.scope.room)} · 已結算 ${Object.keys(b.history).length} / ${b.total} 題</p><p>最後確認備份：${escape(new Date(b.savedAt).toLocaleString('zh-TW'))}。僅供現場備援，不會寫回雲端。未公布獎項不重新抽選。</p>${finalView(b.players,historySummary(b.history),tab,null,b.awards,false,{grouped:b.grouped,group,canBottom:false})}`;root.querySelectorAll('[data-result-tab]').forEach(x=>x.onclick=()=>backupView(root,b,x.dataset.resultTab,group));root.querySelectorAll('[data-result-group]').forEach(x=>x.onclick=()=>backupView(root,b,tab,x.dataset.resultGroup));}
