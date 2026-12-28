# Lova Editor

A free video editor for iPhone. Everything runs on the device: no account, no server, no ads.

- `www/` is the whole app: plain JavaScript, WebGL and WebAudio, with the AI models in `www/models/`.
- `ios/` is a small Swift shell that shows it as an iPhone app.
- `npm start` opens it at http://localhost:5178 and `npm test` runs the logic tests. Add `?selftest` to the address to test the real app.
- The "iPhone app" workflow (Actions tab, Run workflow) builds `LovaEditor.ipa`. It is unsigned: install it with a sideloading tool and your own Apple ID.
