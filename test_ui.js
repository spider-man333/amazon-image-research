// No Amazon traffic, user images, or SellerSprite quota required.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const src=fs.readFileSync('app.js','utf8');
const amazon=fs.readFileSync('bridge/amazon.js','utf8');
const html=fs.readFileSync('index.html','utf8');
const a='B012345678', b='B012345679';

test('StyleSnap: capture unique first-page ASINs without scroll or paging',async()=>{
  const sent=[];
  const runtime={async sendMessage(msg){sent.push(msg);return {job:'id',phase:'result',count:2}}};
  const document={querySelector:s=>s.includes('next')?{href:'https://www.amazon.com/stylesnap?page=2'}:null,
    querySelectorAll:()=>[a,b,b].map(id=>({dataset:{},querySelector:()=>({href:'https://www.amazon.com/dp/'+id})}))};
  await vm.runInNewContext(amazon,{document,chrome:{runtime},setTimeout:cb=>cb(),console});
  assert.deepEqual([...sent.find(m=>m.action==='collect').ids],[a,b]);
  assert.equal(sent.at(-1).action,'done');assert.equal(sent.at(-1).message,'');
  assert(!sent.some(m=>m.action==='paging'));
});

function page(){
  const el=()=>({value:'',textContent:'',checked:false,classList:{toggle(){},remove(){}},addEventListener(){},setAttribute(){},replaceChildren(){},append(){},add(){}});
  const nodes=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>['#'+m[1],el()]));
  const document={querySelector:s=>nodes[s],querySelectorAll:()=>[],createElement:el};
  nodes['#allDetails'].checked=true;
  const calls=[];
  const fetch=async(path,{body})=>{
    if(path==='/api/health')return {ok:true,json:()=>({missing:[]})};
    const p=JSON.parse(body);calls.push(p);
    const data={billing:{chargedUnits:1,remainingUnits:500}};
    if(p.kind==='base')data.items=p.ids.map(asin=>({asin,parent:a}));
    if(p.kind==='words')Object.assign(data,{items:[{keyword:'lamp',ppc:{exact:{value:0}}}],page:{hasMore:true,nextCursor:100}});
    if(p.kind==='bids')data.items=[{keyword:'LAMP',phrasePpc:1.75,exactPpc:1,broadPpc:2}];
    return {ok:true,json:()=>data};
  };
  let receive,starts=0;
  const location={origin:'http://127.0.0.1:18765'};
  const window={addEventListener:(name,cb)=>receive=cb,postMessage:m=>{
    const reply=m.action==='ping'?{action:'pong',firstPage:true}:{action:'done',ids:starts++?[b,a]:[a,a],job:m.job};
    receive({origin:location.origin,source:window,data:{from:'research-bridge',...reply}});
  }};
  class FileReader {readAsDataURL(){this.result='data:image/png;base64,abc';this.onload()}}
  const ctx=vm.createContext({document,location,window,FileReader,Option:class{},fetch,crypto:require('node:crypto'),setTimeout:()=>1,clearTimeout(){},confirm(){throw Error('unexpected confirmation')}});
  const run=s=>vm.runInContext(s,ctx);
  run(src);return {nodes,run,calls};
}
test('two images automatically query unique ASINs and reuse parent and supplemental bids',async()=>{
  const {run,nodes,calls}=page();nodes['#supplement'].checked=true;
  run(`files.push({file:{name:'1'},note:{}},{file:{name:'2'},note:{}})`);
  await nodes['#imageSearch'].onclick();
  assert.deepEqual(calls[0].ids,[a,b]);
  assert.equal(calls.filter(x=>x.kind==='parent').length,1);
  assert.equal(calls.filter(x=>x.kind==='bids').length,1);
  assert.equal(calls.filter(x=>x.kind==='words').length,2);
  assert.equal(run(`products.get('${b}').words.items[0].ppc.exact.value`),0);
  assert.equal(run(`products.get('${a}').words.items[0].ppc.phrase.value`),1.75);
  assert.equal(run(`products.get('${a}').source.length`),2);
  assert.equal(run('busy'),false);
});
test('supplement is opt-in; absent prices are not zero',async()=>{
  const {run,nodes,calls}=page();run(`files.push({file:{name:'1'},note:{}})`);await nodes['#imageSearch'].onclick();
  assert(!calls.some(x=>x.kind==='bids'));
  assert.match(run('bidCell(null)'),/—/);assert.match(run('bidCell({value:0})'),/0.00/);
});
