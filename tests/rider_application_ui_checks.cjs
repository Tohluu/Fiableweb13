/* Isolated DOM fixtures: no real applicants or browser accounts. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {test} = require('node:test');
const tick = () => new Promise(resolve => setImmediate(resolve));

function element(tag='div') {
  return {tag, textContent:'', hidden:false, disabled:false, value:'', children:[], handlers:{},
    append(...nodes){this.children.push(...nodes);}, appendChild(node){this.append(node);},
    replaceChildren(...nodes){this.children=nodes;}, setAttribute(name,value){this[name]=value;},
    setCustomValidity(value){this.validationMessage=value;}, focus(){this.focused=true;},
    addEventListener(event,callback){this.handlers[event]=callback;}};
}
function documentFixture() {
  const nodes = new Map();
  const get = id => {if (!nodes.has(id)) nodes.set(id,element()); return nodes.get(id);};
  return {get,document:{getElementById:get,createElement:element}};
}
function publicForm() {
  const f = documentFixture(), form=f.get('riderApplicationForm'), button=element('button');
  const answers={name:'Test Rider',phone:'08000000001',email:'',area:'Any Lagos area',experience:'1_3',
    availability:'now',notes:'',hasLicence:'yes',hasSmartphone:'yes',hasGuarantor:'yes',consent:'on'};
  form.querySelector=()=>button;
  form.querySelectorAll=()=>[f.get('guarantorYes')];
  form.elements={hasGuarantor:{value:'yes'}};
  form.reportValidity=()=>!f.get('guarantorYes').validationMessage;
  let respond = async()=>({ok:true,json:async()=>({reference:'AW-APP-TEST'})});
  const requests=[];
  const context={document:f.document,window:{crypto:{randomUUID:()=> '11111111-1111-4111-8111-111111111111'}},
    AbortSignal,TypeError,SyntaxError,FormData:class {get(name){return answers[name] || '';}},
    fetch:async(url,options)=>{if (url==='/api/locations') return {ok:false};
      requests.push(JSON.parse(options.body)); return respond();}};
  vm.runInNewContext(fs.readFileSync('careers.js','utf8'),context);
  return {...f,form,button,answers,requests,setResponse(value){respond=value;},submit:()=>form.handlers.submit({preventDefault(){}})};
}
test('failed submissions preserve answers and retry the same request; confirmed success displays reference safely',async()=>{
  const f=publicForm();
  f.setResponse(async()=>{throw new TypeError('offline');});
  await f.submit();
  assert(!f.form.hidden && !f.button.disabled);
  assert.match(f.get('applicationMessage').textContent,/answers are still here/);
  assert.equal(f.answers.name,'Test Rider');
  f.setResponse(async()=>({ok:true,json:async()=>({reference:'<img src=x onerror=alert(1)>'})}));
  await f.submit();
  assert.equal(f.requests[0].requestId,f.requests[1].requestId);
  assert.equal(f.requests[1].email,'');
  assert.equal(f.requests[1].hasGuarantor,true);
  assert.equal(f.get('applicationReference').textContent,'<img src=x onerror=alert(1)>');
  assert(f.form.hidden && !f.get('applicationSuccess').hidden && f.get('applicationSuccess').focused);
});
test('double clicks send once, server errors remain visible, and no-guarantor answers prevent submission',async()=>{
  const f=publicForm();
  let resolve;
  f.setResponse(()=>new Promise(done=>{resolve=done;}));
  const first=f.submit();
  await f.submit();
  assert.equal(f.requests.length,1);
  assert(f.button.disabled);
  resolve({ok:false,json:async()=>({error:'Please check your phone number.'})});
  await first;
  assert.equal(f.get('applicationMessage').textContent,'Please check your phone number.');
  assert(!f.form.hidden);
  f.form.elements.hasGuarantor.value='no';
  await f.submit();
  assert.equal(f.requests.length,1);
  assert.match(f.get('guarantorYes').validationMessage,/guarantor is required/);
  f.form.elements.hasGuarantor.value='yes';
  f.get('guarantorYes').handlers.change();
  assert.equal(f.get('guarantorYes').validationMessage,'');
});
function adminFixture() {
  const f=documentFixture(),requests=[];
  const row={reference:'AW-APP-TEST',name:'<img src=x onerror=alert(1)>',area:'<script>bad()</script>',
    phone:'08000000001',email:'test@example.test',notes:'<svg onload=alert(1)>',createdAt:'2026-11-23T12:00:00Z',
    updatedAt:'original-version',status:'new',experience:'1_3',availability:'now',hasLicence:true,
    hasSmartphone:true,hasGuarantor:true,consent:true,consentedAt:'2026-11-23T12:00:00Z'};
  let response={applications:[row],total:1,page:1,pages:1}, allowed=true;
  const context={document:f.document,window:{currentAdmin:{permissions:['manage_riders']}},URLSearchParams,Date,setTimeout,clearTimeout,
    fetch:async(url,options)=>{requests.push({url,options});return {ok:allowed,json:async()=>response};}};
  vm.runInNewContext(fs.readFileSync('admin-applications.js','utf8'),context);
  return {...f,context,requests,row,setResponse(value,ok=true){response=value;allowed=ok;},load:()=>context.window.loadRiderApplications()};
}
function descendants(node) {return [node,...node.children.flatMap(descendants)];}
test('admin review uses text for applicant content, enforces frontend permissions and sends the version with status changes',async()=>{
  const f=adminFixture();
  f.context.window.currentAdmin.permissions=['view_riders'];
  await f.load(); assert.equal(f.requests.length,0);
  f.context.window.currentAdmin.permissions=['manage_riders'];
  await f.load();
  const nodes=descendants(f.get('applicationsList'));
  assert(nodes.some(node=>node.textContent===f.row.name));
  assert(!nodes.some(node=>node.tag==='img'||node.tag==='script'||node.tag==='svg'));
  const form=nodes.find(node=>node.tag==='form');
  const select=nodes.find(node=>node.tag==='select');select.value='shortlisted';
  f.setResponse({error:'This application changed. Refresh it before saving.'},false);
  await form.handlers.submit({preventDefault(){}});
  const request=f.requests.find(item=>item.options?.method==='POST');
  assert.deepEqual(JSON.parse(request.options.body),{reference:'AW-APP-TEST',status:'shortlisted',expectedUpdatedAt:'original-version'});
  assert(descendants(form).some(node=>String(node.textContent).includes('Refresh it before saving')));
  assert(!descendants(form).find(node=>node.tag==='button').disabled);
});
test('admin load failures and empty results have clear feedback; outdated searches do not replace the latest result',async()=>{
  const f=adminFixture();
  f.setResponse({error:'Unavailable'},false);await f.load();
  assert.match(f.get('applicationsMessage').textContent,/Use Refresh/);
  f.setResponse({applications:[],total:0,page:1,pages:1});await f.load();
  assert.equal(f.get('applicationsList').children.length,0);
  assert.match(f.get('applicationsMessage').textContent,/No applications/);
  let resolve;
  f.context.fetch=()=>new Promise(done=>{resolve=done;});
  const old=f.load();
  f.context.fetch=async()=>({ok:true,json:async()=>({applications:[],total:0,page:1,pages:1})});
  await f.load();
  resolve({ok:true,json:async()=>({applications:[f.row],total:1,page:1,pages:1})});await old;
  assert.equal(f.get('applicationsList').children.length,0);
});
