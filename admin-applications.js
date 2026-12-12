/* Rider and transport registrations are fetched only when an authorised manager opens this section. */
(() => {
  const statusLabels = {new:'New', reviewing:'Reviewing', contacted:'Contacted', shortlisted:'Shortlisted', not_selected:'Not selected', hired:'Hired'};
  const experienceLabels = {none:'No experience yet', under_1:'Less than 1 year', '1_3':'1 to 3 years', over_3:'More than 3 years'};
  const availabilityLabels = {now:'Immediately', within_2_weeks:'Within 2 weeks', within_month:'Within a month', discuss:'To discuss', daily:'Daily', weekdays:'Weekdays', weekends:'Weekends', every_day:'Every Day', on_request:'On Request'};
  const vehicleLabels = {car:'Car', pickup:'Pickup Truck', van:'Cargo Van', bus:'Bus', luxury_bus:'Luxury bus', truck:'Truck', trailer:'Trailer', other:'Other (Specify)', mini_bus:'Mini Bus (Korope)', hiace_bus:'Toyota Hiace Bus', coaster_bus:'Toyota Coaster Bus', mpv:'Sienna / MPV', box_truck:'Box Truck'};
  const areaLabels = {mainland:'Lagos Mainland', island:'Lagos Island', lekki_ajah:'Lekki / Ajah', ikorodu:'Ikorodu', epe:'Epe', badagry:'Badagry', outside_lagos:'Outside Lagos'};
  const goodsLabels = {packaged_goods:'Packaged goods', food_products:'Food products', furniture:'Furniture', electronics:'Electronics', business_inventory:'Business inventory', cartons:'Cartons', general_merchandise:'General merchandise'};
  const documentLabels = {registration:'Vehicle registration documents', vehicle_licence:'Vehicle licence', roadworthiness:'Roadworthiness documentation', insurance:'Motor insurance', driver_licence:"Driver’s licence", ownership:'Proof of ownership or owner authorisation', inspection:'Vehicle inspection report', rider_permit:"Lagos Rider’s Card / applicable rider permit", motorcycle_licence:'Motorcycle vehicle licence', motorcycle_front:'Motorcycle photograph - front view', motorcycle_back:'Motorcycle photograph - back view', identity:'Valid identity document'};
  const riderDocumentTypes = ['driver_licence', 'rider_permit', 'motorcycle_licence', 'roadworthiness', 'insurance', 'motorcycle_front', 'motorcycle_back', 'identity'];
  const haulageDocumentTypes = ['registration', 'vehicle_licence', 'roadworthiness', 'insurance', 'driver_licence', 'ownership', 'inspection'];
  const yesNo = value => typeof value === 'boolean' ? (value ? 'Yes' : 'No') : 'Not recorded';
  const get = id => document.getElementById(id);
  const list = get('applicationsList');
  const message = get('applicationsMessage');
  let page = 1;
  let pages = 1;
  let sequence = 0;
  let searchTimer;

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  }
  function formatDate(value) {
    return value ? new Date(value).toLocaleString('en-GB', {timeZone:'Africa/Lagos', dateStyle:'medium', timeStyle:'short'}) + ' (Lagos)' : '—';
  }
  function detail(grid, label, value) {
    const group = node('div');
    group.append(node('dt', label), node('dd', value));
    grid.append(group);
  }
  function renderApplication(application) {
    const isHaulage = application.type === 'haulage_partner';
    const labels = {...statusLabels, ...(isHaulage ? {hired:'Approved'} : {})};
    const card = node('details', undefined, 'application-card');
    const summary = node('summary');
    const identity = node('span');
    identity.append(node('strong', application.name), node('span', application.area + ' · ' + application.reference, 'application-meta'));
    identity.append(node('span', isHaulage ? 'Transport partner' : 'Motorcycle rider', 'application-meta'));
    summary.append(identity, node('span', labels[application.status] || application.status, 'application-status'));
    summary.append(node('span', 'View details', 'application-expand-label'));
    card.addEventListener('toggle', () => {summary.lastChild.textContent = card.open ? 'Hide details' : 'View details';});
    const body = node('div', undefined, 'application-card-body');
    const contacts = node('div', undefined, 'application-contacts');
    const call = node('a', application.phone);
    call.href = 'tel:' + application.phone.replace(/[^0-9+]/g, '');
    contacts.append(call);
    if (application.email) {
      const email = node('a', application.email);
      email.href = 'mailto:' + encodeURIComponent(application.email);
      contacts.append(email);
    }
    const grid = node('dl', undefined, 'application-details');
    detail(grid, 'Submitted', formatDate(application.createdAt));
    if (isHaulage) {
      detail(grid, 'Registering for', {bulk_haulage:'Bulk haulage', charter:'Charter', both:'Bulk haulage & charter'}[application.registrationService] || 'Not specified');
      detail(grid, 'Residential / business area', application.area);
      detail(grid, 'Vehicle owner', yesNo(application.isVehicleOwner));
      detail(grid, 'Partner type', {individual:'Individual', business:'Registered business'}[application.partnerType] || 'Not recorded');
      detail(grid, 'Business / fleet name', application.businessName || 'Not provided');
      detail(grid, 'Vehicle type', vehicleLabels[application.vehicleType] || application.vehicleType);
      if (application.otherVehicleType) detail(grid, 'Other vehicle type', application.otherVehicleType);
      detail(grid, 'Year', application.manufactureYear ? String(application.manufactureYear) : 'Not provided');
      detail(grid, 'Vehicle registration number', application.vehicleRegistrationNumber || 'Not provided');
      detail(grid, 'Vehicle colour', application.vehicleColour || 'Not provided');
      detail(grid, 'Number of vehicles', String(application.vehicleCount));
      if (['bus', 'luxury_bus', 'mini_bus', 'hiace_bus', 'coaster_bus', 'mpv'].includes(application.vehicleType)) {
        detail(grid, 'Passenger seats per bus (excluding driver)', application.passengerCapacity ? String(application.passengerCapacity) : 'Not provided');
      }
      detail(grid, 'Vehicle / fleet details', application.vehicleDetails || 'Not provided');
      detail(grid, 'Maximum load capacity', typeof application.maxLoadKg === 'number' ? application.maxLoadKg + ' kg' : application.capacity || 'Not provided');
      detail(grid, 'Vehicle condition', {excellent:'Excellent', good:'Good', needs_attention:'Needs Attention'}[application.vehicleCondition] || 'Not provided');
      detail(grid, 'Enclosed cargo space', yesNo(application.hasEnclosedCargoSpace));
      detail(grid, 'Seats removable where lawful', {yes:'Yes, where permitted', no:'No', not_applicable:'Not applicable'}[application.seatsRemovable] || 'Not recorded');
      detail(grid, 'Applicant declares suitable for goods', yesNo(application.suitableForGoods));
      detail(grid, 'Cargo use verification', application.cargoApprovalStatus === 'pending_review' ? 'Pending separate verification' : 'Not assessed');
      detail(grid, 'Vehicle currently based', application.operatingBase === 'other' ? application.otherOperatingBase : areaLabels[application.operatingBase] || 'Not recorded');
      detail(grid, 'Preferred operating areas', (application.preferredOperatingAreas || []).map(value => areaLabels[value] || value).join(', ') || 'Not recorded');
      detail(grid, 'Interstate deliveries', yesNo(application.interstateAvailable));
      detail(grid, 'Vehicle driven by', {owner:'Owner', employed_driver:'Employed Driver'}[application.driverType] || 'Not recorded');
      detail(grid, 'Goods categories', (application.goodsTypes || []).map(value => goodsLabels[value] || value).join(', ') || (application.suitableForGoods === false ? 'Passenger use only' : 'Not recorded'));
      detail(grid, 'Same-day bookings', yesNo(application.sameDayBookings));
      detail(grid, 'Loading / offloading assistance', yesNo(application.loadingAssistance));
      detail(grid, 'Areas and routes covered', application.routes);
      detail(grid, 'Owner / authorised operator', application.hasVehicleAccess ? 'Confirmed' : 'Not recorded');
    } else {
      detail(grid, 'Date of birth', application.dateOfBirth || 'Not recorded');
      detail(grid, 'Emergency contact', application.emergencyContactName || 'Not recorded');
      detail(grid, 'Emergency contact phone', application.emergencyContactPhone || 'Not recorded');
      detail(grid, 'Emergency contact relationship', application.emergencyContactRelationship || 'Not recorded');
      detail(grid, 'Owns a dispatch motorcycle', yesNo(application.ownsDispatchMotorcycle));
      detail(grid, 'Motorcycle ownership', {personal:'Personally Owned', company:'Company Owned', rented:'Rented', third_party:'Third Party'}[application.motorcycleOwnership] || 'Not recorded');
      detail(grid, 'Motorcycle type', application.motorcycleType || 'Not recorded');
      detail(grid, 'Motorcycle registration number', application.motorcycleRegistrationNumber || 'Not recorded');
      detail(grid, 'Delivery box fitted', yesNo(application.hasDeliveryBox));
      detail(grid, 'Applicant declares motorcycle roadworthy', yesNo(application.motorcycleRoadworthy));
      detail(grid, 'Riding experience', experienceLabels[application.experience] || application.experience);
      detail(grid, 'Lagos route familiarity', {very_familiar:'Very Familiar', moderately_familiar:'Moderately Familiar', limited:'Limited'}[application.lagosRouteFamiliarity] || 'Not recorded');
      detail(grid, 'Delivery coverage', {mainland:'Mainland', island:'Island', both:'Mainland & Island'}[application.coverage] || 'Not recorded');
      detail(grid, 'Excluded locations', application.excludedLocations || (application.coverage ? 'None specified' : 'Not recorded'));
      detail(grid, 'Employment preference', {independent_partner:'Independent Partner', full_time:'Full-Time', part_time:'Part-Time'}[application.employmentPreference] || 'Not recorded');
      detail(grid, 'Preferred working hours', {morning:'Morning', afternoon:'Afternoon', evening:'Evening', flexible:'Flexible'}[application.workingHours] || 'Not recorded');
      detail(grid, 'Available for same-day deliveries', yesNo(application.sameDayAvailable));
      detail(grid, 'Available for multiple deliveries per day', yesNo(application.multipleDeliveriesAvailable));
      detail(grid, 'Earliest available start date', application.earliestStartDate || 'Not recorded');
      detail(grid, 'Can use Google Maps', yesNo(application.canUseGoogleMaps));
      detail(grid, 'Comfortable with WhatsApp jobs', yesNo(application.comfortableWithWhatsApp));
      detail(grid, 'Valid rider’s licence', application.hasLicence ? 'Yes' : 'No');
      detail(grid, 'Smartphone', application.hasSmartphone ? 'Yes' : 'No');
      detail(grid, 'Can provide a guarantor', application.hasGuarantor ? 'Yes' : 'No');
      detail(grid, 'Rider declaration', application.declarationAccepted ? 'Accepted ' + formatDate(application.declarationAcceptedAt) : 'Not recorded');
      if (application.declarationVersion) detail(grid, 'Declaration version', application.declarationVersion);
    }
    detail(grid, isHaulage ? 'Operating availability' : application.earliestStartDate ? 'Working days' : 'Availability', availabilityLabels[application.availability] || application.availability);
    detail(grid, isHaulage ? 'Registration consent' : 'Recruitment consent', application.consent ? 'Given ' + formatDate(application.consentedAt) : 'Not recorded');
    if (application.reviewedBy) detail(grid, 'Last reviewed by', application.reviewedBy + ' · ' + formatDate(application.updatedAt));
    body.append(contacts, grid);
    if (isHaulage || application.vehiclePhotos) body.append(node('h3', 'Vehicle photos'));
    const photos = node('div', undefined, 'application-photos');
    for (const [view, label] of Object.entries({front:'Front view', back:'Back view', interior:'Interior / cargo area'})) {
      const filename = application.vehiclePhotos?.[view]?.filename;
      if (!filename || !/^application-[a-f0-9]{32}\.(jpg|png|webp)$/.test(filename)) continue;
      const figure = node('figure');
      const link = node('a');
      link.href = '/api/admin/application-photos/' + filename;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const img = node('img');
      img.src = link.href;
      img.alt = label + ' of applicant’s vehicle';
      img.loading = 'lazy';
      const feedback = node('p', 'Photo unavailable. Refresh the page to try again.');
      feedback.hidden = true;
      img.addEventListener('error', () => {img.hidden = true; feedback.hidden = false;});
      link.append(img, node('span', 'Open ' + label.toLowerCase() + ' in a new tab'));
      figure.append(node('figcaption', label), link, feedback);
      photos.append(figure);
    }
    if (isHaulage || application.vehiclePhotos) body.append(photos.children.length ? photos : node('p', 'No vehicle photos supplied with this application.'));
    if (application.notes) {
      body.append(node('h3', 'Additional information'), node('p', application.notes, 'application-notes'));
    }
    const form = node('form', undefined, 'application-review');
    const label = node('label', 'Review status');
    const select = node('select');
    select.id = 'review-' + application.reference;
    label.htmlFor = select.id;
    for (const [value, text] of Object.entries(labels)) {
      const option = node('option', text);
      option.value = value;
      option.selected = application.status === value;
      select.append(option);
    }
    const button = node('button', 'Save status', 'btn primary');
    button.type = 'submit';
    const feedback = node('p');
    feedback.setAttribute('role', 'status');
    form.append(label, select, button, feedback);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      feedback.textContent = 'Saving…';
      try {
        const response = await fetch('/api/admin/rider-applications/status', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({reference:application.reference, status:select.value, expectedUpdatedAt:application.updatedAt})
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not save this status.');
        await load();
        message.textContent += ' Application status saved.';
      } catch (error) {
        feedback.textContent = error.message || 'Could not save. Please try again.';
      } finally {
        button.disabled = false;
      }
    });
    body.append(form);
    renderVerification(application, body);
    card.append(summary, body);
    return card;
  }
  function renderVerification(application, body) {
    const isRider = application.type !== 'haulage_partner';
    const panel = node('section', undefined, 'application-verification');
    panel.append(node('h3', 'Verification documents'), node('p', isRider ? 'Complete initial screening before requesting rider identity, riding documents and motorcycle photographs. Verify the documents and vehicle before onboarding.' : 'Vehicle declarations and partner approval do not approve cargo use. Check vehicle suitability and applicable documents separately.'));
    const documents = application.verificationDocuments || {};
    if (Object.keys(documents).length) {
      panel.append(node('p', 'Documents submitted for review.'));
      for (const [kind, doc] of Object.entries(documents)) {
        if (!documentLabels[kind] || !/^partner-document-[a-f0-9]{32}\.(pdf|jpg|png|webp)$/.test(doc.filename || '')) continue;
        const link = node('a', 'Download ' + documentLabels[kind]);
        link.href = '/api/admin/vehicle-partner-documents/' + doc.filename;
        panel.append(link);
      }
      body.append(panel);
      return;
    }
    const requestForm = node('form');
    requestForm.append(node('p', 'After reviewing the application, choose the applicable documents and create a private upload link. Links expire after 72 hours. Creating a replacement invalidates the previous link.'));
    if (application.verificationRequest) panel.append(node('p', 'Upload requested. Link expiry: ' + formatDate(application.verificationRequest.expiresAt)));
    const choices = [];
    const checklist = node('fieldset');
    checklist.append(node('legend', 'Documents to request'));
    for (const value of isRider ? riderDocumentTypes : haulageDocumentTypes) {
      const text = documentLabels[value];
      const label = node('label');
      const input = node('input');input.type = 'checkbox';input.value = value;
      input.checked = application.verificationRequest ? application.verificationRequest.requestedTypes.includes(value) : value !== 'inspection';
      choices.push(input);label.append(input, node('span', text));checklist.append(label);
    }
    const button = node('button', application.verificationRequest ? 'Replace private upload link' : 'Create private upload link', 'btn');button.type = 'submit';
    button.disabled = isRider ? !['contacted', 'shortlisted', 'hired'].includes(application.status) : !application.status || ['new', 'not_selected'].includes(application.status);
    const feedback = node('p');feedback.setAttribute('role', 'status');
    if (button.disabled) feedback.textContent = isRider ? 'Complete screening and save Contacted or Shortlisted before requesting rider documents.' : 'Review this application and save an updated review status before requesting documents.';
    const delivery = node('div');
    requestForm.append(checklist, button, feedback, delivery);
    requestForm.addEventListener('submit', async event => {
      event.preventDefault();
      if (button.disabled) return;
      const documentTypes = choices.filter(input => input.checked).map(input => input.value);
      if (!documentTypes.length) {feedback.textContent = 'Select at least one applicable document.';return;}
      button.disabled = true;feedback.textContent = 'Creating private upload link…';delivery.replaceChildren();
      try {
        const response = await fetch('/api/admin/vehicle-partner-documents/request', {
          method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({reference:application.reference, expectedUpdatedAt:application.updatedAt, documentTypes})
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not create an upload link.');
        if (!/^\/partner-verification\.html#[A-Za-z0-9_-]{43}$/.test(result.uploadPath || '')) throw new Error('Could not confirm the private upload link.');
        application.updatedAt = result.updatedAt;
        const url = window.location.origin + result.uploadPath;
        const link = node('a', url);link.href = url;link.target = '_blank';link.rel = 'noopener noreferrer';
        delivery.append(node('p', 'Share this link privately with the applicant. It expires ' + formatDate(result.expiresAt) + '.'), link);
        feedback.textContent = 'Private upload link created. No message has been sent.';
        button.textContent = 'Replace private upload link';
      } catch (error) {feedback.textContent = error.message || 'Could not create a link. Please try again.';}
      finally {button.disabled = false;}
    });
    panel.append(requestForm);body.append(panel);
  }
  async function load() {
    const permissions = window.currentAdmin?.permissions || [];
    if (!permissions.includes('*') && !permissions.includes('manage_riders')) return;
    const request = ++sequence;
    list.replaceChildren();
    get('applicationsPrevious').disabled = true;
    get('applicationsNext').disabled = true;
    message.textContent = 'Loading applications…';
    const query = new URLSearchParams({page:String(page), search:get('applicationsSearch').value.trim(), status:get('applicationsStatus').value, type:get('applicationsType').value});
    try {
      const response = await fetch('/api/admin/rider-applications?' + query, {cache:'no-store'});
      const result = await response.json();
      if (request !== sequence) return;
      if (!response.ok) throw new Error(result.error || 'Could not load applications.');
      page = result.page;
      pages = result.pages;
      message.textContent = result.total ? `${result.total} application${result.total === 1 ? '' : 's'} found.` : 'No applications match your search or filter.';
      list.replaceChildren(...result.applications.map(renderApplication));
      get('applicationsPage').textContent = 'Page ' + page + ' of ' + pages;
      get('applicationsPrevious').disabled = page <= 1;
      get('applicationsNext').disabled = page >= pages;
    } catch (error) {
      if (request !== sequence) return;
      message.textContent = (error.message || 'Could not load applications.') + ' Use Refresh to try again.';
      get('applicationsPage').textContent = '';
    }
  }
  window.loadRiderApplications = load;
  get('applicationsRefresh').addEventListener('click', load);
  get('applicationsSearch').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => {page = 1; load();}, 300); });
  get('applicationsStatus').addEventListener('change', () => {page = 1; load();});
  get('applicationsType').addEventListener('change', () => {page = 1; load();});
  get('applicationsPrevious').addEventListener('click', () => {if (page > 1) {page--; load();}});
  get('applicationsNext').addEventListener('click', () => {if (page < pages) {page++; load();}});
})();
