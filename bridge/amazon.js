// SellerSprite 5.0.7 hands uploads to the Amazon StyleSnap page. Only act on an assigned tab.
(async () => {
  const task = await chrome.runtime.sendMessage({action:'init'});
  if (!task?.job) return;
  const send = (action, extra={}) => chrome.runtime.sendMessage({action, job:task.job, ...extra});
  const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
  const live = async () => (await send('check'))?.job === task.job;
  const imageData = task.image || (await send('init'))?.image;
  const done = message => send('done',{message});
  const progress = message => send('progress',{message});
  try {
    if (task.phase === 'home') {
      // SellerSprite 5.0.7's own upload handler stores the image in Amazon
      // localStorage and navigates to StyleSnap. Use that stable contract first;
      // it avoids depending on when the extension's Vue popover mounts.
      await progress('正在打开 Amazon 图搜…');
      if (!(await send('upload'))?.ok) return;
      localStorage.setItem('uploadedImage', task.image);
      location.assign(location.origin + '/stylesnap');
      return;
    }
    if (task.phase !== 'result') return;
    await progress('等待 Amazon 图搜结果…');
    // If the official extension did not consume uploadedImage, inject its exact
    // StyleSnap #file input as a fallback. This keeps the workflow automatic.
    const injectFallback = async () => {
      if (!imageData || document.querySelector('.results-container .cellContainer')) return;
      const input = document.querySelector('#file');
      if (!input || input.disabled) return;
      const mime = imageData.split(';')[0].slice(5);
      const bytes = Uint8Array.from(atob(imageData.split(',')[1]), c => c.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], mime === 'image/png' ? 'search.png' : 'search.jpg', {type: mime}));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', {bubbles: true}));
    };
    await pause(2500);
    await injectFallback();
    let stable=0;
    const seen=new Set();
    for (let i=0;i<180;i++) {
      await pause(600);
      if(i%5===0 && !await live())return;
      if(document.querySelector('#captchacharacters, form[action*="validateCaptcha"]'))return done('Amazon 要求验证，已暂停本图。');
      const before=seen.size;
      for(const card of document.querySelectorAll('.results-container .cellContainer, section.tab-content .cellContainer, .results-container .results [data-asin], [data-component-type="s-search-result"], .s-main-slot .s-result-item[data-asin]')){
        const link=card.querySelector('a[href*="/dp/"], a[href*="/gp/product/"]');
        const id=card.dataset.asin || link?.href.match(/\/(?:dp|gp\/product)\/(B[A-Z0-9]{9})(?:[/?#]|$)/i)?.[1];
        if(/^B[A-Z0-9]{9}$/i.test(id))seen.add(id.toUpperCase());
      }
      if(!seen.size)continue;
      if(before!==seen.size){
        const ack=await send('collect',{ids:[...seen]});
        if(!ack?.count)return;
      }
      // Never scroll: StyleSnap can append another page on reaching the bottom.
      stable = before===seen.size ? stable+1 : 0;
      if(stable>=5)return done('');
    }
    return done('StyleSnap 未返回可识别的商品或加载超时，未将首页推荐当作图搜结果。');
  } catch (error) { await done('图搜中断：'+error.message); }
})().catch(console.warn);
