// Voice chat: browsers talk to each other directly (WebRTC); the game server only introduces them.
import { SET, setOpt, onOpt } from './settings.js';
export class Voice {
  constructor(send, changed) { this.send = send; this.changed = changed; this.peers = new Map(); this.me = 0; this.state = 0; this.muted = new Set(); this.talk = false; this.ids = new Set(); onOpt((k, v) => { if (k === 'voice') for (const p of this.peers.values()) p.el.volume = v; if (k === 'ptt') this.gate(); }); }
  get possible() { return !!(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.RTCPeerConnection); }
  async toggle() { // off -> on -> muted -> on
    if (!this.possible) return 'insecure'; if (this.state) { this.state = this.state === 1 ? 2 : 1; this.gate(); this.tell(); return 'ok'; } if (this.asking) return 'ok'; this.asking = true;
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e) { return e.name === 'NotAllowedError' ? 'denied' : 'nomic'; } finally { this.asking = false; }
    this.state = 1; this.meter(this, this.stream); this.gate(); this.tell(); for (const id of this.ids) this.addMic(this.peer(id)); return 'ok';
  }
  tell() { this.send({ t: 'mic', s: this.state }); this.changed(); }
  gate() { const on = this.state === 1 && (!SET.ptt || this.talk); this.stream?.getAudioTracks().forEach(t => { t.enabled = on; }); }
  push(on) { this.talk = on; this.gate(); }
  meter(o, stream) { try { this.ac ||= new AudioContext(); this.ac.resume(); const a = this.ac.createAnalyser(); a.fftSize = 512; this.ac.createMediaStreamSource(stream).connect(a); o.an = a; } catch { /* no level meter */ } }
  level(o) { if (!o?.an) return 0; const b = this.buf ||= new Uint8Array(512); o.an.getByteTimeDomainData(b); let s = 0; for (const v of b) s += (v - 128) ** 2; return Math.sqrt(s / b.length) / 128; }
  talking(id) { if (id === this.me) return this.state === 1 && (!SET.ptt || this.talk) && this.level(this) > 0.02; const p = this.peers.get(id); return !!p && !this.muted.has(id) && this.level(p) > 0.015; }
  roster(ids) { this.ids = new Set(ids.filter(i => i !== this.me)); for (const [id, p] of this.peers) if (!this.ids.has(id)) { p.pc.close(); p.el.remove(); this.peers.delete(id); } if (this.stream) for (const id of this.ids) if (!this.peers.has(id)) this.addMic(this.peer(id)); }
  mute(id) { this.muted.has(id) ? this.muted.delete(id) : this.muted.add(id); const p = this.peers.get(id); if (p) p.el.muted = this.muted.has(id); this.changed(); }
  addMic(p) { if (p.mic || !this.stream) return; p.mic = true; for (const t of this.stream.getAudioTracks()) p.pc.addTrack(t, this.stream); }
  peer(id) {
    let p = this.peers.get(id); if (p) return p; const pc = new RTCPeerConnection({ iceServers: this.stun ? [{ urls: this.stun.split(',') }] : [] }), el = document.createElement('audio'); el.autoplay = true; el.volume = SET.voice; el.muted = this.muted.has(id); document.body.append(el);
    p = { id, pc, el, polite: this.me > id, making: false, ice: [] }; this.peers.set(id, p); const out = d => this.send({ t: 'rtc', to: id, d });
    pc.onnegotiationneeded = async () => { try { p.making = true; await pc.setLocalDescription(); out({ sdp: pc.localDescription }); } catch (e) { console.warn('voice', e); } finally { p.making = false; } };
    pc.onicecandidate = e => e.candidate && out({ ice: e.candidate }); pc.onconnectionstatechange = () => { p.live = pc.connectionState === 'connected'; if (pc.connectionState === 'failed') pc.restartIce(); };
    pc.ontrack = e => { const s = e.streams[0] || new MediaStream([e.track]); el.srcObject = s; el.play().catch(() => {}); this.meter(p, s); }; return p;
  }
  async signal(from, d) {
    if (!window.RTCPeerConnection || !this.ids.has(from)) return; const p = this.peer(from), pc = p.pc;
    try {
      if (d.sdp) { const clash = d.sdp.type === 'offer' && (p.making || pc.signalingState !== 'stable'); p.skip = !p.polite && clash; if (p.skip) return; await pc.setRemoteDescription(d.sdp); for (const c of p.ice.splice(0)) await pc.addIceCandidate(c); if (d.sdp.type === 'offer') { this.addMic(p); await pc.setLocalDescription(); this.send({ t: 'rtc', to: from, d: { sdp: pc.localDescription } }); } }
      else if (d.ice) { if (!pc.remoteDescription) p.ice.push(d.ice); else await pc.addIceCandidate(d.ice).catch(e => { if (!p.skip) throw e; }); }
    } catch (e) { console.warn('voice', e); }
  }
}
