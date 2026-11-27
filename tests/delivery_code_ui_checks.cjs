const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {test} = require('node:test');
const qrcode = require('../vendor/qrcode-generator-2.0.4.js');
global.window = {};
const ZXing = require('../vendor/zxing-browser-0.2.1.min.js');
const source = fs.readFileSync('delivery-codes.js','utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

function element(tag) {
  return {tag,handlers:{},children:[],hidden:false,disabled:false,value:'',textContent:'',isConnected:true,
    append(...items){this.children.push(...items);}, replaceChildren(...items){this.children=items;},
    setAttribute(name,value){this[name]=value;}, addEventListener(name,fn){this.handlers[name]=fn;},
    remove(){this.isConnected=false;}, focus(){this.focused=true;},
    close(){this.open=false;this.handlers.close?.();}, showModal(){this.open=true;}};
}
function fixture({readerClass,secure=true}={}) {
  const events={},documentEvents={},requests=[],dialogs=[],head=element('head'),body=element('body');
  let answer={ok:true,json:async()=>({orderId:1,trackingCode:'A123456789',status:'on_delivery'})};
  const context={URL,URLSearchParams,Blob,setTimeout,clearTimeout,navigator:{mediaDevices:{getUserMedia(){}}},
    window:{location:{origin:'https://apex.example.test'},isSecureContext:secure,qrcode,
      ZXingBrowser:readerClass?{BrowserQRCodeReader:readerClass}:undefined,
      addEventListener:(name,fn)=>events[name]=fn,removeEventListener:name=>delete events[name]},
    document:{head,body,hidden:false,activeElement:element('button'),
      addEventListener:(name,fn)=>documentEvents[name]=fn,removeEventListener:name=>delete documentEvents[name],
      createElement(tag){
        const node=element(tag);
        if(tag==='dialog') {
          const selectors={};
          for(const key of ['video','[data-camera]','[data-stop]','[data-image]','form','[role="status"]','[data-close]']) selectors[key]=element(key);
          const inputs={input:element('input'),button:element('button')};
          selectors.form.querySelector=selector=>inputs[selector];
          node.querySelector=selector=>selectors[selector];
          node.selectors=selectors;node.formInputs=inputs;dialogs.push(node);
        }
        return node;
      }},
    fetch:async(url,options)=>{requests.push({url,options});return typeof answer==='function'?answer():answer;}};
  vm.createContext(context);vm.runInContext(source,context);
  return {api:context.window.DeliveryCodes,context,requests,dialogs,events,documentEvents,head,
    response(value){answer=value;}};
}
test('labels encode only the canonical tracking URL and can be decoded by the bundled scanner',async()=>{
  const f=fixture();
  const svg=await f.api.labelSvg('A123456789','<img onerror=alert(1)>');
  assert.match(svg,/fill="#fff"/);
  assert(!svg.includes('<img onerror'));
  assert(svg.includes('&lt;img onerror=alert(1)&gt;'));
  const extent=Number(svg.match(/viewBox="0 0 (\d+) \1"/)[1]);
  const scale=6,size=extent*scale,pixels=new Uint8ClampedArray(size*size*4).fill(255);
  for(const match of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    for(let y=Number(match[2])*scale;y<(Number(match[2])+1)*scale;y++) {
      for(let x=Number(match[1])*scale;x<(Number(match[1])+1)*scale;x++) {
        const at=(y*size+x)*4;pixels[at]=pixels[at+1]=pixels[at+2]=0;
      }
    }
  }
  const canvas={width:size,height:size,getContext:()=>({getImageData:()=>({data:pixels})})};
  const decoded=new ZXing.BrowserQRCodeReader().decodeFromCanvas(canvas).getText();
  assert.equal(decoded,'https://apex.example.test/track.html?code=A123456789');
  assert.equal(f.api.parse(decoded),'A123456789');
  assert.equal(f.requests.length,0,'QR generation and decoding must be local');
});
test('only raw tracking codes and this website’s tracking URLs are accepted',()=>{
  const f=fixture();
  assert.equal(f.api.parse(' a123456789 '),'A123456789');
  for(const value of ['javascript:alert(1)','https://evil.test/track.html?code=A123456789',
    'https://apex.example.test/admin.html?code=A123456789','https://apex.example.test/track.html?code=%3Cscript%3E']) {
    assert.throws(()=>f.api.parse(value));
  }
});
test('manual scanning works without loading the camera library; unknown codes remain retryable',async()=>{
  const f=fixture();const result=f.api.scan('vendor');const dialog=f.dialogs[0];
  f.response({ok:false,json:async()=>({error:'This delivery is not available in your account.'})});
  dialog.formInputs.input.value='A123456789';dialog.selectors.form.handlers.submit({preventDefault(){}});await tick();
  assert(dialog.open);assert.match(dialog.selectors['[role="status"]'].textContent,/not available/);
  assert.equal(dialog.formInputs.button.disabled,false);
  f.response({ok:true,json:async()=>({orderId:1,trackingCode:'A123456789'})});
  dialog.selectors.form.handlers.submit({preventDefault(){}});
  assert.equal((await result).orderId,1);
  assert(f.requests.every(request=>request.options.cache==='no-store'&&!request.options.method));
  assert.equal(f.head.children.length,0);
});
test('camera access is requested only after starting; denied and insecure cameras offer manual/image alternatives',async()=>{
  let calls=0;
  class Reader {async decodeFromConstraints(){calls++;const error=new Error('denied');error.name='NotAllowedError';throw error;}}
  const f=fixture({readerClass:Reader});const result=f.api.scan('rider');const dialog=f.dialogs[0];
  assert.equal(calls,0);
  await dialog.selectors['[data-camera]'].handlers.click();
  assert.equal(calls,1);assert.match(dialog.selectors['[role="status"]'].textContent,/denied/);
  assert(!dialog.selectors['[data-camera]'].disabled);
  dialog.close();assert.equal(await result,null);
  const insecure=fixture({secure:false});const pending=insecure.api.scan('admin');
  await insecure.dialogs[0].selectors['[data-camera]'].handlers.click();
  assert.match(insecure.dialogs[0].selectors['[role="status"]'].textContent,/HTTPS/);
  insecure.dialogs[0].close();assert.equal(await pending,null);
});
test('closing while camera permission is pending stops both current tracks and late camera controls',async()=>{
  let grant,stops=0,tracksStopped=0;
  class Reader {decodeFromConstraints(constraints,video){
    assert.equal(constraints.audio,false);
    video.srcObject={getTracks:()=>[{stop(){tracksStopped++;}}]};
    return new Promise(resolve=>{grant=resolve;});
  }}
  const f=fixture({readerClass:Reader});const result=f.api.scan('rider');const dialog=f.dialogs[0];
  const start=dialog.selectors['[data-camera]'].handlers.click();await tick();
  dialog.close();assert.equal(await result,null);assert.equal(tracksStopped,1);
  grant({stop(){stops++;}});await start;assert.equal(stops,1);
  assert.equal(f.requests.length,0);
});
test('a camera match performs a role-scoped lookup without completing a delivery',async()=>{
  let decode,stops=0;
  const control={stop(){stops++;}};
  class Reader {async decodeFromConstraints(constraints,video,callback){decode=callback;return control;}}
  const f=fixture({readerClass:Reader});const result=f.api.scan('rider');const dialog=f.dialogs[0];
  await dialog.selectors['[data-camera]'].handlers.click();
  decode({getText:()=>f.api.trackingUrl('A123456789')},null,control);
  assert.equal((await result).trackingCode,'A123456789');assert(stops>=1);
  assert.equal(f.requests.length,1);assert.match(f.requests[0].url,/context=rider/);
  assert(!f.requests[0].options.method);
});
test('hiding a page stops scanning and label images are decoded locally',async()=>{
  let stops=0,source;
  class Reader {
    async decodeFromConstraints(){return {stop(){stops++;}};}
    async decodeFromImageUrl(url){source=url;return {getText:()=> 'A123456789'};}
  }
  const f=fixture({readerClass:Reader});const result=f.api.scan('admin');const dialog=f.dialogs[0];
  await dialog.selectors['[data-camera]'].handlers.click();
  f.context.document.hidden=true;f.documentEvents.visibilitychange();assert.equal(stops,1);
  const input=dialog.selectors['[data-image]'];
  const file=new Blob(['local image'],{type:'image/png'});
  input.files=[file];await input.handlers.change();
  assert.equal((await result).trackingCode,'A123456789');
  assert.match(source,/^blob:/);assert.equal(f.requests.length,1);
  assert(f.requests[0].url.startsWith('/api/deliveries/scan?'));
});
