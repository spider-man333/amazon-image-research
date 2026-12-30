importScripts('markets.js');
const store=chrome.storage.session, home='http://127.0.0.1:18765';
const current=async()=> (await store.get('task')).task;
const notify=(t,msg)=>chrome.tabs.sendMessage(t.ui,{...msg,job:t.job}).catch(()=>{});
async function finish(t,message,action='done'){
  await store.clear();
  if(!message && t.ids.length){
    for(const id of new Set([t.tab,t.startTab]))await chrome.tabs.remove(id).catch(()=>{});
  }
  await chrome.tabs.update(t.ui,{active:true}).catch(()=>{});
  await notify(t,{action,ids:t.ids,message});
}
async function handle(m,s){
  const tab=s.tab?.id;
  if(!tab || s.frameId!==0)return;
  const url=new URL(s.url);
  let t=await current();
  if(url.origin===home){
    if(m.action==='ping')return {pong:true,firstPage:true,bridgeVersion:'1.2.0'};
    if(m.action==='stop'){
      if(t?.ui===tab && t.job===m.job)await finish(t,'已停止');
      return;
    }
    if(m.action!=='start'||!Object.hasOwn(markets,m.market)||!/^data:image\/(jpeg|png);base64,/.test(m.image)||m.image.length>6000000)return {error:'图片或图搜站点不合法'};
    if(t && Date.now()-t.started<600000)return {error:'另一个图搜任务正在运行。'};
    const origin='https://www.amazon.'+markets[m.market];
    const target=await chrome.tabs.create({url:'about:blank',active:true,windowId:s.tab.windowId});
    t={ui:tab,origin,job:m.job,startTab:target.id,tab:target.id,window:s.tab.windowId,started:Date.now(),phase:'home',ids:[]};
    await store.set({task:t,image:m.image});
    await chrome.tabs.update(t.tab,{url:origin+'/'});
    return {ok:true};
  }
  if(!t || url.origin!==t.origin || Date.now()-t.started>600000 || t.window!==s.tab.windowId)return;
  if(m.action==='init'){
    if(t.phase==='waiting' && /^\/stylesnap\/?$/.test(url.pathname) && !url.searchParams.has('q') && Date.now()-t.uploaded<45000){
      t.tab=tab;t.phase='result';await store.set({task:t});
    }
    if(t.tab!==tab)return;
    if(t.phase==='home')return {job:t.job,phase:'home',image:(await store.get('image')).image};
    if(t.phase==='result' && /^\/(stylesnap|s)(?:\/|$)/.test(url.pathname)){
      if(Number(url.searchParams.get('page'))>1)return finish(t,'已停止加载后续页面');
      return {job:t.job,phase:t.phase,image:(await store.get('image')).image};
    }
    return;
  }
  if(m.job!==t.job || t.tab!==tab)return;
  if(m.action==='check')return {job:t.job};
  if(m.action==='upload' && t.phase==='home'){
    t.phase='waiting';t.uploaded=Date.now();await store.set({task:t});return {ok:true};
  }
  if(m.action==='progress')return notify(t,{action:'progress',message:m.message});
  if(m.action==='collect' && t.phase==='result'){
    t.ids=[...new Set([...t.ids,...m.ids.filter(id=>/^B[0-9A-Z]{9}$/.test(id))])];
    await store.set({task:t});
    await notify(t,{action:'progress',message:`已收集 ${t.ids.length} 个 ASIN`});
    return {count:t.ids.length};
  }
  if(m.action==='done')await finish(t,m.message);
}
let chain=Promise.resolve();
chrome.runtime.onMessage.addListener((m,s,reply)=>{
  chain=chain.then(()=>handle(m,s)).then(reply,err=>reply({error:err.message}));return true;
});
chrome.tabs.onRemoved.addListener(id=>{
  chain=chain.then(async()=>{
    const t=await current();
    if(t?.ui===id)await store.clear();
    else if(t?.tab===id)await finish(t,'图搜页关闭，已保留收集到的 ASIN。');
  }).catch(console.warn);
});
