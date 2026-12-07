/* MAIN world 注入（雨课堂）— 虚拟时钟
 * 只改写播放器的时间轴读取层：currentTime / paused / ended
 * 心跳由页面自己发出，签名与页面校验天然合法。
 */
(function () {
  'use strict';
  if (window.__SH_INJECT__) return;
  window.__SH_INJECT__ = true;

  const S = { on: false, mode: 'virtual', factor: 20, tick: 250, virt: new WeakMap(), timer: null, attached: null };

  /* 焦点伪装（必须在 MAIN world 才生效） */
  try {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.hasFocus = () => true;
  } catch (e) {}

  const P = HTMLMediaElement.prototype;
  const dTime = Object.getOwnPropertyDescriptor(P, 'currentTime');
  const dPaused = Object.getOwnPropertyDescriptor(P, 'paused');
  const dEnded = Object.getOwnPropertyDescriptor(P, 'ended');
  const isV = (el) => S.on && S.mode === 'virtual' && S.virt.has(el);

  try {
    Object.defineProperty(P, 'currentTime', {
      configurable: true,
      get() { return isV(this) ? S.virt.get(this) : dTime.get.call(this); },
      set(v) { if (isV(this)) { S.virt.set(this, Number(v) || 0); return; } try { dTime.set.call(this, v); } catch (e) {} }
    });
    Object.defineProperty(P, 'paused', { configurable: true, get() { return isV(this) ? false : dPaused.get.call(this); } });
    Object.defineProperty(P, 'ended', {
      configurable: true,
      get() {
        if (!isV(this)) return dEnded.get.call(this);
        const d = this.duration || 0;
        return d > 0 && S.virt.get(this) >= d - 0.05;
      }
    });
  } catch (e) {}

  const fire = (el, t) => { try { el.dispatchEvent(new Event(t)); } catch (e) {} };

  function pick() {
    const vs = Array.from(document.querySelectorAll('video')).filter(v => v.duration > 0 || v.readyState > 0);
    return vs[0] || document.querySelector('video');
  }

  function attach(v) {
    if (!v) return;
    if (S.attached && S.attached !== v) S.virt.delete(S.attached);
    S.attached = v;
    S.virt.set(v, 0);
    try { v.muted = true; v.pause(); } catch (e) {}
    fire(v, 'play'); fire(v, 'playing');
  }

  function step() {
    const v = S.attached;
    if (!v || !S.on) return;
    const dur = v.duration || 0;
    let t = S.virt.get(v) + (S.tick / 1000) * S.factor;
    if (dur > 0 && t > dur) t = dur;
    S.virt.set(v, t);
    fire(v, 'timeupdate');
    fire(v, 'progress');
    if (dur > 0 && t >= dur - 0.05) {
      fire(v, 'ended');
      stop();
      document.dispatchEvent(new CustomEvent('sh:ended'));
    }
  }

  function start() { stop(); S.timer = setInterval(step, S.tick); }
  function stop() { if (S.timer) { clearInterval(S.timer); S.timer = null; } }

  document.addEventListener('sh:cmd', function (ev) {
    let m; try { m = JSON.parse(ev.detail); } catch (e) { return; }
    let data = null;
    switch (m.action) {
      case 'ping': data = { ok: true, world: 'main' }; break;
      case 'start': {
        S.on = true;
        S.mode = m.mode || 'virtual';
        S.factor = Math.max(1, Math.min(200, Number(m.factor) || 20));
        const v = pick();
        if (!v) { data = { error: '没找到 video 元素' }; break; }
        if (S.mode === 'virtual') { attach(v); start(); }
        else {
          if (S.attached) S.virt.delete(S.attached);
          S.attached = v;
          try { v.muted = true; v.playbackRate = Math.min(16, Math.max(1, S.factor / 4)); const p = v.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
        }
        data = { ok: true, duration: v.duration || 0 };
        break;
      }
      case 'stop':
        S.on = false; stop();
        if (S.attached) S.virt.delete(S.attached);
        S.attached = null;
        data = { ok: true };
        break;
      case 'state': {
        const v = S.attached;
        data = { on: S.on, cur: v ? (isV(v) ? S.virt.get(v) : v.currentTime) : 0, dur: v ? (v.duration || 0) : 0 };
        break;
      }
      default: data = { error: 'unknown' };
    }
    document.dispatchEvent(new CustomEvent('sh:reply', { detail: JSON.stringify({ id: m.id, data }) }));
  });
})();
