const out = document.getElementById('out');

function log(msg) {
  out.textContent = `${msg}\n${out.textContent}`.slice(0, 4000);
}

async function boot() {
  const response = await fetch('./zigline_web.wasm');
  const bytes = await response.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const exports = instance.exports;

  exports.zigline_init();
  log(`WASM loaded · exported skills: ${exports.zigline_skill_count()}`);

  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${wsProto}//${window.location.host}/ws`);
  ws.addEventListener('open', () => log('Connected to Zigline /ws gateway'));
  ws.addEventListener('message', (evt) => {
    exports.zigline_push_event(evt.data.length);
  });

  document.querySelectorAll('[data-dtmf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const digit = btn.dataset.dtmf.charCodeAt(0);
      const skillIndex = exports.zigline_route_dtmf(digit);
      log(`DTMF ${btn.dataset.dtmf} -> matched skill index #${skillIndex}`);
    });
  });

  let last = performance.now();
  function frame(now) {
    exports.zigline_step(now - last);
    last = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => log(`Boot failed: ${err.message}`));
