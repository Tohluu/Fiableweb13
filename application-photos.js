/* Shared vehicle photo validation, previews and file reading for both forms. */
(() => {
  const maxBytes = 5 * 1024 * 1024;
  const types = new Set(['image/jpeg', 'image/png', 'image/webp']);
  const cached = new WeakMap();

  function validate(file, label) {
    if (!file || !file.size) throw new Error('Choose a ' + label.toLowerCase() + '.');
    if (!types.has(file.type)) throw new Error(label + ' must be a JPEG, PNG or WebP image.');
    if (file.size > maxBytes) throw new Error(label + ' must be no larger than 5 MB.');
  }

  function readFile(file) {
    if (!cached.has(file)) {
      const promise = new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('We could not read a photo. Please select it again.'));
        reader.onabort = reader.onerror;
        reader.readAsDataURL(file);
      });
      cached.set(file, promise);
      promise.catch(() => cached.delete(file));
    }
    return cached.get(file);
  }

  window.applicationPhotos = {
    async read(form) {
      const photos = {};
      for (const view of ['front', 'back', 'interior']) {
        const input = form.elements.namedItem(view + 'Photo');
        if (!input) continue;
        const file = input.files[0];
        if (!file && !input.required) continue;
        const label = view[0].toUpperCase() + view.slice(1) + ' photo';
        validate(file, label);
        photos[view] = await readFile(file);
      }
      return photos;
    }
  };

  document.querySelectorAll('[data-vehicle-photo]').forEach(input => {
    const preview = document.getElementById(input.id + 'Preview');
    const feedback = document.getElementById(input.id + 'Feedback');
    let previewUrl;
    input.addEventListener('change', () => {
      input.setCustomValidity('');
      feedback.textContent = '';
      preview.hidden = true;
      preview.removeAttribute('src');
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const file = input.files[0];
      if (!file) return;
      try {
        validate(file, input.dataset.vehiclePhoto);
        previewUrl = URL.createObjectURL(file);
        preview.src = previewUrl;
        preview.hidden = false;
        feedback.textContent = file.name + ' selected.';
      } catch (error) {
        input.setCustomValidity(error.message);
        feedback.textContent = error.message;
      }
    });
  });
})();
