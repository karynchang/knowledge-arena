/* V21: private, confirmed host-only distribution names. No Firebase calls. */
export const revealKey=s=>JSON.stringify([s?.createdAt??null,s?.index??-1,s?.attempt??null,!!s?.voided]);
export function settledOptionNames(r){const s=r?.state,i=s?.index,h=r?.history?.[i],q=h?.question;if(!q||!Array.isArray(q.options)||h.unsettled)return null;const key=revealKey(s),counts=h.distribution||s.distribution;if(!Array.isArray(counts)||counts.length!==q.options.length)return null;const grouped=s.grouped===true;const groups=q.options.map(()=>[]);const byGroup=q.options.map(()=>({staff:[],member:[]}));if(h.voided||s.voided)return {key,groups,grouped,byGroup,available:true,voided:true};
 for(const [id,p] of Object.entries(r.players||{})){const v=r.reviews?.[id]?.[i];if(!v||!['correct','wrong'].includes(v.status)||!Array.isArray(v.choice))continue;const a=v.choice;if((q.type==='複選題'?a.length<1:a.length!==(q.type==='排序題'?q.options.length:1))||new Set(a).size!==a.length||a.some(n=>!Number.isInteger(n)||n<0||n>=groups.length))continue;for(const n of q.type==='複選題'?a:[a[0]]){const name=String(p.name||'');groups[n].push(name);if(grouped)byGroup[n][p.staff===true?'staff':'member'].push(name);}}
 // Never display partial or inconsistent private names as a confirmed list.
 return {key,groups,grouped,byGroup,available:groups.every((g,n)=>g.length===Number(counts[n])&&(!grouped||byGroup[n].staff.length+byGroup[n].member.length===g.length)),voided:false};
}
// V21.1: complete sorting combinations. The public projection contains counts only.
const validOrder=(a,n)=>Array.isArray(a)&&a.length===n&&new Set(a).size===n&&a.every(v=>Number.isInteger(v)&&v>=0&&v<n);
const orderKey=a=>a.join('-');
const orderOf=k=>k.split('-').map(Number);
const sortedRows=rows=>rows.sort((a,b)=>b.count-a.count||a.key.localeCompare(b.key));
const emptyBucket=()=>({staff:[],member:[]});
function checkedSortRows(counts,q,stats,solution,first){
 const n=q?.options?.length;
 if(!Number.isInteger(n)||n<2||n>4||!stats||!validOrder(solution,n)||!Array.isArray(first)||first.length!==n||!counts||typeof counts!=='object'||Array.isArray(counts))return null;
 if(!['eligible','correct','wrong','missed'].every(k=>Number.isInteger(stats[k])&&stats[k]>=0)||stats.eligible!==stats.correct+stats.wrong+stats.missed)return null;
 const rows=[],firstCounts=Array(n).fill(0),correctKey=orderKey(solution);let total=0,correct=0;
 for(const [key,count] of Object.entries(counts)){
  if(!/^[0-3](?:-[0-3])+$/.test(key)||!Number.isInteger(count)||count<=0)return null;
  const order=orderOf(key);if(!validOrder(order,n))return null;
  rows.push({key,order,count,correct:key===correctKey});total+=count;firstCounts[order[0]]+=count;if(key===correctKey)correct+=count;
 }
 if(total!==stats.correct+stats.wrong||correct!==stats.correct||firstCounts.some((v,i)=>v!==first[i]))return null;
 return {rows:sortedRows(rows),total,eligible:stats.eligible};
}
export function settledSortingNames(r){
 const s=r?.state,i=s?.index,h=r?.history?.[i],q=h?.question;
 if(q?.type!=='排序題'||h.unsettled)return null;
 const key=revealKey(s),grouped=s.grouped===true;
 if(h.voided||s.voided)return {key,grouped,available:true,voided:true,rows:[],total:0,eligible:0};
 const solution=h.solution||s.solution;
 if(!Array.isArray(q.options)||!validOrder(solution,q.options.length))return {key,grouped,available:false};
 const counts={},names={},byGroup={};let bad=false;
 for(const [id,reviews] of Object.entries(r.reviews||{})){
  const v=reviews?.[i];if(!v||!['correct','wrong'].includes(v.status))continue;
  const p=r.players?.[id];if(!p||!validOrder(v.choice,q.options.length)||(p.joinedIndex??0)>i||(grouped&&typeof p.staff!=='boolean')||typeof p.name!=='string'||!p.name){bad=true;continue;}
  const k=orderKey(v.choice);if((v.status==='correct')!==(k===orderKey(solution)))bad=true;
  counts[k]=(counts[k]||0)+1;(names[k]||=[]).push(p.name);(byGroup[k]||=emptyBucket())[p.staff===true?'staff':'member'].push(p.name);
 }
 const checked=checkedSortRows(counts,q,h.stats||s.stats,h.solution||s.solution,h.distribution||s.distribution);
 if(bad||!checked)return {key,grouped,available:false};
 return {key,grouped,available:true,voided:false,...checked,rows:checked.rows.map(row=>({...row,names:names[row.key],byGroup:byGroup[row.key]}))};
}
// Used only inside the already-existing host transaction, including legacy room recovery.
export function publishSortingDistribution(r){
 const s=r.state;
 if(s.question?.type!=='排序題'||!['reveal','rank','final','review'].includes(s.stage)||s.voided){delete s.sortDistribution;return;}
 const h=r.history?.[s.index];if(!h||h.unsettled||h.voided){delete s.sortDistribution;return;}
 const cache=settledSortingNames(r);
 if(!cache?.available||cache.voided){delete s.sortDistribution;return;}
 s.sortDistribution={version:1,counts:Object.fromEntries(cache.rows.map(row=>[row.key,row.count]))};
}
export function sortingStatsHtml(s,host,cache,opened=new Set()){
 const title=ArenaRich.cardHeading('list','各排序組合作答統計');
 const wrap=body=>`<div class="panel arena-info-card distribution-panel sorting-distribution-panel">${title}<div class="arena-info-body">${body}</div></div>`;
 if(s.voided)return wrap('<p class="muted sorting-summary">本題已作廢，不列入統計。</p>');
 const pub=s.sortDistribution?.version===1?checkedSortRows(s.sortDistribution.counts||{},s.question,s.stats,s.solution,s.distribution):null;
 const confirmed=host&&cache?.key===revealKey(s)&&cache.available&&!cache.voided&&cache.grouped===(s.grouped===true)?cache:null;
 // Older settled rooms can use the private confirmed cache while the host restores them.
 const data=pub||(!s.sortDistribution?confirmed:null);
 if(!data)return wrap('<p class="muted sorting-summary">目前尚無可核對的完整排序統計。</p>');
 const namesOK=confirmed&&confirmed.rows.length===data.rows.length&&data.rows.every(row=>confirmed.rows.some(c=>c.key===row.key&&c.count===row.count));
 const rows=data.rows.map((row,i)=>{
  const label=row.order.map(n=>'ABCD'[n]).join(' → '),open=opened.has(i),privateRow=namesOK?confirmed.rows.find(c=>c.key===row.key):null;
  const seq=row.order.map((n,j)=>`${j?'<span class="sorting-combination-arrow" aria-hidden="true">→</span>':''}<span class="sorting-combination-token option-index-${n}"><span class="option-number">${'ABCD'[n]}</span></span>`).join('');
  const mark=row.correct?'<span class="sorting-correct" title="正確排序" aria-label="正確排序"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/></svg></span>':'';
  const panel=host?`<div class="reveal-names-panel" id="reveal-names-${i}" ${open?'':'hidden'}><span class="muted reveal-names-label">作答者名單</span>${!privateRow?'<p class="muted">目前尚無可核對的已結算名單。</p>':confirmed.grouped?groupedNames(privateRow.byGroup,'無人選擇此排序。'):nameChips(privateRow.names,'無人選擇此排序。')}</div>`:'';
  return `<div class="sorting-combination-row"><div class="line option-stat-line sorting-combination-line"><div class="sorting-combination" aria-label="${label}">${seq}${mark}</div><b>${row.count} 人</b>${host?revealArrow(i,open,`排序 ${label}`):''}</div><div class="bar"><i style="width:${100*row.count/Math.max(1,data.eligible)}%"></i></div>${panel}</div>`;
 }).join('');
 return wrap(`${rows||'<p class="muted sorting-summary">本題無有效作答。</p>'}<p class="muted sorting-summary">共 ${data.rows.length} 種排序組合・${data.total} 人作答</p>`);
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function revealArrow(i,open,label=`選項 ${'ABCD'[i]}`){return `<button type="button" class="reveal-names-toggle" data-reveal-names="${i}" data-reveal-label="${esc(label)}" aria-expanded="${open}" aria-controls="reveal-names-${i}" aria-label="${open?'收合':'展開'}${esc(label)} 作答者名單" title="${open?'收合':'展開'}作答者名單"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`}
const nameChips=(names,empty='無人選擇此選項。')=>names.length?`<div class="reveal-name-chips">${names.map(n=>`<span class="name-chip">${esc(n)}</span>`).join('')}</div>`:`<p class="muted">${esc(empty)}</p>`;
function groupedNames(bucket,empty){return `<div class="reveal-name-groups">${['staff','member'].map(g=>{const names=bucket[g];return `<section class="reveal-name-group"><div class="reveal-name-group-heading"><strong>${g==='staff'?'幹部':'部員'}</strong><span class="muted">${names.length} 人</span></div>${nameChips(names,empty)}</section>`}).join('')}</div>`}
export function revealNamesPanel(i,open,cache,s){const valid=cache?.key===revealKey(s)&&cache.available&&cache.grouped===(s.grouped===true);const names=valid?cache.groups[i]||[]:[];return `<div class="reveal-names-panel" id="reveal-names-${i}" ${open?'':'hidden'}><span class="muted reveal-names-label">作答者名單</span>${s.voided?'<p class="muted">本題已作廢，不列入統計。</p>':!valid?'<p class="muted">目前尚無可核對的已結算名單。</p>':cache.grouped?groupedNames(cache.byGroup[i]||{staff:[],member:[]}):nameChips(names)}</div>`}
export function bindRevealNames(root,opened){root.querySelectorAll('[data-reveal-names]').forEach(b=>{b.onclick=()=>{const i=Number(b.dataset.revealNames),panel=root.querySelector('#reveal-names-'+i);if(!panel)return;const open=!opened.has(i);if(open)opened.add(i);else opened.delete(i);panel.hidden=!open;b.setAttribute('aria-expanded',String(open));b.setAttribute('aria-label',`${open?'收合':'展開'}${b.dataset.revealLabel||`選項 ${'ABCD'[i]}`} 作答者名單`);b.title=`${open?'收合':'展開'}作答者名單`;}})}
