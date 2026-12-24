// Thin WebSocket client for the room relay in server.js. The host's browser runs the hunt;
// everyone else sends inputs to the host and draws the views it sends back.
export class Net {
  constructor() { this.on = {}; this.ws = null; this.id = null; this.code = null; }
  open() {
    return new Promise((res, rej) => {
      const ws = this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
      ws.onopen = () => res(); ws.onerror = () => rej(new Error('no server'));
      ws.onclose = () => this.on.closed && this.on.closed();
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } const h = this.on[m.t]; if (h) h(m); };
    });
  }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  create(name) { this.send({ t: 'create', name }); }
  join(code, name) { this.send({ t: 'join', code, name }); }
  toHost(d) { this.send({ t: 'host', d }); }
  toAll(d) { this.send({ t: 'all', d }); }
  to(id, d) { this.send({ t: 'to', id, d }); }
  close() { if (this.ws) { this.ws.onclose = null; this.ws.close(); } }
}
