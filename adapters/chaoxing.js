/* 适配器：学习通 / 超星（chaoxing.com）
 * 模式：DOM 驱动 + 播放器加速（beta）
 * 说明：超星视频进度走 /mooc-ans/multimedia/log/a/{cpi}/{objectid}，带 enc 校验，
 *       未做签名逆向；此处走「真实播放 + 高倍速」，进度由播放器自己上报。
 */
(function () {
  'use strict';
  const SH = window.__SH__;
  if (!SH) return;

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  function qs() {
    return new URLSearchParams(location.search);
  }

  function courseCtx() {
    const p = qs();
    return {
      courseid: p.get('courseid') || '',
      clazzid: p.get('clazzid') || '',
      cpi: p.get('cpi') || '',
      title: (document.title || '').trim()
    };
  }

  function docs() {
    const arr = [document];
    for (const f of document.querySelectorAll('iframe')) {
      try { if (f.contentDocument) arr.push(f.contentDocument); } catch (e) {}
    }
    return arr;
  }

  function chapterNodes() {
    const out = [];
    for (const d of docs()) {
      d.querySelectorAll('[onclick*="toOld"], .posCatalog_select, .chapter_item, [class*="catalog_"]').forEach(el => {
        const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
        if (t && t.length < 60) out.push({ el, name: t, d });
      });
    }
    return out;
  }

  function currentVideo() {
    for (const d of docs()) {
      const v = d.querySelector('video');
      if (v) return v;
    }
    return null;
  }

  SH.register({
    id: 'cx',
    name: '学习通',
    hosts: [/chaoxing\.com$/],
    tip: 'beta：需要先在章节页打开一个视频，再点开始。超星有 enc 校验，走真实播放加速。',

    async ready() { return true; },

    async courses() {
      const c = courseCtx();
      const name = c.title || '当前课程';
      return [{ id: c.courseid || 'current', name: name.slice(0, 24), meta: c.clazzid ? 'clazz ' + c.clazzid : '' }];
    },

    async tasks(courseId, kw) {
      const nodes = chapterNodes();
      const k = (kw || '').trim();
      const list = nodes
        .filter(n => !k || n.name.indexOf(k) >= 0)
        .map((n, i) => ({ id: 'n' + i, name: n.name, path: n.name, total: 0, done: 0, raw: { idx: i } }));

      const v = currentVideo();
      if (v && v.duration > 0) {
        list.unshift({ id: 'video', name: '当前视频', path: '当前视频', total: Math.round(v.duration), done: 0, raw: { video: true } });
      }
      return list;
    },

    async run(task, onTick) {
      if (task.raw && task.raw.video) {
        const v = currentVideo();
        if (!v) return { ok: false, note: '没有视频' };
        try { v.muted = true; v.playbackRate = 16; const p = v.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
        const t0 = Date.now();
        while (v.currentTime < (v.duration || 0) - 1 && Date.now() - t0 < 40 * 60 * 1000) {
          if (onTick) onTick({ progress: `${Math.round(v.currentTime)}/${Math.round(v.duration)}s @${v.playbackRate}x` });
          await sleep(1000);
        }
        return { ok: true, note: '播放至结尾' };
      }

      // 章节项：点开，等播放器出现
      const nodes = chapterNodes();
      const n = nodes[task.raw.idx];
      if (!n) return { ok: false, note: '章节项已失效，请重新扫描' };
      n.el.click();
      await sleep(2500);
      const v = currentVideo();
      if (!v) return { ok: true, note: '已打开（非视频任务）' };
      try { v.muted = true; v.playbackRate = 16; const p = v.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
      return { ok: true, note: '已打开并加速' };
    }
  });
})();
