/* Recruitment data is fetched only when a rider manager opens this section. */
(() => {
  const statusLabels = {new:'New', reviewing:'Reviewing', contacted:'Contacted', shortlisted:'Shortlisted', not_selected:'Not selected', hired:'Hired'};
  const experienceLabels = {none:'No experience yet', under_1:'Less than 1 year', '1_3':'1 to 3 years', over_3:'More than 3 years'};
  const availabilityLabels = {now:'Immediately', within_2_weeks:'Within 2 weeks', within_month:'Within a month', discuss:'To discuss'};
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
    const card = node('details', undefined, 'application-card');
    const summary = node('summary');
    const identity = node('span');
    identity.append(node('strong', application.name), node('span', application.area + ' · ' + application.reference, 'application-meta'));
    summary.append(identity, node('span', statusLabels[application.status] || application.status, 'application-status'));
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
    detail(grid, 'Riding experience', experienceLabels[application.experience] || application.experience);
    detail(grid, 'Available to start', availabilityLabels[application.availability] || application.availability);
    detail(grid, 'Valid rider’s licence', application.hasLicence ? 'Yes' : 'No');
    detail(grid, 'Smartphone', application.hasSmartphone ? 'Yes' : 'No');
    detail(grid, 'Can provide a guarantor', application.hasGuarantor ? 'Yes' : 'No');
    detail(grid, 'Recruitment consent', application.consent ? 'Given ' + formatDate(application.consentedAt) : 'Not recorded');
    if (application.reviewedBy) detail(grid, 'Last reviewed by', application.reviewedBy + ' · ' + formatDate(application.updatedAt));
    body.append(contacts, grid);
    if (application.notes) {
      body.append(node('h3', 'Additional information'), node('p', application.notes, 'application-notes'));
    }
    const form = node('form', undefined, 'application-review');
    const label = node('label', 'Review status');
    const select = node('select');
    select.id = 'review-' + application.reference;
    label.htmlFor = select.id;
    for (const [value, text] of Object.entries(statusLabels)) {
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
    card.append(summary, body);
    return card;
  }
  async function load() {
    const permissions = window.currentAdmin?.permissions || [];
    if (!permissions.includes('*') && !permissions.includes('manage_riders')) return;
    const request = ++sequence;
    list.replaceChildren();
    get('applicationsPrevious').disabled = true;
    get('applicationsNext').disabled = true;
    message.textContent = 'Loading applications…';
    const query = new URLSearchParams({page:String(page), search:get('applicationsSearch').value.trim(), status:get('applicationsStatus').value});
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
  get('applicationsPrevious').addEventListener('click', () => {if (page > 1) {page--; load();}});
  get('applicationsNext').addEventListener('click', () => {if (page < pages) {page++; load();}});
})();
