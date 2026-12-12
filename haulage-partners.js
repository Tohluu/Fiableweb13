/* Transport partner registration keeps answers and retry credentials on failure. */
(() => {
  const form = document.getElementById('haulagePartnerForm');
  if (!form) return;
  const button = form.querySelector('button[type="submit"]');
  const message = document.getElementById('haulageMessage');
  const requestId = window.crypto.randomUUID().replaceAll('-', '');
  const vehicleType = document.getElementById('haulageVehicleType');
  const passengerField = document.getElementById('haulagePassengerField');
  const passengerInput = document.getElementById('haulagePassengerCapacity');
  const passengerTypes = new Set(['bus', 'luxury_bus', 'mini_bus', 'hiace_bus', 'coaster_bus', 'mpv']);
  const partnerType = document.getElementById('haulagePartnerType');
  const operatingBase = document.getElementById('haulageOperatingBase');
  const goodsYes = document.getElementById('haulageGoodsYes');
  const loadInput = document.getElementById('haulageMaxLoadKg');
  const areaInputs = [...form.querySelectorAll('[name="preferredOperatingAreas"]')];
  const goodsInputs = [...form.querySelectorAll('[name="goodsTypes"]')];
  let submitting = false;

  function conditionalField(fieldId, inputId, active) {
    document.getElementById(fieldId).hidden = !active;
    const input = document.getElementById(inputId);
    input.disabled = !active;
    input.required = active;
  }
  function updatePassengerCapacity() {
    const isBus = passengerTypes.has(vehicleType.value);
    passengerField.hidden = !isBus;
    passengerInput.required = isBus;
    passengerInput.disabled = !isBus;
    conditionalField('haulageOtherVehicleField', 'haulageOtherVehicleType', vehicleType.value === 'other');
  }
  function updateBusiness() { conditionalField('haulageBusinessField', 'haulageBusiness', partnerType.value === 'business'); }
  function updateBase() { conditionalField('haulageOtherBaseField', 'haulageOtherOperatingBase', operatingBase.value === 'other'); }
  function validateAreas() {
    areaInputs[0]?.setCustomValidity(areaInputs.some(input => input.checked) ? '' : 'Select at least one preferred operating area.');
  }
  function updateGoods() {
    const active = goodsYes.checked;
    document.getElementById('haulageGoodsTypesField').hidden = !active;
    goodsInputs.forEach(input => {input.disabled = !active;});
    goodsInputs[0]?.setCustomValidity(!active || goodsInputs.some(input => input.checked) ? '' : 'Select at least one type of goods you can transport.');
    loadInput.setCustomValidity(active && loadInput.value !== '' && Number(loadInput.value) <= 0 ? 'Enter a positive rated load capacity for goods transport.' : '');
  }
  vehicleType.addEventListener('change', updatePassengerCapacity);
  partnerType.addEventListener('change', updateBusiness);
  operatingBase.addEventListener('change', updateBase);
  areaInputs.forEach(input => input.addEventListener('change', validateAreas));
  goodsInputs.forEach(input => input.addEventListener('change', updateGoods));
  goodsYes.addEventListener('change', updateGoods);
  document.getElementById('haulageGoodsNo').addEventListener('change', updateGoods);
  loadInput.addEventListener('input', updateGoods);
  document.getElementById('haulageManufactureYear').max = String(new Date().getFullYear());
  updatePassengerCapacity();
  updateBusiness();
  updateBase();
  validateAreas();
  updateGoods();

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submitting) return;
    validateAreas();
    updateGoods();
    if (!form.reportValidity()) return;
    const answers = new FormData(form);
    const payload = {requestId};
    for (const name of ['registrationService', 'name', 'phone', 'email', 'area', 'partnerType', 'businessName', 'vehicleType', 'otherVehicleType', 'vehicleRegistrationNumber', 'vehicleColour', 'vehicleCondition', 'vehicleDetails', 'seatsRemovable', 'operatingBase', 'otherOperatingBase', 'driverType', 'routes', 'availability', 'notes', 'website']) {
      payload[name] = String(answers.get(name) || '').trim();
    }
    payload.vehicleCount = Number(answers.get('vehicleCount'));
    payload.manufactureYear = Number(answers.get('manufactureYear'));
    payload.maxLoadKg = Number(answers.get('maxLoadKg'));
    payload.preferredOperatingAreas = answers.getAll('preferredOperatingAreas');
    payload.goodsTypes = goodsYes.checked ? answers.getAll('goodsTypes') : [];
    for (const name of ['isVehicleOwner', 'hasEnclosedCargoSpace', 'suitableForGoods', 'interstateAvailable', 'sameDayBookings', 'loadingAssistance']) {
      const value = answers.get(name);
      if (value === 'yes' || value === 'no') payload[name] = value === 'yes';
    }
    if (passengerTypes.has(payload.vehicleType)) {
      payload.passengerCapacity = Number(answers.get('passengerCapacity'));
    }
    payload.hasVehicleAccess = answers.get('hasVehicleAccess') === 'on';
    payload.consent = answers.get('consent') === 'on';
    submitting = true;
    button.disabled = true;
    button.textContent = 'Sending registration…';
    message.hidden = true;
    try {
      payload.vehiclePhotos = await window.applicationPhotos.read(form);
      const response = await fetch('/api/haulage-partners', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),
        signal:AbortSignal.timeout(25000)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Your registration could not be sent. Please try again.');
      if (!result.reference) throw new Error('We could not confirm your registration. Please try again.');
      document.getElementById('haulageReference').textContent = result.reference;
      form.hidden = true;
      document.getElementById('haulageIntro').hidden = true;
      const success = document.getElementById('haulageSuccess');
      success.hidden = false;
      success.focus();
    } catch (error) {
      message.textContent = error.name === 'TimeoutError' || error instanceof TypeError || error instanceof SyntaxError
        ? 'We could not confirm your registration. Your answers are still here. Check your connection and try again.'
        : error.message;
      message.hidden = false;
      message.focus();
    } finally {
      submitting = false;
      button.disabled = false;
      button.textContent = 'Submit vehicle partner registration';
    }
  });
})();
