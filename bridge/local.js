if (location.origin === 'http://127.0.0.1:18765') {
  const send = msg => window.postMessage({from:'research-bridge', ...msg}, location.origin);
  window.addEventListener('message', async e => {
    if(e.source!==window || e.origin!==location.origin || e.data?.from!=='research-ui') return;
    const {action,market,image,job}=e.data;
    if(action==='ping')return ping();
    if(!['start','stop'].includes(action)) return;
    try {
      const result=await chrome.runtime.sendMessage({action,market,image,job});
      if(result?.error) send({action:'error',job,message:result.error});
    } catch {send({action:'error',job,message:'助手连接中断，请刷新研究台。'})}
  });
  chrome.runtime.onMessage.addListener(msg=>send(msg));
  async function ping(){
    try {const r=await chrome.runtime.sendMessage({action:'ping'});if(r?.pong)send({action:'pong',firstPage:r.firstPage,bridgeVersion:chrome.runtime.getManifest().version})} catch {}
  }
  ping();
}
