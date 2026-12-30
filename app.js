'use strict';
const $=s=>document.querySelector(s);
const markets={US:'美国 com',CA:'加拿大 ca',UK:'英国 co.uk',DE:'德国 de',JP:'日本 co.jp',FR:'法国 fr',IT:'意大利 it',ES:'西班牙 es',AU:'澳大利亚 com.au',MX:'墨西哥 com.mx',BR:'巴西 com.br',AE:'阿联酋 ae',IN:'印度 in'};
let imageMode=true;
const supported=new Set(['US','UK','DE','FR','IT','ES','JP','IN']);
for(const [code,label] of Object.entries(markets)) $('#market').add(new Option(label.split(' ')[0]+' · '+code+(supported.has(code)?'':'（仅 ASIN）'),code));
const files=[], products=new Map(), sources=new Map();
let ready=false, busy=false, cancelled=false, active=null, charged=0, uncertain=false, remaining=null, site='US', currentHistoryId=null;
const valid=id=>/^B[0-9A-Z]{9}$/.test(id);
const ids=()=>[...new Set($('#asins').value.toUpperCase().match(/\bB[A-Z0-9]{9}\b/g)||[])];
const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>Number.isFinite(x)?x.toLocaleString('zh-CN'):'—';
const pct=x=>Number.isFinite(x)?(100*x).toFixed(2)+'%':'—';
const bidTypes=['exact','phrase','broad'];
let selectedPpc='exact';
const price=x=>Number.isFinite(x)?x.toFixed(2):'—';
const quote=(k,type)=>type==='bid'?k.bid:k.ppc?.[type];
const norm=s=>s.trim().toLowerCase();
const bidCache=new Map();
function mergeBids(k,row){
  if(!row || row.resultStatus==='no_data')return;
  for(const type of [...bidTypes,'bid']){
    if(Number.isFinite(quote(k,type)?.value))continue;
    const key=type==='bid'?'bid':type+'Ppc', suffix=key[0].toUpperCase()+key.slice(1);
    if(!Number.isFinite(row[key]))continue;
    const bid={value:row[key],min:row[type==='bid'?'bidMin':'min'+suffix],max:row[type==='bid'?'bidMax':'max'+suffix],source:'keyword_batch_info',month:row.month};
    if(type==='bid')k.bid=bid;else (k.ppc??={})[type]=bid;
  }
}
async function supplement(words){
  const missing=new Map();
  for(const k of words){
    if(!k.keyword?.trim() || bidTypes.every(t=>Number.isFinite(quote(k,t)?.value)))continue;
    const key=norm(k.keyword);
    if(!bidCache.has(key))missing.set(key,k.keyword.trim());
  }
  const pending=[...missing.values()];
  for(let i=0;i<pending.length&&!cancelled;i+=20){
    const keywords=pending.slice(i,i+20);
    const batch=await lookup('bids',keywords);
    if(!batch)break;
    for(const word of keywords)bidCache.set(norm(word),null);
    for(const row of batch.items||[])if(row.keyword)bidCache.set(norm(row.keyword),{...row,month:batch.month});
  }
  for(const k of words)if(k.keyword)mergeBids(k,bidCache.get(norm(k.keyword)));
}
const status=text=>$('#resultStatus').textContent=text;
function warn(text){const el=document.createElement('div');el.className='alert';el.textContent=text;$('#alerts').append(el)}
function plan(){
  const n=ids().length,deep=$('#allDetails').checked;
  const extra=deep&&($('#allPages').checked||$('#supplement').checked);
  const estimate=imageMode?`每 40 件查询一次基础资料，每件最多再请求 ${deep?5:1} 次`:`${n} 件 · 预计最多 ${Math.ceil(n/40)+n*(deep?5:1)} 次基础及首屏请求`;
  $('#plan').textContent=estimate+(extra?'，翻页或补查另计':'')+'。分析消耗卖家精灵额度。';
  $('#allPages').disabled=$('#supplement').disabled=busy||!deep;
  $('#imageSearch').hidden=busy||!imageMode;
  $('#research').hidden=busy||imageMode;
  $('#stop').hidden=!busy;
}
function mode(image){
  imageMode=image;
  $('#byImage').setAttribute('aria-pressed',image);$('#byId').setAttribute('aria-pressed',!image);
  $('#imagePane').hidden=$('#firstPage').hidden=!image;$('#asinPane').hidden=image;
  if(!products.size)status(image?'等待添加图片':'等待输入 ASIN');
  plan();
}
$('#byImage').onclick=()=>mode(true);$('#byId').onclick=()=>mode(false);
function lock(value){
  busy=value;
  for(const e of document.querySelectorAll('.setup button,.setup input,.setup textarea,.setup select,#connect'))if(e.id!=='stop')e.disabled=value;
  plan();
}
function reset(){
  products.clear();charged=0;remaining=null;uncertain=false;bidCache.clear();
  $('#charged').textContent=$('#remaining').textContent='—';$('#alerts').replaceChildren();
  $('#count').textContent='0';
  $('#results').innerHTML='<div class="empty"><svg><use href="#lens"/></svg><b>暂无商品</b><p>图搜结果会按 ASIN 去重，并自动查询销量、价格和流量词。</p></div>';
  $('#export').disabled=$('#json').disabled=$('#saveHistory').disabled=true;
}
$('#market').onchange=()=>{reset();sources.clear();site=$('#market').value;$('#asins').value='';for(const f of files)f.note.textContent='';mode(imageMode)};
$('#asins').oninput=$('#allDetails').onchange=$('#allPages').onchange=$('#supplement').onchange=plan;
reset();plan();
async function api(path,body){
  const response=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();
  if(path==='query'){
    const bill=data.billing||{};
    if(Number.isFinite(bill.chargedUnits))charged+=bill.chargedUnits;else uncertain=true;
    remaining=bill.remainingUnits??null;
    $('#charged').textContent=(uncertain?'已知 ':'')+charged;$('#remaining').textContent=fmt(remaining);
  }
  if(!response.ok)throw Error(data.error||'查询失败');return data;
}
async function health(){
  try{const j=await api('health',{});$('#connect').classList.toggle('ok',!j.missing.length);$('#connectionText').textContent=j.missing.length?'缺少工具：'+j.missing.join(', '):`MCP 已连接`}
  catch{$('#connect').classList.remove('ok');$('#connectionText').textContent='MCP 未连接 · 点击重试'}
}
$('#connect').onclick=health;health();
function historyTime(value){try{return new Date(value).toLocaleString('zh-CN',{hour12:false})}catch{return value||''}}
async function historyApi(path,options={}){
  const r=await fetch(path,options),j=await r.json();
  if(!r.ok)throw Error(j.error||'历史记录操作失败');return j;
}
async function loadHistoryList(){
  try{const j=await historyApi('/api/history');const list=$('#historyList');
    list.innerHTML=j.items.length?j.items.map(x=>`<article class="historyItem"><div><b>${esc(x.title)}</b><small>${historyTime(x.updatedAt||x.createdAt)} · ${x.itemCount||0} 件 · 扣次 ${x.charged??'—'}</small></div><div><button class="openHistory" data-id="${x.id}">打开</button><button class="deleteHistory" data-id="${x.id}" aria-label="删除">删除</button></div></article>`).join(''):'<div class="empty"><b>还没有历史记录</b><p>完成一次图搜分析后，点击“保存本次”。</p></div>';
  }catch(e){$('#historyList').innerHTML=`<div class="alert">${esc(e.message)}</div>`}
}
$('#historyBtn').onclick=async()=>{$('#historyDialog').showModal();await loadHistoryList()};$('#closeHistory').onclick=()=>$('#historyDialog').close();
$('#historyList').onclick=async e=>{
  const id=e.target.dataset.id;if(!id)return;
  if(e.target.classList.contains('deleteHistory')){if(confirm('删除这条本地历史记录？')){await historyApi('/api/history/'+id,{method:'DELETE'});await loadHistoryList()};return}
  if(e.target.classList.contains('openHistory')){const record=await historyApi('/api/history/'+id);restoreHistory(record);$('#historyDialog').close()}
};
function restoreHistory(record){
  reset();site=record.market||'US';$('#market').value=site;currentHistoryId=record.id;charged=record.charged||0;remaining=record.remaining??null;$('#charged').textContent=charged;$('#remaining').textContent=fmt(remaining);products.clear();
  for(const item of record.items||[])products.set(item.asin,item);render();status(`已打开历史 · ${record.title} · ${historyTime(record.updatedAt||record.createdAt)}`);mode(false);
}
async function autoSaveHistory(){
  if(!products.size)return;
  const title=`${site} 图搜 ${new Date().toLocaleString('zh-CN',{hour12:false})}`;
  try{const j=await historyApi('/api/history',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:currentHistoryId,title,market:site,charged,remaining,items:[...products.values()]})});currentHistoryId=j.id;status(`分析完成 · 已自动保存历史`)}catch(e){warn('自动保存历史失败：'+e.message)}
}
async function saveHistory(){
  if(!products.size)return warn('没有可保存的商品研究结果。');
  const title=prompt('给这次研究起个名称：',`${site} 图搜研究 ${new Date().toLocaleDateString('zh-CN')}`);if(!title)return;
  try{const j=await historyApi('/api/history',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:currentHistoryId,title,market:site,charged,remaining,items:[...products.values()]})});currentHistoryId=j.id;status(`已保存历史 · ${title}`);await loadHistoryList()}catch(e){warn(e.message)}
}
$('#saveHistory').onclick=saveHistory;
function addFiles(list){
  if(busy)return;
  for(const file of list){
    if(!['image/png','image/jpeg'].includes(file.type)||!file.size||file.size>4194304){warn(`${file.name} 未添加，请使用 4 MB 以内的 JPG 或 PNG。`);continue}
    const url=URL.createObjectURL(file), box=document.createElement('div');box.className='preview';
    box.innerHTML=`<img src="${url}" alt=""><div>${esc(file.name)}<small></small></div><button aria-label="移除">×</button>`;
    const entry={url,file,note:box.querySelector('small')};files.push(entry);
    box.querySelector('button').onclick=()=>{files.splice(files.indexOf(entry),1);URL.revokeObjectURL(url);box.remove()};
    $('#previews').append(box);
  }
}
$('#drop').onclick=()=>$('#fileInput').click();$('#fileInput').onchange=e=>{addFiles(e.target.files);e.target.value=''};
for(const event of ['dragover','dragleave','drop'])$('#drop').addEventListener(event,e=>{e.preventDefault();e.currentTarget.classList.toggle('drag',event==='dragover');if(event==='drop')addFiles(e.dataTransfer.files)});
const post=(action,payload={})=>window.postMessage({from:'research-ui',action,...payload},location.origin);
window.addEventListener('message',e=>{
  if(e.source!==window||e.origin!==location.origin||e.data?.from!=='research-bridge')return;
  const m=e.data;
  if(m.action==='pong'){ready=m.firstPage===true;$('#bridge').classList.toggle('ok',ready);$('#bridge').textContent=ready?`图搜已连接 · v${m.bridgeVersion||'1.2.0'}`:'请重启项目浏览器';return}
  if(!active||m.job!==active.job)return;
  if(m.action==='progress')status(m.message);
  if(['done','error'].includes(m.action))active.finish(m);
});post('ping');
setTimeout(()=>{if(!ready&&$('#bridge').textContent==='检测图搜助手')$('#bridge').textContent='图搜未连接'},2000);
async function find(entry){
  const image=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('图片读取失败'));r.readAsDataURL(entry.file)});
  if(cancelled)return;
  const job=crypto.randomUUID();
  const result=await new Promise(resolve=>{
    const timer=setTimeout(()=>{post('stop',{job});resolve({message:'等待超时，请手动检查图搜页'})},600000);
    active={job,finish:m=>{clearTimeout(timer);resolve(m)}};
    post('start',{market:site,image,job});
  });
  active=null;
  const found=[...new Set((result.ids||[]).filter(valid))];
  for(const asin of found){if(!sources.has(asin))sources.set(asin,[]);sources.get(asin).push(entry.file.name)}
  $('#asins').value=[...sources.keys()].join('\n');$('#count').textContent=sources.size;plan();
  entry.note.textContent=`${found.length} 件 · ${result.message||'已收集'}`;
  if(result.message)warn(entry.file.name+'：'+result.message);
}
$('#imageSearch').onclick=async()=>{
  if(!files.length)return warn('请先添加图片。');
  if(!supported.has(site))return warn('当前站点仅支持 ASIN 查询。');
  if(!ready)return warn('请使用项目专用浏览器。若图搜助手已安装，请重启专用浏览器或重新加载助手，再刷新研究台。');
  reset();currentHistoryId=null;sources.clear();$('#asins').value='';cancelled=false;lock(true);
  for(const f of files)f.note.textContent='排队中';
  try{
    for(const [i,f] of files.entries()){
      if(cancelled)break;status(`图搜 ${i+1}/${files.length} · ${f.file.name}`);f.note.textContent='正在图搜';try{await find(f)}catch(e){f.note.textContent='图搜失败';warn(f.file.name+'：'+e.message)}
    }
    status(`${cancelled?'已停止':'图搜结束'}，第一页共 ${ids().length} 个候选 ASIN。`);
    if(!cancelled && ids().length) await research(true);
  }catch(e){warn(e.message)}finally{lock(false)}
};
$('#stop').onclick=()=>{cancelled=true;if(active){post('stop',{job:active.job});active.finish({message:'已停止'})}status('正在停止，已发出的请求仍会结算')};

async function lookup(kind,id,all=false){
  let cursor=0,result;
  do{
    if(cancelled)break;
    try{
      const j=await api('query',kind==='bids'?{kind,market:site,keywords:id}:{kind,market:site,ids:Array.isArray(id)?id:[id],cursor});
      if(!result)result=j;
      else{result.items=(result.items||[]).concat(j.items||[]);result.page=j.page}
      if(remaining===0){cancelled=true;warn('卖家精灵额度已用完，已停止后续查询。');break}
      if(!all||!j.page?.hasMore)break;
      if(!(j.page.nextCursor>cursor && j.page.nextCursor<3000)){result.partial=true;break}
      cursor=j.page.nextCursor;
    }catch(e){
      warn(`${id} · ${kind}：${e.message}`);
      if(result)result.partial=true;
      if(remaining===0||/额度|quota|429|401|403|连接|Failed to fetch/i.test(e.message))cancelled=true;
      break;
    }
  }while(true);
  return result;
}
async function research(automatic=false){
  const list=ids(), deep=$('#allDetails').checked, all=$('#allPages').checked;
  if(!list.length)return warn('请先图搜或粘贴以 B 开头的 10 位 ASIN。');
  if(!automatic && !confirm($('#plan').textContent+'\n确认使用卖家精灵额度查询？'))return;
  if(!automatic){reset();currentHistoryId=null;}
  lock(true);cancelled=false;const parents=new Map();
  for(const asin of list)products.set(asin,{asin,source:sources.get(asin)||[],status:'待查询'});
  try{
    for(let i=0;i<list.length&&!cancelled;i+=40){
      status(`基础资料 · ${i+1}–${Math.min(i+40,list.length)} / ${list.length}`);
      const chunk=list.slice(i,i+40),base=await lookup('base',chunk);
      for(const asin of chunk){
        const d=products.get(asin),row=base?.items?.find(x=>x.asin===asin);
        if(row)Object.assign(d,row);d.status=row?'已取基础资料':base?'库中未返回':'基础查询失败';
      }
      render();
    }
    for(const [i,asin] of list.entries()){
      if(cancelled)break;
      const d=products.get(asin), missing=[];
      status(`分析 ${i+1} / ${list.length} · ${asin}`);
      if(valid(d.parent)){
        if(!parents.has(d.parent))parents.set(d.parent,await lookup('parent',d.parent));
        d.forecast=parents.get(d.parent);if(!d.forecast)missing.push('父体');
      }
      if(deep)for(const [kind,name] of [['sales','销量'],['search','搜索'],['words','流量词'],['aba','ABA']]){
        if(cancelled)break;
        d[kind]=await lookup(kind,asin,all&&['words','aba'].includes(kind));
        if(kind==='words' && d.words?.items && $('#supplement').checked)await supplement(d.words.items);
        if(!d[kind]||d[kind].partial)missing.push(name);
      }
      if(cancelled)d.status='已中止';else if(missing.length)d.status='部分失败：'+missing.join('、');else if(d.status==='已取基础资料')d.status=deep?'已分析':'基础资料';
      render();
    }
    status(cancelled?'任务已中止 · 已保留返回数据':`查询结束 · ${list.length} 件 · 点击商品查看明细`);
    if(automatic && products.size) await autoSaveHistory();
  }catch(e){warn(e.message)}finally{render();lock(false)}
}
$('#research').onclick=()=>research(false);
function render(){
  $('#count').textContent=products.size;
  $('#export').disabled=$('#json').disabled=$('#saveHistory').disabled=false;
  $('#results').innerHTML=`<div class="tableWrap"><table class="table productTable"><thead><tr><th>商品 / 来源图</th><th>价格</th><th>上架时间</th><th>父体 30 天估算</th><th>子体 30 天</th><th>流量词</th><th>研究</th></tr></thead><tbody>${[...products.values()].map(d=>`<tr><td><div class="product">${/^https:\/\//.test(d.imageUrl)?`<a target="_blank" rel="noopener" href="${esc(d.imageUrl)}"><img loading="lazy" src="${esc(d.imageUrl)}" alt="主图"></a>`:''}<div><b>${esc(d.title||d.brand||'暂无商品档案')}</b><a target="_blank" rel="noopener" href="https://www.amazon.${markets[site].split(' ')[1]}/dp/${d.asin}">${d.asin}</a><small>${esc(d.source.join('、')||'手动输入')}</small></div></div></td><td class="number">${fmt(d.price)} ${esc(d.currency||'')}</td><td class="number">${esc(d.availableDate)}</td><td>${fmt(d.forecast?.total30)}<small>${esc(d.parent)} · ${d.forecast?.coverage??'—'}/30 天</small></td><td>${fmt(d.amzUnit)}<small>${esc(d.amzUnitDate)}</small></td><td>${fmt(d.words?.summary?.keywordCount)}<small>${esc(d.words?.items?.[0]?.keyword)}</small></td><td><button class="smallButton" data-id="${d.asin}">查看明细</button><small>${esc(d.status)}</small></td></tr>`).join('')}</tbody></table></div>`;
}
$('#results').onclick=e=>{const d=products.get(e.target.dataset.id);if(d)details(d)};
$('#close').onclick=()=>$('#detail').close();
const types={natural:'自然搜索',ac:'Amazon Choice',er:'编辑推荐',fourStar:'四星',hr:'高评分',sponsorBrand:'品牌广告',sponsorVideo:'视频广告',sp:'SP 广告',primary:'主要流量',precise:'精准',preciseLongTail:'精准长尾',effectiveConversion:'有效转化',conversionGood:'高转化',conversionStable:'稳定转化',conversionLost:'转化流失',invalid:'无效'};
function table(head,rows){
  if(!rows.length)return '<p>未查询或服务未收录</p>';
  return `<div class="tableWrap"><table class="table subtable"><thead><tr>${head.map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function chart(label,points=[]){
  points=points||[];
  const rows=points.map(p=>[p.date??p.month,p.value??p.searchVolume??null]).sort(([a],[b])=>String(a).localeCompare(String(b)));
  const values=rows.filter(r=>Number.isFinite(r[1]));
  if(!values.length)return `<h4>${esc(label)}</h4><p>暂无趋势数据</p>`;
  const max=Math.max(...values.map(x=>x[1]),1),x=i=>rows.length===1?320:75+i*525/(rows.length-1),y=v=>140-v*115/max;
  let path='',dots='',connected=false,last;
  rows.forEach(([date,v],i)=>{
    if(!Number.isFinite(v)){connected=false;return}
    const month=Number(date.slice(0,4))*12+Number(date.slice(5,7));
    const join=connected&&month===last+1;
    path+=`${join?'L':'M'}${x(i)},${y(v)} `;
    if(!join||!Number.isFinite(rows[i+1]?.[1]))dots+=`<circle cx="${x(i)}" cy="${y(v)}" r="4"/>`;
    connected=true;last=month;
  });
  return `<h4>${esc(label)}</h4><div class="plot"><output aria-live="polite">${esc(values.at(-1)[0])} · ${fmt(values.at(-1)[1])}</output><svg viewBox="0 0 640 172" role="img" aria-label="${esc(label)}">
  <path class="axis" d="M75 25H600 M75 140H600"/><text x="66" y="29" text-anchor="end">${fmt(max)}</text><text x="66" y="144" text-anchor="end">0</text>
  <text x="75" y="164">${esc(rows[0][0])}</text>${rows.length>1?`<text x="600" y="164" text-anchor="end">${esc(rows.at(-1)[0])}</text>`:''}
  <path class="series" d="${path}"/>${dots}<line visibility="hidden" class="cursor" y1="18" y2="140"/>
  ${rows.map(([date,v],i)=>`<rect tabindex="0" x="${x(i)-262.5/Math.max(1,rows.length-1)}" width="${525/Math.max(1,rows.length-1)}" height="145" data-x="${x(i)}" aria-label="${esc(date)} · ${fmt(v)}" fill="transparent"/>`).join('')}</svg></div>
  <details><summary>查看月度数据</summary>${table(['月份',label],rows)}</details>`;
}
function info(result){
  if(!result)return '未查询或查询失败';
  const period=String(result.date||result.periodEnd||'').slice(0,10);
  return `${period?period+' · ':''}已获取 ${result.items?.length||0} 条${result.page?.truncated||result.partial?' · 数据截断':result.page?.hasMore?' · 还有更多关键词':''}`;
}
function details(d){
  const series=d.sales?.series||{},typesData=d.words?.summary?.typeStats||{};
  const groups=Object.entries(typesData).filter(([key,v])=>key!=='month'&&Number.isFinite(v)).sort((a,b)=>b[1]-a[1]);
  const max=Math.max(1,...groups.map(x=>x[1]));
  const words=d.words?.items||[];
  $('#analysis').innerHTML=`<div class="detailTop"><h2>${d.asin}</h2><p class="title">${esc(d.title)}</p><p>父体 ${esc(d.parent)} · 30 天估算 ${fmt(d.forecast?.total30)}（覆盖 ${fmt(d.forecast?.coverage)} 天） · 子体 ${fmt(d.amzUnit)} · 代表变体估算 ${fmt(d.monthlySales)}</p></div>
  <nav class="detailTabs"><button data-view="keywords" aria-pressed="true">反查关键词 <span>${words.length}</span></button><button data-view="trends">销量与搜索趋势</button><button data-view="traffic">流量分布</button><button data-view="aba">ABA 反查</button></nav>
  <section id="keywords" class="view"><div class="heading"><div><h3>ASIN 反查关键词</h3><p>${esc(info(d.words))}</p></div>
  <div class="tools"><input id="searchWord" type="search" placeholder="筛选关键词" aria-label="筛选关键词"><button id="wordExport" ${words.length?'':'disabled'}>导出关键词 CSV</button></div></div>
  <div id="bidHint"></div><div id="wordTable"></div></section>
  <section id="trends" class="view" hidden>
  <h3>销量趋势</h3><p>按自然月展示。子体为亚马逊搜索页销量快照，非滚动 30 天实销合计。</p>
  <div class="plots">${['parentSales','childSales'].map((k,i)=>`<section>${chart(i?'子体月销量快照':'父体月销量',series[k])}</section>`).join('')}</div>
  <h3>核心流量词搜索趋势</h3><p>卖家精灵核心词的月度搜索量估算，不是商品被搜索的总次数。</p>
  <div class="plots">${(d.search?.keywords||[]).map(k=>`<section>${chart(k.keyword,k.trend)}</section>`).join('')||'<p>暂无核心词数据</p>'}</div>
  </section><section id="traffic" class="view" hidden><h3>近 30 天流量词分布</h3><p>共 ${fmt(d.words?.summary?.keywordCount)} 个不同词。一个词可属于多个类型，不可相加。</p>
  <div class="bars">${groups.map(([k,v])=>`<div tabindex="0" title="${esc(types[k]||k)}：${fmt(v)} 个词"><span>${esc(types[k]||k)}</span><i style="width:${v*100/max}%"></i><b>${fmt(v)}</b></div>`).join('')||'暂无分布'}</div>
  </section><section id="aba" class="view" hidden>
  <h3>ABA 月度反查</h3><p>${esc(info(d.aba))}</p>
  ${table(['关键词','中文','搜索频率排名','搜索量','点击量','购买量','购买率','点击集中度'],(d.aba?.items||[]).map(k=>[k.keyword,k.keywordCn,fmt(k.searchRank),fmt(k.searches),fmt(k.clicks),fmt(k.purchases),pct(k.purchaseRate),pct(k.monopolyClickRate)]))}</section>`;
  for(const tab of document.querySelectorAll('.detailTabs button'))tab.onclick=()=>{
    for(const el of document.querySelectorAll('.detailTabs button'))el.setAttribute('aria-pressed',el===tab);
    for(const section of document.querySelectorAll('.view'))section.hidden=section.id!==tab.dataset.view;
  };
  keywordView(words,d);
  for(const rect of document.querySelectorAll('.plot rect')){
    const line=rect.closest('svg').querySelector('line');
    rect.onfocus=rect.onmouseenter=()=>{
      line.setAttribute('visibility','visible');line.setAttribute('x1',rect.dataset.x);line.setAttribute('x2',rect.dataset.x);
      rect.closest('.plot').querySelector('output').textContent=rect.getAttribute('aria-label');
    };
    rect.onblur=rect.onmouseleave=()=>line.setAttribute('visibility','hidden');
  }
  $('#detail').showModal();$('#detail').scrollTop=0;
}
const matching={ORGANIC:'自然',ADS:'广告',PRIMARY:'主要',SP:'SP 广告',PRECISE:'精准',PRECISE_LONG_TAIL:'精准长尾',AC:'Amazon Choice'};
function bidCell(b){
  if(!Number.isFinite(b?.value))return '<span class="missing">—</span>';
  const source=b.source==='keyword_batch_info'?'<sup>*</sup>':'';
  return `<span class="bidValue min">${price(b.min)}</span><span class="bidValue current">${price(b.value)}${source}</span><span class="bidValue max">${price(b.max)}</span>`;
}
function keywordView(words,d){
  const currency=d.currency||site;
  const covered=words.filter(k=>bidTypes.some(t=>Number.isFinite(quote(k,t)?.value))).length;
  $('#bidHint').textContent=`PPC 竞价 · ${currency}　${covered}/${words.length} 词有匹配报价。当前值加粗，区间来自卖家精灵；* 为补查数据。— 表示未返回。`;
  const labels=['关键词','流量占比','月搜索量','PPC 竞价','自然排名','广告排名','周排名','购买量','购买率','竞品数','SPR'];
  const line=k=>[k.keyword,pct(k.trafficShare),fmt(k.searchVolume),price(quote(k,selectedPpc)?.value),fmt(k.bestRank),fmt(k.bestAdRank),fmt(k.searchesRank),fmt(k.purchases),pct(k.purchaseRate),fmt(k.products),fmt(k.spr)];
  let visible=words;
  const renderWords=()=>{
    const q=norm($('#searchWord').value);
    visible=words.filter(k=>norm(k.keyword||'').includes(q));
    $('#wordTable').innerHTML=visible.length?`<div class="tableWrap"><table class="table wordList"><thead><tr>${labels.map((x,i)=>i===3?`<th class="bid"><label class="bidSelect">PPC竞价<select id="ppcType" aria-label="PPC匹配类型"><option value="exact" ${selectedPpc==='exact'?'selected':''}>精准</option><option value="phrase" ${selectedPpc==='phrase'?'selected':''}>词组</option><option value="broad" ${selectedPpc==='broad'?'selected':''}>广泛</option></select></label></th>`:`<th>${x}</th>`).join('')}</tr></thead><tbody>${visible.map(k=>{
      const tags=(k.trafficWordTypes||[]).map(t=>`<span>${esc(matching[t]||t)}</span>`).join('');
      const row=line(k);
      return `<tr><td><b>${esc(k.keyword)}</b><div class="chips">${tags}</div></td><td>${row[1]}</td><td>${row[2]}</td><td class="bid">${bidCell(quote(k,selectedPpc))}</td>${row.slice(4).map(x=>`<td>${x}</td>`).join('')}</tr>`;
    }).join('')}</tbody></table></div>`:'<p class="empty">'+(q?'没有匹配的关键词':'暂无反查数据')+'</p>';
    const typeSelect=$('#ppcType');
    if(typeSelect)typeSelect.onchange=()=>{selectedPpc=typeSelect.value;renderWords()};
  };
  $('#searchWord').oninput=renderWords;renderWords();
  $('#wordExport').onclick=()=>{
    const columns=[...labels,'类型','站点币种','补查匹配项'];
    const rows=visible.map(k=>[...line(k),k.trafficWordTypes?.join(' / '),currency,[selectedPpc].filter(t=>quote(k,t)?.source==='keyword_batch_info').join('/')]);
    csv([columns,...rows],`${d.asin}-关键词`);
  };
}
function save(data,name,type,title='商品研究'){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=`${site}-${title}.${name}`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
$('#json').onclick=()=>save(JSON.stringify({site,charged,uncertain,items:[...products.values()]},null,2),'json','application/json');
$('#export').onclick=()=>{
  const rows=[['来源图','ASIN','标题','主图','价格','币种','上架时间','父ASIN','父体30天估算','估算覆盖天数','子体30天','子体统计日期','代表变体30天估算','流量词数','流量词分布','父体月销量','子体月销量快照','核心词月搜索量','反查词','ABA词','状态']];
  for(const d of products.values())rows.push([d.source.join(' / '),d.asin,d.title,d.imageUrl,d.price,d.currency,d.availableDate,d.parent,d.forecast?.total30,d.forecast?.coverage,d.amzUnit,d.amzUnitDate,d.monthlySales,d.words?.summary?.keywordCount,JSON.stringify(d.words?.summary?.typeStats),JSON.stringify(d.sales?.series?.parentSales),JSON.stringify(d.sales?.series?.childSales),JSON.stringify(d.search?.keywords),d.words?.items?.map(x=>x.keyword).join('; '),d.aba?.items?.map(x=>x.keyword).join('; '),d.status]);
  csv(rows);
};
function csv(rows,title){
  const cell=v=>'"'+String(v??'').replace(/^(?=\s*[=+@-])/u,"'").replaceAll('"','""')+'"';
  save('\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n'),'csv','text/csv;charset=utf-8',title);
};
