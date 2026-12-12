/* Public enquiry flows with in-memory navigation and no outgoing requests. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

function fixture(search='?service=charter') {
  const nodes=new Map(),accounts=[];
  function get(id) {
    if (!nodes.has(id)) nodes.set(id,{id,value:'',type:'text',tag:'div',disabled:false,required:false,hidden:false,optional:false,handlers:{},textContent:'',validationMessage:'',children:[],
      addEventListener(event,handler){this.handlers[event]=handler;},
      setCustomValidity(message){this.validationMessage=message;},
      hasAttribute(name){return name==='data-optional' && this.optional;},
      querySelectorAll(){return this.children;}});
    return nodes.get(id);
  }
  function input(id,type='text',required=false,optional=false) {
    Object.assign(get(id),{type,tag:type==='select'?'select':type==='textarea'?'textarea':'input',required,optional});return get(id);
  }
  function group(id,controls) {get(id).children=controls.map(control=>get(control));}
  input('serviceType','select',true);input('selectedPlan','select');
  for(const id of ['get-started-field-1','get-started-field-2','get-started-field-3','get-started-field-4']) input(id,'text',true);
  input('businessAddress','textarea');input('vendorPassword','password');input('get-started-field-5','select');input('otherBusinessType');
  input('monthlyVolume','select');
  for(const id of ['bulkDetails','bulkQuantity','bulkSize','bulkPickup','bulkDropoff']) input(id);
  input('bulkDate','date');input('bulkHandling','textarea',false,true);
  input('charterPassengers','number');Object.assign(get('charterPassengers'),{min:1,max:1000});
  input('charterVehicle','select');input('charterTripType','select');input('charterPickup');input('charterDestination');
  input('charterDate','date');input('charterTime','time');input('charterReturnDate','date');input('charterReturnTime','time');input('charterNotes','textarea',false,true);
  group('accountFields',['businessAddress','vendorPassword','get-started-field-5','otherBusinessType']);
  group('registrationPlanFields',['selectedPlan']);group('subscriptionFields',['monthlyVolume']);
  group('bulkFields',['bulkDetails','bulkQuantity','bulkSize','bulkPickup','bulkDropoff','bulkDate','bulkHandling']);
  group('charterReturnFields',['charterReturnDate','charterReturnTime']);
  group('charterFields',['charterPassengers','charterVehicle','charterTripType','charterPickup','charterDestination','charterDate','charterTime','charterReturnDate','charterReturnTime','charterNotes']);
  const form=get('vendorForm');
  form.querySelectorAll=()=>[...nodes.values()].filter(node=>['input','textarea'].includes(node.tag) && node.required && !node.disabled);
  form.reportValidity=()=>[...nodes.values()].filter(node=>['input','select','textarea'].includes(node.tag) && !node.disabled).every(node=>{
    if(node.validationMessage || (node.required && !node.value))return false;
    if(node.type==='number' && node.value && (!Number.isInteger(Number(node.value)) || Number(node.value)<Number(node.min) || Number(node.value)>Number(node.max)))return false;
    return !(node.type==='date' && node.value && node.min && node.value<node.min);
  });
  const context={document:{getElementById:get},window:{location:{search,href:''}},URLSearchParams,Date,
    formValue:(form,selector)=>get(selector.slice(1)).value.trim(),
    submitRequest:(form,endpoint,payload,message,done)=>{accounts.push({endpoint,payload});done?.();}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','get-started.js'),'utf8'),context);
  const select=(id,value)=>{get(id).value=value;get(id).handlers.change?.();};
  const fill=values=>Object.entries(values).forEach(([id,value])=>{get(id).value=value;});
  const submit=()=>form.handlers.submit({preventDefault(){}});
  const common=()=>fill({'get-started-field-1':'Test Traveller','get-started-field-3':'08000000001','get-started-field-4':'charter@example.test'});
  const charter=()=>{common();fill({charterPassengers:'25',charterVehicle:'luxury_bus',charterTripType:'one_way',charterPickup:'10 Test Street, Lagos',charterDestination:'20 Test Road, Ibadan',charterDate:'2099-12-01',charterTime:'09:00'});select('charterTripType','one_way');};
  return {get,select,fill,submit,common,charter,accounts,context};
}

test('charter links select the enquiry, disable account and plan fields, and make group name optional',()=>{
  const f=fixture('?service=charter&plan=Growth');
  assert.equal(f.get('serviceType').value,'charter');
  assert(!f.get('charterFields').hidden && !f.get('charterGuidance').hidden);
  assert(f.get('bulkFields').hidden && f.get('subscriptionRules').hidden && f.get('accountFields').hidden);
  assert(f.get('vendorPassword').disabled && !f.get('vendorPassword').required);
  assert(f.get('selectedPlan').disabled && f.get('selectedPlan').value==='');
  assert(!f.get('get-started-field-2').required && f.get('serviceBusinessLabel').textContent.includes('optional'));
  assert(f.get('charterReturnFields').hidden && f.get('charterReturnDate').disabled);
  assert(!f.get('charterNotes').required);
});

test('one-way charter creates a complete WhatsApp enquiry without creating an account',()=>{
  const f=fixture();f.charter();f.fill({charterNotes:'Luggage & two pickup stops\nPlease confirm.'});f.submit();
  const url=new URL(f.context.window.location.href);
  assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/2347015414492');
  const message=url.searchParams.get('text');
  for(const text of ['bus charter quote','Test Traveller','Passengers: 25','Preferred vehicle: Luxury bus','Trip type: One-way','2099-12-01','09:00','Luggage & two pickup stops\nPlease confirm.']) assert(message.includes(text),text);
  assert(!message.includes('Return date:'));assert.equal(f.accounts.length,0);
});

test('return trip requires return fields and blocks a return before departure',()=>{
  const f=fixture();f.charter();f.select('charterTripType','return');
  assert(!f.get('charterReturnFields').hidden && f.get('charterReturnDate').required && f.get('charterReturnTime').required);
  f.fill({charterReturnDate:'2099-11-30',charterReturnTime:'11:00'});f.submit();
  assert.equal(f.context.window.location.href,'');assert.match(f.get('charterReturnDate').validationMessage,/on or after/);
  f.fill({charterReturnDate:'2099-12-01',charterReturnTime:'08:00'});f.submit();
  assert.match(f.get('charterReturnTime').validationMessage,/after/);assert.equal(f.context.window.location.href,'');
  f.fill({charterReturnTime:'18:00'});f.submit();
  const message=new URL(f.context.window.location.href).searchParams.get('text');
  assert(message.includes('Trip type: Return trip') && message.includes('Return date: 2099-12-01') && message.includes('Return departure time (Nigeria): 18:00'));
  f.select('charterTripType','one_way');assert(f.get('charterReturnDate').disabled && !f.get('charterReturnTime').required);
});

test('invalid charter details do not navigate and switching services restores the correct requirements',()=>{
  const f=fixture();f.charter();f.fill({charterPassengers:'0'});f.submit();assert.equal(f.context.window.location.href,'');
  f.fill({charterPassengers:'1.5'});f.submit();assert.equal(f.context.window.location.href,'');
  f.fill({charterPassengers:'25',charterPickup:'   '});f.submit();assert.equal(f.context.window.location.href,'');
  assert(f.get('charterPickup').validationMessage);
  f.select('serviceType','subscription');
  assert(f.get('charterFields').hidden && f.get('charterPassengers').disabled);
  assert(!f.get('accountFields').hidden && f.get('vendorPassword').required && f.get('get-started-field-2').required);
  assert(!f.get('selectedPlan').disabled && f.get('serviceBusinessLabel').textContent==='Business name');
  f.select('serviceType','charter');assert.equal(f.get('charterPassengers').value,'25');assert(f.get('vendorPassword').disabled);
});

test('bulk haulage and subscription account registration retain their existing paths',()=>{
  const f=fixture('?service=bulk');f.common();f.fill({'get-started-field-2':'Test Business',bulkDetails:'20 cartons',bulkQuantity:'20 cartons',bulkSize:'500 kg',bulkPickup:'Test Pickup',bulkDropoff:'Test Destination',bulkDate:'2099-12-01'});f.submit();
  assert(new URL(f.context.window.location.href).searchParams.get('text').includes('bulk haulage quote'));
  assert.equal(f.accounts.length,0);assert(f.get('charterFields').hidden && f.get('charterPassengers').disabled);
  f.select('serviceType','subscription');f.fill({businessAddress:'10 Test Street, Lagos',vendorPassword:'ExamplePassword123',monthlyVolume:'31-50'});f.select('get-started-field-5','Other');f.fill({otherBusinessType:'Test service'});f.select('selectedPlan','Growth');f.submit();
  assert.equal(f.accounts.length,1);assert.equal(f.accounts[0].endpoint,'/api/vendor');
  assert.equal(f.accounts[0].payload.service,'subscription');assert.equal(f.accounts[0].payload.plan,'Growth');
  assert.equal(f.accounts[0].payload.otherBusinessType,'Test service');
  assert(!('charterPassengers' in f.accounts[0].payload));
});
