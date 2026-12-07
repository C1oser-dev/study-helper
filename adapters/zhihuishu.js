/* 适配器：智慧树（zhihuishu.com）
 * 模式：接口直刷（已实测 100%）
 *   课程   hikeservice.zhihuishu.com/student/course/aided/getMyCourseList
 *   资源树 studyresources.zhihuishu.com/.../queryResourceMenuTree
 *   标记   .../stuViewFile
 *   上报   hike-teaching.zhihuishu.com/stuStudy/saveStuStudyRecord  (md5 签名)
 */
(function () {
  'use strict';
  const SH = window.__SH__;
  if (!SH) return;

  const SALT = 'o6xpt3b#Qy$Z';
  const API_MY = 'https://hikeservice.zhihuishu.com/student/course/aided/getMyCourseList';
  const API_TREE = 'https://studyresources.zhihuishu.com/studyResources/stuResouce/queryResourceMenuTree';
  const API_VIEW = 'https://studyresources.zhihuishu.com/studyResources/stuResouce/stuViewFile';
  const API_REC = 'https://hike-teaching.zhihuishu.com/stuStudy/saveStuStudyRecord';

  /* --- 精简 md5（签名用） --- */
  function md5(s) {
    function rl(n, c) { return (n << c) | (n >>> (32 - c)); }
    function au(x, y) { const l = (x & 0xFFFF) + (y & 0xFFFF); return (((x >> 16) + (y >> 16) + (l >> 16)) << 16) | (l & 0xFFFF); }
    function cmn(q, a, b, x, s, t) { return au(rl(au(au(a, q), au(x, t)), s), b); }
    function ff(a, b, c, d, x, s, t) { return cmn((b & c) | (~b & d), a, b, x, s, t); }
    function gg(a, b, c, d, x, s, t) { return cmn((b & d) | (c & ~d), a, b, x, s, t); }
    function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t); }
    function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | ~d), a, b, x, s, t); }
    function sb(str) { const n = str.length, w = []; for (let i = 0; i < n * 8; i += 8) w[i >> 5] = (w[i >> 5] || 0) | (str.charCodeAt(i / 8) << (i % 32)); return w; }
    const x = sb(unescape(encodeURIComponent(s)));
    const len = s.length * 8;
    x[len >> 5] = (x[len >> 5] || 0) | (0x80 << (len % 32));
    x[(((len + 64) >>> 9) << 4) + 14] = len;
    let a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
    for (let i = 0; i < x.length; i += 16) {
      const oa = a, ob = b, oc = c, od = d;
      a = ff(a, b, c, d, x[i] | 0, 7, -680876936); d = ff(d, a, b, c, x[i + 1] | 0, 12, -389564586);
      c = ff(c, d, a, b, x[i + 2] | 0, 17, 606105819); b = ff(b, c, d, a, x[i + 3] | 0, 22, -1044525330);
      a = ff(a, b, c, d, x[i + 4] | 0, 7, -176418897); d = ff(d, a, b, c, x[i + 5] | 0, 12, 1200080426);
      c = ff(c, d, a, b, x[i + 6] | 0, 17, -1473231341); b = ff(b, c, d, a, x[i + 7] | 0, 22, -45705983);
      a = ff(a, b, c, d, x[i + 8] | 0, 7, 1770035416); d = ff(d, a, b, c, x[i + 9] | 0, 12, -1958414417);
      c = ff(c, d, a, b, x[i + 10] | 0, 17, -42063); b = ff(b, c, d, a, x[i + 11] | 0, 22, -1990404162);
      a = ff(a, b, c, d, x[i + 12] | 0, 7, 1804603682); d = ff(d, a, b, c, x[i + 13] | 0, 12, -40341101);
      c = ff(c, d, a, b, x[i + 14] | 0, 17, -1502002290); b = ff(b, c, d, a, x[i + 15] | 0, 22, 1236535329);
      a = gg(a, b, c, d, x[i + 1] | 0, 5, -165796510); d = gg(d, a, b, c, x[i + 6] | 0, 9, -1069501632);
      c = gg(c, d, a, b, x[i + 11] | 0, 14, 643717713); b = gg(b, c, d, a, x[i] | 0, 20, -373897302);
      a = gg(a, b, c, d, x[i + 5] | 0, 5, -701558691); d = gg(d, a, b, c, x[i + 10] | 0, 9, 38016083);
      c = gg(c, d, a, b, x[i + 15] | 0, 14, -660478335); b = gg(b, c, d, a, x[i + 4] | 0, 20, -405537848);
      a = gg(a, b, c, d, x[i + 9] | 0, 5, 568446438); d = gg(d, a, b, c, x[i + 14] | 0, 9, -1019803690);
      c = gg(c, d, a, b, x[i + 3] | 0, 14, -187363961); b = gg(b, c, d, a, x[i + 8] | 0, 20, 1163531501);
      a = gg(a, b, c, d, x[i + 13] | 0, 5, -1444681467); d = gg(d, a, b, c, x[i + 2] | 0, 9, -51403784);
      c = gg(c, d, a, b, x[i + 7] | 0, 14, 1735328473); b = gg(b, c, d, a, x[i + 12] | 0, 20, -1926607734);
      a = hh(a, b, c, d, x[i + 5] | 0, 4, -378558); d = hh(d, a, b, c, x[i + 8] | 0, 11, -2022574463);
      c = hh(c, d, a, b, x[i + 11] | 0, 16, 1839030562); b = hh(b, c, d, a, x[i + 14] | 0, 23, -35309556);
      a = hh(a, b, c, d, x[i + 1] | 0, 4, -1530992060); d = hh(d, a, b, c, x[i + 4] | 0, 11, 1272893353);
      c = hh(c, d, a, b, x[i + 7] | 0, 16, -155497632); b = hh(b, c, d, a, x[i + 10] | 0, 23, -1094730640);
      a = hh(a, b, c, d, x[i + 13] | 0, 4, 681279174); d = hh(d, a, b, c, x[i] | 0, 11, -358537222);
      c = hh(c, d, a, b, x[i + 3] | 0, 16, -722521979); b = hh(b, c, d, a, x[i + 6] | 0, 23, 76029189);
      a = hh(a, b, c, d, x[i + 9] | 0, 4, -640364487); d = hh(d, a, b, c, x[i + 12] | 0, 11, -421815835);
      c = hh(c, d, a, b, x[i + 15] | 0, 16, 530742520); b = hh(b, c, d, a, x[i + 2] | 0, 23, -995338651);
      a = ii(a, b, c, d, x[i] | 0, 6, -198630844); d = ii(d, a, b, c, x[i + 7] | 0, 10, 1126891415);
      c = ii(c, d, a, b, x[i + 14] | 0, 15, -1416354905); b = ii(b, c, d, a, x[i + 5] | 0, 21, -57434055);
      a = ii(a, b, c, d, x[i + 12] | 0, 6, 1700485571); d = ii(d, a, b, c, x[i + 3] | 0, 10, -1894986606);
      c = ii(c, d, a, b, x[i + 10] | 0, 15, -1051523); b = ii(b, c, d, a, x[i + 1] | 0, 21, -2054922799);
      a = ii(a, b, c, d, x[i + 8] | 0, 6, 1873313359); d = ii(d, a, b, c, x[i + 15] | 0, 10, -30611744);
      c = ii(c, d, a, b, x[i + 6] | 0, 15, -1560198380); b = ii(b, c, d, a, x[i + 13] | 0, 21, 1309151649);
      a = ii(a, b, c, d, x[i + 4] | 0, 6, -145523070); d = ii(d, a, b, c, x[i + 11] | 0, 10, -1120210379);
      c = ii(c, d, a, b, x[i + 2] | 0, 15, 718787259); b = ii(b, c, d, a, x[i + 9] | 0, 21, -343485551);
      a = au(a, oa); b = au(b, ob); c = au(c, oc); d = au(d, od);
    }
    function hx(n) { let s = ''; for (let i = 0; i < 4; i++) s += ('0' + ((n >> (i * 8)) & 0xFF).toString(16)).slice(-2); return s; }
    return hx(a) + hx(b) + hx(c) + hx(d);
  }

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const jget = async (u) => { const r = await fetch(u, { credentials: 'include' }); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { _raw: t.slice(0, 200) }; } };

  function uuid() {
    const m = document.cookie.match(/(?:^|;\s*)CASLOGC=([^;]*)/);
    if (!m) return null;
    try { return JSON.parse(decodeURIComponent(m[1])).uuid || null; } catch (e) { return null; }
  }

  SH.register({
    id: 'zhs',
    name: '智慧树',
    hosts: [/zhihuishu\.com$/, /polymas\.com$/],
    tip: '接口直刷：进度由服务端回读确认，不依赖真实播放。',

    async ready() { return !!uuid(); },

    async courses() {
      const u = uuid();
      const j = await jget(API_MY + '?uuid=' + encodeURIComponent(u) + '&data=' + encodeURIComponent(new Date().toISOString().replace('Z', '') + 'Z') + '&_=' + Date.now());
      const list = (j && j.result && j.result.startInngcourseList) || [];
      if (!list.length && /polymas\.com$/.test(location.hostname)) {
        throw new Error('请到 www.zhihuishu.com 打开（polymas 域名下跨站 cookie 不发送）');
      }
      return list.map(c => ({ id: c.courseId, name: c.courseName, meta: c.studyRate + '%' }));
    },

    async tasks(courseId, kw) {
      const j = await jget(API_TREE + '?courseId=' + courseId + '&_=' + Date.now());
      const out = [];
      const walk = (n, path) => {
        const p = path ? path + ' / ' + n.name : n.name;
        if (n.type === 1) {
          const isVideo = n.dataType === 3;
          const total = n.totalTime || 0;
          const done = n.studyTime || 0;
          const need = isVideo ? done < total : true;
          if (need) out.push({ id: n.id, name: n.name, path: p, total, done, courseId, raw: { dataType: n.dataType } });
        } else (n.childList || []).forEach(c => walk(c, p));
      };
      (j.rt || []).forEach(n => walk(n, ''));
      const k = (kw || '').trim();
      return k ? out.filter(t => (t.path || '').indexOf(k) >= 0 || (t.name || '').indexOf(k) >= 0) : out;
    },

    async run(task, onTick) {
      const u = uuid();
      const cid = task.courseId;
      const info = await jget(API_VIEW + '?courseId=' + cid + '&fileId=' + task.id + '&_=' + Date.now());
      if (task.raw.dataType !== 3) {
        return info && info.rt ? { ok: true, note: '已标记浏览' } : { ok: false, note: 'view 失败' };
      }
      const total = (info.rt && info.rt.totalTime) || task.total || 0;
      let prev = Number(task.done) || 0;
      let guard = 0;
      while (prev < total && guard < 400) {
        guard++;
        const end = Math.min(prev + 60, total);
        const now = Date.now();
        const p = {
          uuid: String(u), courseId: String(cid), fileId: String(task.id),
          studyTotalTime: String(end - prev),
          startWatchTime: String(prev), endWatchTime: String(end),
          startDate: String(now - (end - prev) * 1000), endDate: String(now)
        };
        p.signature = md5(SALT + p.uuid + p.courseId + p.fileId + p.studyTotalTime + p.startDate + p.endDate + p.endWatchTime + p.startWatchTime + p.uuid);
        const qs = Object.keys(p).map(k => k + '=' + encodeURIComponent(p[k])).join('&') + '&_=' + Date.now();
        const j = await jget(API_REC + '?' + qs);
        if (j.rt === null || j.rt === undefined) return { ok: false, note: 'rt null' };
        prev = Number(j.rt);
        if (onTick) onTick({ progress: `${prev}/${total}s` });
        await sleep(80);
      }
      return { ok: prev >= total, note: `${prev}/${total}s` };
    }
  });
})();
