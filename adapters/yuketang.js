/* 适配器：雨课堂（yuketang.cn）
 * 模式：虚拟时钟（MAIN world 接管播放器时间轴，心跳由页面自己发）
 * 需要在视频学习页 / 课堂回放页使用。
 */
(function () {
  'use strict';
  const SH = window.__SH__;
  if (!SH) return;

  /* ---- 与 MAIN world 的桥 ---- */
  let seq = 0;
  const waiting = new Map();
  document.addEventListener('sh:reply', (ev) => {
    let m; try { m = JSON.parse(ev.detail); } catch (e) { return; }
    const cb = waiting.get(m.id);
    if (cb) { waiting.delete(m.id); cb(m.data); }
  });
  function call(action, extra, timeout = 5000) {
    return new Promise((resolve) => {
      const id = ++seq;
      waiting.set(id, resolve);
      document.dispatchEvent(new CustomEvent('sh:cmd', { detail: JSON.stringify(Object.assign({ id, action }, extra || {})) }));
      setTimeout(() => { if (waiting.has(id)) { waiting.delete(id); resolve({ error: 'timeout' }); } }, timeout);
    });
  }

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  function video() {
    const vs = Array.from(document.querySelectorAll('video')).filter(v => v.duration > 0 || v.readyState > 0);
    return vs[0] || document.querySelector('video');
  }

  function clickNext() {
    const cand = [];
    document.querySelectorAll('button,a,div,span,li').forEach(el => {
      if (el.children.length > 2) return;
      const t = (el.textContent || '').trim();
      if (!t || t.length > 12) return;
      if (/^(下一节|下一讲|下一个|下一课)$/.test(t)) {
        const r = el.getBoundingClientRect();
        if (r.width > 0) cand.push(el);
      }
    });
    if (cand.length) { cand[0].click(); return true; }
    return false;
  }

  SH.register({
    id: 'ykt',
    name: '雨课堂',
    hosts: [/yuketang\.cn$/],
    tip: '虚拟时钟：接管 currentTime/paused/ended，页面以为在正常播放。请在视频页使用。',

    async ready() {
      const p = await call('ping');
      return !!(p && p.ok);
    },

    async courses() {
      // 雨课堂课程列表在 SPA 里，直接读页面上的课程卡片；读不到就给当前页
      const names = [];
      document.querySelectorAll('[class*="course"],[class*="card"]').forEach(el => {
        const t = (el.innerText || '').split('\n')[0].trim();
        if (t && t.length > 3 && t.length < 40 && !names.includes(t)) names.push(t);
      });
      if (names.length > 1) return names.slice(0, 20).map((n, i) => ({ id: 'c' + i, name: n }));
      return [{ id: 'current', name: (document.title || '当前页面').slice(0, 24), meta: '当前页' }];
    },

    async tasks(courseId, kw) {
      const v = video();
      if (!v) return [];
      const dur = Math.round(v.duration || 0);
      const name = (document.title || '当前视频').slice(0, 30);
      const k = (kw || '').trim();
      if (k && name.indexOf(k) < 0) return [];
      return [{ id: 'cur', name, path: name, total: dur, done: 0, raw: {} }];
    },

    async run(task, onTick) {
      const start = await call('start', { mode: 'virtual', factor: 20 });
      if (!start || start.error) return { ok: false, note: (start && start.error) || '启动失败' };
      const dur = start.duration || task.total || 0;

      const done = await new Promise((resolve) => {
        const t0 = Date.now();
        const iv = setInterval(async () => {
          const st = await call('state');
          if (st && st.cur != null && onTick) onTick({ progress: `${Math.round(st.cur)}/${Math.round(st.dur || dur)}s` });
          if (!st || !st.on) { clearInterval(iv); resolve(false); }
          if (Date.now() - t0 > 15 * 60 * 1000) { clearInterval(iv); resolve(false); }
        }, 700);
        const onEnd = () => { clearInterval(iv); resolve(true); };
        document.addEventListener('sh:ended', onEnd, { once: true });
      });

      await call('stop');
      if (done) {
        await sleep(1200);
        clickNext();
      }
      return { ok: done, note: done ? '时间轴已跑满' : '未完成（可能被弹题拦住）' };
    }
  });
})();
