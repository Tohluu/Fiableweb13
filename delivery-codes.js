/* Delivery QR labels and local camera/image scanning. No external QR service. */
(() => {
  const loaded = new Map();
  const labelImages = new Map();
  const codePattern = /^[A-Z0-9][A-Z0-9-]{3,63}$/;
  function parse(value) {
    const text = String(value || '').trim();
    if (codePattern.test(text.toUpperCase())) return text.toUpperCase();
    let url;
    try {url = new URL(text);} catch (_) {throw new Error('Scan an Apexwings delivery QR label or enter its tracking code.');}
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== window.location.origin || url.pathname !== '/track.html') {
      throw new Error('This QR code is not a tracking label for this website.');
    }
    const code = (url.searchParams.get('code') || '').toUpperCase();
    if (!codePattern.test(code)) throw new Error('The QR label does not contain a valid tracking code.');
    return code;
  }
  function trackingUrl(code) {
    return new URL('/track.html?code=' + encodeURIComponent(parse(code)), window.location.origin).href;
  }
  function loadScript(path) {
    if (!loaded.has(path)) {
      loaded.set(path, new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = path;
        script.onload = resolve;
        script.onerror = () => {loaded.delete(path); script.remove(); reject(new Error('The QR tools could not load. Check your connection and try again.'));};
        document.head.append(script);
      }));
    }
    return loaded.get(path);
  }
  async function generator() {
    if (!window.qrcode) await loadScript('/vendor/qrcode-generator-2.0.4.js');
    return window.qrcode;
  }
  async function scanner() {
    if (!window.ZXingBrowser) await loadScript('/vendor/zxing-browser-0.2.1.min.js');
    return new window.ZXingBrowser.BrowserQRCodeReader();
  }
  const xml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'}[char]));
  async function labelSvg(code, reference) {
    code = parse(code);
    const make = await generator();
    const qr = make(0, 'M');
    qr.addData(trackingUrl(code));
    qr.make();
    const size = qr.getModuleCount(), extent = size + 8, modules = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) if (qr.isDark(row, col)) modules.push(`M${col + 4} ${row + 4}h1v1h-1z`);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="392" viewBox="0 0 320 392" role="img" aria-label="Delivery QR label">
      <rect width="320" height="392" fill="#fff"/>
      <g fill="#000" font-family="Arial,sans-serif" text-anchor="middle">
        <text x="160" y="29" font-size="18" font-weight="bold">Apexwings Logistics</text>
        <text x="160" y="51" font-size="14">Scan to track this delivery</text>
      </g>
      <svg x="20" y="60" width="280" height="280" viewBox="0 0 ${extent} ${extent}" shape-rendering="crispEdges"><rect width="${extent}" height="${extent}" fill="#fff"/><path fill="#000" d="${modules.join('')}"/></svg>
      <g fill="#000" font-family="Arial,sans-serif" text-anchor="middle"><text x="160" y="358" font-size="17" font-weight="bold">${xml(code)}</text><text x="160" y="381" font-size="14">${xml(String(reference || '').slice(0, 32))}</text></g>
    </svg>`;
  }
  function printLabel(svg) {
    const frame = document.createElement('iframe');
    frame.className = 'delivery-label-print-frame';
    frame.title = 'Print delivery QR label';
    frame.srcdoc = '<!doctype html><html><head><title>Apexwings delivery label</title><style>@page{margin:10mm}body{margin:0;background:white}svg{width:80mm;height:auto;display:block;print-color-adjust:exact}</style></head><body>' + svg + '</body></html>';
    frame.onload = () => {
      frame.contentWindow.addEventListener('afterprint', () => frame.remove(), {once:true});
      frame.contentWindow.focus();
      frame.contentWindow.print();
    };
    document.body.append(frame);
    setTimeout(() => frame.remove(), 60000);
  }
  async function mount(container, order) {
    if (!container) return;
    const labelKey = container.id || 'delivery-label';
    if (labelImages.has(labelKey)) URL.revokeObjectURL(labelImages.get(labelKey));
    labelImages.delete(labelKey);
    container.replaceChildren();
    const info = document.createElement('p');
    info.className = 'delivery-code-note';
    info.textContent = 'Preparing the delivery QR label…';
    container.append(info);
    let imageUrl;
    try {
      const code = parse(order.trackingCode), reference = order.orderRef || '';
      const svg = await labelSvg(code, reference);
      if (!container.isConnected) return;
      const blob = new Blob([svg], {type:'image/svg+xml'});
      imageUrl = URL.createObjectURL(blob);
      const image = document.createElement('img');
      image.src = imageUrl;
      image.alt = 'QR tracking label for ' + (reference || code);
      image.width = 240; image.height = 294;
      image.className = 'delivery-qr-image';
      const actions = document.createElement('div');
      actions.className = 'delivery-code-actions';
      const download = document.createElement('a');
      download.href = imageUrl;
      download.download = 'Apexwings-' + code + '.svg';
      download.className = 'delivery-code-button';
      download.textContent = 'Download label';
      const print = document.createElement('button');
      print.type = 'button'; print.className = 'delivery-code-button';
      print.textContent = 'Print label'; print.addEventListener('click', () => printLabel(svg));
      actions.append(download, print);
      info.textContent = 'Attach this label to the parcel. Its QR code opens tracking; it does not contain addresses or delivery PINs.';
      container.replaceChildren(image, actions, info);
      labelImages.set(labelKey, imageUrl);
    } catch (error) {
      info.textContent = error.message || 'The QR label is unavailable. You can still use the tracking code.';
    }
  }
  async function lookup(context, code) {
    if (!['vendor','admin','rider'].includes(context)) throw new Error('Choose a valid scanning context.');
    const response = await fetch('/api/deliveries/scan?' + new URLSearchParams({context, code:parse(code)}), {cache:'no-store', credentials:'same-origin'});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Unable to find that delivery.');
    return result;
  }
  function scan(context) {
    return new Promise(resolve => {
      const previousFocus = document.activeElement;
      const dialog = document.createElement('dialog');
      dialog.className = 'delivery-scan-dialog';
      dialog.setAttribute('aria-label', 'Scan a delivery label');
      dialog.innerHTML = `<div class="delivery-scan-heading"><h2>Scan a delivery label</h2><button type="button" class="delivery-code-button" data-close>Close</button></div>
        <p>Scan the QR code on the parcel, choose a label image, or enter the tracking code.</p>
        <video playsinline muted class="delivery-scan-video" hidden></video>
        <div class="delivery-code-actions"><button type="button" class="delivery-code-button" data-camera>Start camera</button><button type="button" class="delivery-code-button" data-stop hidden>Stop camera</button></div>
        <label class="delivery-scan-file">Choose a QR label image<input type="file" accept="image/*" data-image></label>
        <form><label>Tracking code or tracking link<input type="text" maxlength="500" autocomplete="off" spellcheck="false" required></label><button type="submit" class="delivery-code-button">Find delivery</button></form>
        <p class="delivery-scan-message" role="status" aria-live="polite">Camera and label images are processed on this device.</p>`;
      const video = dialog.querySelector('video'), camera = dialog.querySelector('[data-camera]');
      const stopButton = dialog.querySelector('[data-stop]'), image = dialog.querySelector('[data-image]');
      const form = dialog.querySelector('form'), message = dialog.querySelector('[role="status"]');
      let controls, busy = false, closed = false, cameraVersion = 0, resultValue = null;
      const stop = () => {
        cameraVersion++;
        controls?.stop(); controls = null;
        if (video.srcObject) video.srcObject.getTracks().forEach(track => track.stop());
        video.srcObject = null;
        video.hidden = true; camera.disabled = false; stopButton.hidden = true;
      };
      const onPageHide = () => {if (!closed) dialog.close();};
      const onVisibility = () => {if (document.hidden) stop();};
      const finish = () => {
        if (closed) return;
        closed = true; stop();
        window.removeEventListener('pagehide', onPageHide);
        document.removeEventListener('visibilitychange', onVisibility);
        dialog.remove(); previousFocus?.focus(); resolve(resultValue);
      };
      const process = async value => {
        if (busy || closed) return;
        busy = true; stop();
        form.querySelector('button').disabled = true;
        message.textContent = 'Finding your delivery…';
        try {
          const result = await lookup(context, value);
          if (closed) return;
          resultValue = result;
          dialog.close();
        } catch (error) {
          if (!closed) message.textContent = error.message || 'Unable to find this delivery. Try again.';
        } finally {
          busy = false; form.querySelector('button').disabled = false;
        }
      };
      camera.addEventListener('click', async () => {
        if (closed || busy || camera.disabled) return;
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
          message.textContent = 'Camera scanning needs HTTPS and a supported browser. Choose a label image or enter the tracking code instead.';
          return;
        }
        stop();
        const version = cameraVersion;
        camera.disabled = true; stopButton.hidden = false;
        message.textContent = 'Allow camera access, then point at the parcel’s QR label.';
        try {
          const reader = await scanner();
          if (closed || version !== cameraVersion) return;
          video.hidden = false;
          const active = await reader.decodeFromConstraints({video:{facingMode:{ideal:'environment'}}, audio:false}, video, (result, error, activeControls) => {
            if (result && !closed && version === cameraVersion) {activeControls.stop(); process(result.getText());}
          });
          if (closed || version !== cameraVersion) active.stop();
          else {controls = active; message.textContent = 'Point the camera at the delivery QR label.';}
        } catch (error) {
          if (closed || version !== cameraVersion) return;
          stop();
          message.textContent = error.name === 'NotAllowedError' ? 'Camera access was denied. Choose a label image or enter the tracking code instead.' : 'The camera could not start. Check camera access, choose a label image, or enter the code.';
        }
      });
      image.addEventListener('change', async () => {
        const file = image.files?.[0];
        if (!file || busy || closed) return;
        stop();
        if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) {
          message.textContent = 'Choose a label image smaller than 10 MB.'; return;
        }
        const url = URL.createObjectURL(file);
        busy = true;
        message.textContent = 'Reading the label image…';
        try {
          const reader = await scanner();
          if (closed) return;
          const result = await reader.decodeFromImageUrl(url);
          busy = false;
          await process(result.getText());
        } catch (_) {
          if (!closed) message.textContent = 'No readable QR code found. Choose a clearer label image or enter the tracking code.';
        } finally {busy = false; URL.revokeObjectURL(url); image.value = '';}
      });
      stopButton.addEventListener('click', stop);
      dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', finish, {once:true});
      form.addEventListener('submit', event => {event.preventDefault(); process(form.querySelector('input').value);});
      window.addEventListener('pagehide', onPageHide);
      document.addEventListener('visibilitychange', onVisibility);
      document.body.append(dialog);
      dialog.showModal();
      camera.focus();
    });
  }
  window.DeliveryCodes = {parse, trackingUrl, labelSvg, mount, lookup, scan};
  window.addEventListener('pagehide', event => {
    if (event.persisted) return;
    for (const url of labelImages.values()) URL.revokeObjectURL(url);
    labelImages.clear();
  });
})();
