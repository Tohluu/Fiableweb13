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
    availability:'weekdays',notes:'',hasLicence:'yes',hasSmartphone:'yes',hasGuarantor:'yes',
    dateOfBirth:'1998-03-15',emergencyContactName:'Test Contact',emergencyContactPhone:'08000000002',emergencyContactRelationship:'Sibling',
    ownsDispatchMotorcycle:'no',motorcycleOwnership:'rented',motorcycleType:'Dispatch motorcycle',motorcycleRegistrationNumber:'TEST-123',
    hasDeliveryBox:'yes',motorcycleRoadworthy:'yes',coverage:'both',excludedLocations:'',lagosRouteFamiliarity:'very_familiar',
    employmentPreference:'independent_partner',workingHours:'flexible',sameDayAvailable:'yes',multipleDeliveriesAvailable:'no',
    earliestStartDate:'2026-12-20',canUseGoogleMaps:'yes',comfortableWithWhatsApp:'yes',declarationAccepted:'on'};
  form.querySelector=()=>button;
  form.querySelectorAll=()=>[f.get('guarantorYes')];
  form.elements={hasGuarantor:{value:'yes'}};
  form.reportValidity=()=>!f.get('guarantorYes').validationMessage;
  let respond = async()=>({ok:true,json:async()=>({reference:'AW-APP-TEST'})});
  const requests=[];
  const context={document:f.document,window:{crypto:{randomUUID:()=> '11111111-1111-4111-8111-111111111111'},applicationPhotos:{read:async()=>({front:'data:front',back:'data:back'})}},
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
  assert(!('vehiclePhotos' in f.requests[1]));
  assert.equal(f.requests[1].dateOfBirth,'1998-03-15');
  assert.equal(f.requests[1].emergencyContactPhone,'08000000002');
  assert.equal(f.requests[1].ownsDispatchMotorcycle,false);
  assert.equal(f.requests[1].motorcycleOwnership,'rented');
  assert.equal(f.requests[1].multipleDeliveriesAvailable,false);
  assert.equal(f.requests[1].declarationAccepted,true);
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

test('rider declaration is submitted explicitly and unanswered Yes/No questions are not converted to No',async()=>{
  const f=publicForm();f.answers.declarationAccepted='';f.answers.canUseGoogleMaps='';
  f.setResponse(async()=>({ok:false,json:async()=>({error:'Read the declaration and privacy notice.'})}));
  await f.submit();
  assert.equal(f.requests[0].declarationAccepted,false);assert.equal(f.requests[0].consent,false);
  assert(!('canUseGoogleMaps' in f.requests[0]));
  assert(!('vehiclePhotos' in f.requests[0]));
  assert(!f.form.hidden && f.get('applicationMessage').textContent.includes('declaration'));
});
function adminFixture() {
  const f=documentFixture(),requests=[];
  const row={reference:'AW-APP-TEST',name:'<img src=x onerror=alert(1)>',area:'<script>bad()</script>',
    phone:'08000000001',email:'test@example.test',notes:'<svg onload=alert(1)>',createdAt:'2026-11-23T12:00:00Z',
    updatedAt:'original-version',status:'new',experience:'1_3',availability:'now',hasLicence:true,
    hasSmartphone:true,hasGuarantor:true,consent:true,consentedAt:'2026-11-23T12:00:00Z'};
  let response={applications:[row],total:1,page:1,pages:1}, allowed=true;
  const context={document:f.document,window:{currentAdmin:{permissions:['manage_riders']},location:{origin:'https://example.test'}},URLSearchParams,Date,setTimeout,clearTimeout,
    fetch:async(url,options)=>{requests.push({url,options});return {ok:allowed,json:async()=>response};}};
  vm.runInNewContext(fs.readFileSync('admin-applications.js','utf8'),context);
  return {...f,context,requests,row,setResponse(value,ok=true){response=value;allowed=ok;},load:()=>context.window.loadRiderApplications()};
}
function descendants(node) {return [node,...node.children.flatMap(descendants)];}

function publicHaulageForm() {
  const f=documentFixture(), form=f.get('haulagePartnerForm'), button=element('button');
  const answers={name:'Test Owner',phone:'08000000001',email:'owner@example.test',area:'Ikeja',businessName:'Test Fleet',
    registrationService:'bulk_haulage',partnerType:'business',isVehicleOwner:'yes',vehicleType:'hiace_bus',vehicleCount:'2',passengerCapacity:'14',
    manufactureYear:'2020',vehicleRegistrationNumber:'TEST-123',vehicleColour:'White',
    vehicleCondition:'good',maxLoadKg:'1000',hasEnclosedCargoSpace:'yes',seatsRemovable:'yes',suitableForGoods:'yes',
    vehicleDetails:'Two Hiace buses',operatingBase:'mainland',preferredOperatingAreas:['mainland'],
    interstateAvailable:'yes',driverType:'owner',goodsTypes:['cartons'],sameDayBookings:'no',loadingAssistance:'no',
    routes:'Lagos to Ibadan',availability:'daily',notes:'',hasVehicleAccess:'on',consent:'on'};
  form.querySelector=()=>button;
  form.reportValidity=()=>true;
  f.get('haulageVehicleType').value='hiace_bus';
  f.get('haulagePartnerType').value='business';
  f.get('haulageOperatingBase').value='mainland';
  f.get('haulageGoodsYes').checked=true;
  f.get('haulageMaxLoadKg').value='1000';
  f.get('preferredOperatingAreas-mainland').checked=true;
  f.get('goodsTypes-cartons').checked=true;
  form.querySelectorAll=selector=>selector.includes('preferredOperatingAreas') ? [f.get('preferredOperatingAreas-mainland'),f.get('preferredOperatingAreas-island')]
    : selector.includes('goodsTypes') ? [f.get('goodsTypes-cartons'),f.get('goodsTypes-furniture')] : [];
  let respond=async()=>({ok:true,json:async()=>({reference:'AW-HP-TEST'})});
  const requests=[];
  vm.runInNewContext(fs.readFileSync('haulage-partners.js','utf8'),{
    document:f.document,window:{crypto:{randomUUID:()=> '11111111-1111-4111-8111-111111111111'},applicationPhotos:{read:async()=>({front:'data:front',back:'data:back',interior:'data:interior'})}},
    AbortSignal,TypeError,SyntaxError,FormData:class {get(name){return answers[name] || '';} getAll(name){return answers[name] || [];}},
    fetch:async(url,options)=>{requests.push({url,payload:JSON.parse(options.body)});return respond();}
  });
  return {...f,form,button,answers,requests,setResponse(value){respond=value;},submit:()=>form.handlers.submit({preventDefault(){}})};
}

test('transport registrations preserve answers on failure and confirm only a saved reference',async()=>{
  const f=publicHaulageForm();
  f.setResponse(async()=>{throw new TypeError('offline');});
  await f.submit();
  assert(!f.form.hidden && !f.button.disabled);
  assert.match(f.get('haulageMessage').textContent,/answers are still here/);
  f.setResponse(async()=>({ok:true,json:async()=>({})}));
  await f.submit();
  assert(!f.form.hidden);
  assert.match(f.get('haulageMessage').textContent,/could not confirm/);
  f.setResponse(async()=>({ok:true,json:async()=>({reference:'<img src=x>'})}));
  await f.submit();
  assert.equal(f.requests[0].url,'/api/haulage-partners');
  assert.equal(f.requests[0].payload.requestId,f.requests[2].payload.requestId);
  assert.equal(f.requests[2].payload.vehicleCount,2);
  assert.equal(f.requests[2].payload.registrationService,'bulk_haulage');
  assert.equal(f.requests[2].payload.passengerCapacity,14);
  assert.equal(f.requests[2].payload.hasVehicleAccess,true);
  assert.equal(f.requests[2].payload.consent,true);
  assert.equal(f.requests[2].payload.vehiclePhotos.interior,'data:interior');
  assert.equal(f.get('haulageReference').textContent,'<img src=x>');
  assert(f.form.hidden && !f.get('haulageSuccess').hidden && f.get('haulageSuccess').focused);
});

test('transport form prevents concurrent submissions and displays server validation errors',async()=>{
  const f=publicHaulageForm();
  let resolve;
  f.setResponse(()=>new Promise(done=>{resolve=done;}));
  const first=f.submit();await f.submit();
  assert.equal(f.requests.length,1);
  resolve({ok:false,json:async()=>({error:'Enter a valid phone number.'})});
  await first;
  assert.equal(f.get('haulageMessage').textContent,'Enter a valid phone number.');
  assert(!f.form.hidden && !f.button.disabled);
});

test('passenger capacity is required for buses and luxury buses and omitted for goods vehicles',async()=>{
  const f=publicHaulageForm(),type=f.get('haulageVehicleType'),capacity=f.get('haulagePassengerCapacity');
  assert(!f.get('haulagePassengerField').hidden && capacity.required && !capacity.disabled);
  type.value='luxury_bus';type.handlers.change();f.answers.vehicleType='luxury_bus';f.answers.passengerCapacity='50';
  assert(!f.get('haulagePassengerField').hidden && capacity.required && !capacity.disabled);
  await f.submit();
  assert.equal(f.requests[0].payload.passengerCapacity,50);
  const truck=publicHaulageForm();
  truck.get('haulageVehicleType').value='truck';truck.get('haulageVehicleType').handlers.change();truck.answers.vehicleType='truck';
  assert(truck.get('haulagePassengerField').hidden && !truck.get('haulagePassengerCapacity').required && truck.get('haulagePassengerCapacity').disabled);
  await truck.submit();
  assert(!('passengerCapacity' in truck.requests[0].payload));
});

test('business, other vehicle and operating base details are conditional and cargo declarations remain separate',async()=>{
  const f=publicHaulageForm();
  assert(!f.get('haulageBusinessField').hidden && f.get('haulageBusiness').required);
  f.get('haulagePartnerType').value='individual';f.get('haulagePartnerType').handlers.change();
  assert(f.get('haulageBusinessField').hidden && f.get('haulageBusiness').disabled);
  f.get('haulageVehicleType').value='other';f.get('haulageVehicleType').handlers.change();
  assert(!f.get('haulageOtherVehicleField').hidden && f.get('haulageOtherVehicleType').required);
  f.get('haulageOperatingBase').value='other';f.get('haulageOperatingBase').handlers.change();
  assert(!f.get('haulageOtherBaseField').hidden && f.get('haulageOtherOperatingBase').required);
  f.get('haulageGoodsYes').checked=false;f.get('haulageGoodsNo').handlers.change();f.answers.suitableForGoods='no';
  assert(f.get('haulageGoodsTypesField').hidden && f.get('goodsTypes-cartons').disabled);
  await f.submit();
  const payload=f.requests[0].payload;
  assert.equal(payload.maxLoadKg,1000);assert.equal(payload.manufactureYear,2020);
  assert(!('vehicleMake' in payload) && !('vehicleModel' in payload));
  assert.equal(payload.isVehicleOwner,true);assert.equal(payload.sameDayBookings,false);
  assert.equal(payload.suitableForGoods,false);assert.deepEqual(payload.goodsTypes,[]);
  assert.equal(payload.preferredOperatingAreas[0],'mainland');
  assert(!('cargoApprovalStatus' in payload));
});

test('transport admin review renders vehicle details safely and filters by application type',async()=>{
  const f=adminFixture();
  const row={...f.row,type:'haulage_partner',registrationService:'both',businessName:'Test Fleet',vehicleType:'luxury_bus',vehicleCount:2,passengerCapacity:50,
    vehicleDetails:'<img src=x>',capacity:'1 tonne',routes:'Lagos to Ibadan',hasVehicleAccess:true};
  f.get('applicationsType').value='haulage_partner';
  f.setResponse({applications:[row],total:1,page:1,pages:1});
  await f.load();
  assert.match(f.requests[0].url,/type=haulage_partner/);
  const nodes=descendants(f.get('applicationsList'));
  for(const value of ['Transport partner','Bulk haulage & charter','Luxury bus','2','50','Passenger seats per bus (excluding driver)','Lagos to Ibadan','<img src=x>','Approved']) {
    assert(nodes.some(node=>node.textContent===value),value);
  }
  assert(!nodes.some(node=>node.tag==='img'||node.textContent==='Can provide a guarantor'));
});

test('admin requests applicable verification documents only after initial review and displays the private link',async()=>{
  const f=adminFixture();
  const row={...f.row,type:'haulage_partner',status:'reviewing',vehicleType:'hiace_bus',passengerCapacity:14,vehicleCount:1,cargoApprovalStatus:'pending_review'};
  f.setResponse({applications:[row],total:1,page:1,pages:1});await f.load();
  const nodes=descendants(f.get('applicationsList'));
  assert(nodes.some(node=>node.textContent==='Pending separate verification'));
  const requestForm=nodes.filter(node=>node.tag==='form')[1];
  const link='/partner-verification.html#'+'x'.repeat(43);
  f.setResponse({uploadPath:link,updatedAt:'updated-after-link',expiresAt:'2026-12-15T12:00:00Z'});
  await requestForm.handlers.submit({preventDefault(){}});
  const request=f.requests.find(item=>item.url==='/api/admin/vehicle-partner-documents/request');
  const payload=JSON.parse(request.options.body);
  assert.equal(payload.documentTypes.length,6);assert(!payload.documentTypes.includes('inspection'));
  assert.equal(payload.expectedUpdatedAt,'original-version');
  assert(descendants(requestForm).some(node=>node.href==='https://example.test'+link));
  assert(descendants(requestForm).some(node=>String(node.textContent).includes('No message has been sent')));
  f.setResponse({applications:[{...row,status:'new'}],total:1,page:1,pages:1});await f.load();
  assert(descendants(f.get('applicationsList')).find(node=>node.textContent==='Create private upload link').disabled);
});

test('rider review shows new details and only unlocks rider-specific verification after screening',async()=>{
  const f=adminFixture();
  const row={...f.row,type:'rider_application',status:'reviewing',dateOfBirth:'1998-03-15',emergencyContactName:'Test Contact',
    emergencyContactPhone:'08000000002',motorcycleOwnership:'rented',motorcycleType:'Dispatch motorcycle',coverage:'both',
    employmentPreference:'part_time',workingHours:'evening',availability:'weekends',declarationAccepted:true,declarationAcceptedAt:'2026-12-12T12:00:00Z'};
  f.setResponse({applications:[row],total:1,page:1,pages:1});await f.load();
  let nodes=descendants(f.get('applicationsList'));
  for(const value of ['1998-03-15','Test Contact','08000000002','Rented','Mainland & Island','Part-Time','Evening','Weekends']) assert(nodes.some(node=>node.textContent===value),value);
  assert(nodes.find(node=>node.textContent==='Create private upload link').disabled);
  f.setResponse({applications:[{...row,status:'shortlisted'}],total:1,page:1,pages:1});await f.load();
  nodes=descendants(f.get('applicationsList'));
  const requestForm=nodes.filter(node=>node.tag==='form')[1];
  f.setResponse({uploadPath:'/partner-verification.html#'+'x'.repeat(43),updatedAt:'after-link',expiresAt:'2026-12-15T12:00:00Z'});
  await requestForm.handlers.submit({preventDefault(){}});
  const payload=JSON.parse(f.requests.find(item=>item.url==='/api/admin/vehicle-partner-documents/request').options.body);
  assert.equal(payload.documentTypes.length,8);assert(payload.documentTypes.includes('identity') && payload.documentTypes.includes('motorcycle_front'));
  assert(!payload.documentTypes.includes('registration') && !payload.documentTypes.includes('inspection'));
});

function verificationFixture(options={}) {
  const f=documentFixture(),form=f.get('partnerVerificationForm'),button=element('button'),requests=[],replacements=[];
  form.hidden=true;form.querySelector=()=>button;form.reportValidity=()=>true;
  f.get('verificationConsent').checked=true;
  let response={ok:true,json:async()=>({reference:'AW-HP-TEST',alreadySubmitted:!!options.submitted,documents:[{type:'registration',label:'Vehicle registration documents'}]})};
  const context={document:f.document,window:{location:{hash:options.noToken?'':'#'+'x'.repeat(43),pathname:'/partner-verification.html',search:''},history:{replaceState(...args){replacements.push(args);}}},
    AbortSignal,TypeError,SyntaxError,FileReader:class{readAsDataURL(file){this.result='data:'+file.name;queueMicrotask(()=>this.onload());}},
    fetch:async(url,init)=>{requests.push({url,payload:JSON.parse(init.body)});return response;}};
  vm.runInNewContext(fs.readFileSync('partner-verification.js','utf8'),context);
  return {...f,form,button,requests,replacements,setResponse(value){response=value;},submit:()=>form.handlers.submit({preventDefault(){}})};
}

test('private verification uploads remove the token from the URL, preserve files on failure and confirm saved documents',async()=>{
  const f=verificationFixture();await tick();
  assert.equal(f.replacements[0][2],'/partner-verification.html');assert(!f.form.hidden);
  const input=descendants(f.get('verificationFields')).find(node=>node.tag==='input');
  const file={name:'identity.pdf',type:'application/pdf',size:100};input.files=[file];
  f.setResponse({ok:false,json:async()=>({error:'Please try again.'})});await f.submit();
  assert.equal(input.files[0],file);assert(!f.form.hidden && !f.button.disabled);
  assert.equal(f.get('verificationMessage').textContent,'Please try again.');
  f.setResponse({ok:true,json:async()=>({reference:'AW-HP-TEST'})});await f.submit();
  assert.equal(f.requests[1].payload.token,f.requests[2].payload.token);
  assert.equal(f.requests[2].payload.documents.registration,'data:identity.pdf');
  assert.equal(f.requests[2].payload.consent,true);
  assert(f.form.hidden && f.get('verificationSuccess').focused);
});

test('private verification page handles missing tokens, completed uploads and invalid file types',async()=>{
  const missing=verificationFixture({noToken:true});await tick();assert.equal(missing.requests.length,0);assert(missing.form.hidden);
  const completed=verificationFixture({submitted:true});await tick();assert(completed.form.hidden && completed.get('verificationSuccess').focused);
  const f=verificationFixture();await tick();
  const input=descendants(f.get('verificationFields')).find(node=>node.tag==='input');
  input.files=[{name:'unsafe.html',type:'text/html',size:100}];await f.submit();
  assert.equal(f.requests.length,1);assert.match(f.get('verificationMessage').textContent,/PDF, JPEG, PNG or WebP/);
});

test('admin photo links use the protected endpoint and legacy applications still render',async()=>{
  const f=adminFixture();
  const filename='application-'+'a'.repeat(32)+'.png';
  f.setResponse({applications:[{...f.row,vehiclePhotos:{front:{filename},back:{filename:'javascript:alert(1)'}}}],total:1,page:1,pages:1});
  await f.load();
  const nodes=descendants(f.get('applicationsList'));
  const img=nodes.find(node=>node.tag==='img');
  assert.equal(img.src,'/api/admin/application-photos/'+filename);
  assert.equal(nodes.filter(node=>node.tag==='img').length,1);
  assert.equal(nodes.find(node=>node.href===img.src).rel,'noopener noreferrer');
  img.handlers.error();
  assert(img.hidden);
  assert(nodes.some(node=>!node.hidden && node.textContent==='Photo unavailable. Refresh the page to try again.'));
  f.setResponse({applications:[f.row],total:1,page:1,pages:1});
  await f.load();
  assert(descendants(f.get('applicationsList')).some(node=>node.textContent==='Verification documents'));
});

function photoFixture() {
  const f=documentFixture();
  const inputs=['front','back','interior'].map(view=>{
    const input=element('input');
    input.id=view+'Photo';input.required=view!=='interior';
    input.files=[];input.dataset={vehiclePhoto:view+' photo'};
    const preview=f.get(input.id+'Preview');preview.removeAttribute=key=>{delete preview[key];};
    return input;
  });
  f.document.querySelectorAll=()=>inputs;
  const reads=[],revoked=[];
  const context={document:f.document,window:{},URL:{createObjectURL:file=>'blob:'+file.name,revokeObjectURL:url=>revoked.push(url)},
    FileReader:class {readAsDataURL(file){reads.push(file);this.result='data:'+file.name;queueMicrotask(()=>this.onload());}}};
  vm.runInNewContext(fs.readFileSync('application-photos.js','utf8'),context);
  const form={elements:{namedItem:name=>inputs.find(input=>input.id===name)}};
  const file=(name,type='image/png',size=100)=>({name,type,size});
  return {...f,inputs,context,form,file,reads,revoked,read:()=>context.window.applicationPhotos.read(form)};
}

test('photo reader requires front and back, validates size and types, and preserves identical retry data',async()=>{
  const f=photoFixture();
  await assert.rejects(f.read(),/front photo/i);
  f.inputs[0].files=[f.file('front.png')];
  await assert.rejects(f.read(),/back photo/i);
  f.inputs[1].files=[f.file('back.png')];
  const photos=await f.read();
  assert.deepEqual(Object.keys(photos),['front','back']);
  assert.equal((await f.read()).front,photos.front);
  assert.equal(f.reads.length,2);
  f.inputs[2].files=[f.file('inside.webp','image/webp')];
  assert.equal((await f.read()).interior,'data:inside.webp');
  f.inputs[0].files=[f.file('fake.svg','image/svg+xml')];
  await assert.rejects(f.read(),/JPEG, PNG or WebP/);
  f.inputs[0].files=[f.file('large.png','image/png',5*1024*1024+1)];
  await assert.rejects(f.read(),/5 MB/);
});

test('photo selections show previews, release replaced URLs and report invalid selections',()=>{
  const f=photoFixture(),input=f.inputs[0];
  input.files=[f.file('front.png')];input.handlers.change();
  assert.equal(f.get('frontPhotoPreview').src,'blob:front.png');
  assert(!f.get('frontPhotoPreview').hidden);
  input.files=[f.file('document.pdf','application/pdf')];input.handlers.change();
  assert(f.get('frontPhotoPreview').hidden);
  assert.match(input.validationMessage,/JPEG, PNG or WebP/);
  assert.deepEqual(f.revoked,['blob:front.png']);
  input.files=[];input.handlers.change();
  assert.equal(input.validationMessage,'');
});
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
