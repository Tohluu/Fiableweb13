/* A review-issued bearer token is held in memory and removed from the URL. */
(() => {
  const token = window.location.hash.slice(1);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
  const get = id => document.getElementById(id);
  const form = get('partnerVerificationForm');
  const message = get('verificationMessage');
  const button = form.querySelector('button[type="submit"]');
  const inputs = [];
  const filesRead = new WeakMap();
  let submitting = false;
  function error(text) {message.textContent = text; message.hidden = false; message.focus();}
  function confirm(reference) {
    get('verificationReference').textContent = reference;
    form.hidden = true;
    get('verificationIntro').hidden = true;
    message.hidden = true;
    get('verificationSuccess').hidden = false;
    get('verificationSuccess').focus();
  }
  function read(file, label, imageOnly) {
    if (!file || !file.size) throw new Error('Choose a file for ' + label + '.');
    if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error(label + ' must be a PDF, JPEG, PNG or WebP file.');
    if (imageOnly && file.type === 'application/pdf') throw new Error(label + ' must be a JPEG, PNG or WebP photograph.');
    if (file.size > 5 * 1024 * 1024) throw new Error(label + ' must be no larger than 5 MB.');
    if (!filesRead.has(file)) {
      const promise = new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reader.onabort = () => reject(new Error('Could not read ' + label + '. Please select the file again.'));
        reader.readAsDataURL(file);
      });
      filesRead.set(file, promise);
      promise.catch(() => filesRead.delete(file));
    }
    return filesRead.get(file);
  }
  async function initialize() {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      get('verificationIntro').textContent = 'Open the private upload link provided by ApexWings after your application review.';
      return;
    }
    try {
      const response = await fetch('/api/vehicle-partner-documents/requirements', {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({token}), signal:AbortSignal.timeout(25000)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not check this upload link.');
      if (result.alreadySubmitted) {confirm(result.reference); return;}
      if (!Array.isArray(result.documents) || !result.documents.length) throw new Error('No documents were requested with this link. Contact ApexWings.');
      get('verificationIntro').textContent = 'Application reference: ' + result.reference + '. Upload the documents listed below.';
      for (const doc of result.documents) {
        if (!/^[a-z_]+$/.test(doc.type)) throw new Error('Could not load the requested documents.');
        const group = document.createElement('div');group.className = 'field';
        const label = document.createElement('label');label.htmlFor = 'verification-' + doc.type;label.textContent = doc.label;
        const input = document.createElement('input');input.id = label.htmlFor;input.type = 'file';input.required = true;
        input.accept = doc.imageOnly ? 'image/jpeg,image/png,image/webp' : 'application/pdf,image/jpeg,image/png,image/webp';
        group.append(label, input);get('verificationFields').append(group);inputs.push({input, type:doc.type, label:doc.label, imageOnly:doc.imageOnly});
      }
      form.hidden = false;
    } catch (failure) {
      get('verificationIntro').textContent = 'Your private upload link could not be opened. Reopen the original link to try again.';
      error(failure.message);
    }
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submitting || !form.reportValidity()) return;
    submitting = true;button.disabled = true;button.textContent = 'Uploading documents…';message.hidden = true;
    try {
      const documents = {};
      for (const {input, type, label, imageOnly} of inputs) documents[type] = await read(input.files[0], label, imageOnly);
      const response = await fetch('/api/vehicle-partner-documents/submit', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token, documents, consent:get('verificationConsent').checked}), signal:AbortSignal.timeout(60000)
      });
      const result = await response.json();
      if (!response.ok || !result.reference) throw new Error(result.error || 'We could not confirm the upload. Your selected files are still here. Please try again.');
      confirm(result.reference);
    } catch (failure) {
      error(failure instanceof TypeError || failure.name === 'TimeoutError' || failure instanceof SyntaxError
        ? 'We could not confirm the upload. Your selected files are still here. Check your connection and try again.' : failure.message);
    } finally {submitting = false;button.disabled = false;button.textContent = 'Submit verification documents';}
  });
  initialize();
})();
