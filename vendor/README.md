# Delivery QR libraries

These version-pinned browser libraries are served locally. QR generation and
image/camera decoding do not contact an external QR service.

- `qrcode-generator-2.0.4.js`: qrcode-generator 2.0.4, Kazuhiko Arase, MIT.
  Source: https://github.com/kazuhikoarase/qrcode-generator
  Package: https://www.npmjs.com/package/qrcode-generator
- `zxing-browser-0.2.1.min.js`: @zxing/browser 0.2.1, ZXing for JS, MIT.
  The published UMD build includes its ZXing decoding implementation, whose
  `@zxing/library` code is Apache-2.0 licensed. The corresponding license and the
  MIT license for its `ts-custom-error` helper are included separately.
  Source and usage: https://github.com/zxing-js/browser
  Package: https://www.npmjs.com/package/@zxing/browser

Copyright and license notices are retained alongside the files. The generator's
published source also contains its original copyright notice.
