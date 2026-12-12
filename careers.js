/* Rider applications: a failed request keeps the applicant's answers for retry. */
(() => {
  const form = document.getElementById('riderApplicationForm');
  if (!form) return;
  const message = document.getElementById('applicationMessage');
  const success = document.getElementById('applicationSuccess');
  const button = form.querySelector('button[type="submit"]');
  const requestId = window.crypto.randomUUID().replaceAll('-', '');
  const guarantor = form.elements.hasGuarantor;
  let submitting = false;

  function validateGuarantor() {
    const yes = document.getElementById('guarantorYes');
    yes.setCustomValidity(guarantor.value === 'no' ? 'A guarantor is required. Please apply when you can provide one.' : '');
  }
  form.querySelectorAll('[name="hasGuarantor"]').forEach(input => input.addEventListener('change', validateGuarantor));
  const today = new Date();
  document.getElementById('riderDateOfBirth').max = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submitting) return;
    validateGuarantor();
    if (!form.reportValidity()) return;
    const answers = new FormData(form);
    const payload = {requestId};
    for (const name of ['name', 'phone', 'email', 'area', 'dateOfBirth', 'emergencyContactName', 'emergencyContactPhone', 'emergencyContactRelationship', 'motorcycleType', 'motorcycleRegistrationNumber', 'motorcycleOwnership', 'experience', 'coverage', 'excludedLocations', 'lagosRouteFamiliarity', 'employmentPreference', 'availability', 'workingHours', 'earliestStartDate', 'notes', 'website']) {
      payload[name] = String(answers.get(name) || '').trim();
    }
    for (const name of ['hasLicence', 'hasSmartphone', 'hasGuarantor', 'ownsDispatchMotorcycle', 'hasDeliveryBox', 'motorcycleRoadworthy', 'sameDayAvailable', 'multipleDeliveriesAvailable', 'canUseGoogleMaps', 'comfortableWithWhatsApp']) {
      const value = answers.get(name);
      if (value === 'yes' || value === 'no') payload[name] = value === 'yes';
    }
    payload.declarationAccepted = answers.get('declarationAccepted') === 'on';
    payload.consent = payload.declarationAccepted;
    submitting = true;
    button.disabled = true;
    button.textContent = 'Sending application…';
    message.hidden = true;
    try {
      const response = await fetch('/api/rider-applications', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload),
        signal:AbortSignal.timeout(25000)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Your application could not be sent. Please try again.');
      if (!result.reference) throw new Error('We could not confirm your submission. Please try again.');
      document.getElementById('applicationReference').textContent = result.reference;
      form.hidden = true;
      document.getElementById('applicationIntro').hidden = true;
      success.hidden = false;
      success.focus();
    } catch (error) {
      message.textContent = error.name === 'TimeoutError' || error instanceof TypeError || error instanceof SyntaxError
        ? 'We could not confirm your application. Your answers are still here. Check your connection and try again.'
        : error.message;
      message.hidden = false;
      message.focus();
    } finally {
      submitting = false;
      button.disabled = false;
      button.textContent = 'Send rider application';
    }
  });

  // Suggestions are optional: riders may enter any area across Lagos.
  fetch('/api/locations', {cache:'no-store'}).then(response => {
    if (!response.ok) throw new Error('Suggestions unavailable');
    return response.json();
  }).then(data => {
    const list = document.getElementById('riderAreas');
    for (const location of data.locations || []) {
      const option = document.createElement('option');
      option.value = location.label;
      list.appendChild(option);
    }
  }).catch(() => {});
})();
