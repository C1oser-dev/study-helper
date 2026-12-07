/* 适配器：智慧树 · AI 智课（polymas.com）
 * 模式：接口直刷（已实测 100%）
 *
 * 这套系统没有加密也没有签名，上报就是普通 JSON：
 *   POST /student-course/study/student/record/report
 *   { startWatchTime, endWatchTime, startDate, endDate,
 *     studyTotalTime, clientType, courseId, resourceId }
 * 服务端不校验真实播放时长，报多少认多少。
 *
 * 注意：课程页 URL 里带着全部需要的 id
 *   /agent-course-full/{courseId}/{libraryFolderId}/{resourceId}/{classId}/stu/study
 */
(function () {
  'use strict';
  const SH = window.__SH__;
  if (!SH) return;

  const API = 'https://cloudapi.polymas.com';
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());

  async function jpost(url, body) {
    const r = await fetch(url, {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const t = await r.text();
    try { return JSON.parse(t); } catch (e) { return { code: -999, msg: '非 JSON: ' + t.slice(0, 80) }; }
  }

  async function jget(url) {
    const r = await fetch(url, { method: 'GET', credentials: 'include' });
    const t = await r.text();
    try { return JSON.parse(t); } catch (e) { return { code: -999, msg: '非 JSON: ' + t.slice(0, 80) }; }
  }

  // 从课程页 URL 解析 id
  function parseCtx() {
    const m = location.pathname.match(/agent-course-full\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\/stu/);
    if (!m) return null;
    return { courseId: m[1], libraryFolderId: m[2], resourceId: m[3], classId: m[4] };
  }

  async function loadTree(ctx) {
    // 课程名 / term 从 getCourseInfo 取；queryTree 本身不强制要 term
    let courseName = '', term = null;
    try {
      const gj = await jget(API + '/basic-course/course/getCourseInfo?courseId=' + encodeURIComponent(ctx.courseId));
      if (gj && gj.data) { courseName = gj.data.courseName || ''; term = gj.data.term || null; }
    } catch (e) { /* 取不到也能继续 */ }

    const body = {
      libraryFolderId: ctx.libraryFolderId,
      classId: ctx.classId,
      courseId: ctx.courseId
    };
    if (term) body.term = term;

    const tj = await jpost(API + '/student-course/study/student/resource/queryTree', body);
    if (!tj || tj.code !== 200) throw new Error('queryTree ' + (tj && (tj.code + ' ' + (tj.msg || ''))));

    const files = [];
    const walk = (arr, chapter) => {
      (arr || []).forEach(n => {
        const d = n.detail || {};
        if (d.classify === 'folder') {
          walk(n.children, (d.title || '').slice(0, 12));
        } else {
          let dur = 0;
          try { dur = JSON.parse(d.ext || '{}').duration || 0; } catch (e) {}
          files.push({
            resourceId: d.bizId,
            name: (d.title || '').slice(0, 40),
            chapterName: chapter,
            sec: dur,
            done: n.isFinished ? dur : Math.round(dur * (n.completePercentage || 0) / 100)
          });
        }
      });
    };
    walk(tj.data, '');
    return { ctx, term, files, courseName };
  }

  SH.register({
    id: 'polymas',
    name: '智慧树·AI智课',
    priority: 60,
    hosts: [/polymas\.com$/],
    tip: '接口直刷：这套系统不校验真实播放时长，报多少认多少。',

    async ready() { return true; },

    async courses() {
      const ctx = parseCtx();
      if (!ctx) {
        // 不在课程页：提示点进去（课程页 URL 里带着全部需要的 id）
        throw new Error('请先点进课程页（地址栏需含 agent-course-full/{courseId}/{libFolderId}/.../{classId}/stu）');
      }
      let name = '当前课程';
      try {
        const gj = await jget(API + '/basic-course/course/getCourseInfo?courseId=' + encodeURIComponent(ctx.courseId));
        if (gj && gj.data && gj.data.courseName) name = gj.data.courseName;
      } catch (e) {}
      return [{ id: ctx.courseId, name, meta: '当前页' }];
    },

    async tasks(courseId, kw) {
      const ctx = parseCtx();
      if (!ctx) throw new Error('请先点进课程页（地址栏要含 agent-course-full/...）');
      const tree = await loadTree(ctx);
      let out = tree.files.filter(f => f.done < f.sec);
      const k = (kw || '').trim();
      if (k) out = out.filter(t => (t.name || '').indexOf(k) >= 0 || (t.chapterName || '').indexOf(k) >= 0);
      return out.map(f => Object.assign({}, f, { tree }));
    },

    async run(task, onTick) {
      const tree = task.tree || await loadTree(parseCtx());
      const now = new Date();
      const start = new Date(now.getTime() - Math.min(task.sec, 1800) * 1000);
      const r = await jpost(API + '/student-course/study/student/record/report', {
        startWatchTime: 0,
        endWatchTime: task.sec,
        startDate: fmt(start),
        endDate: fmt(now),
        studyTotalTime: task.sec,
        clientType: 'Windows',
        courseId: tree.ctx.courseId,
        resourceId: task.resourceId
      });
      if (r && r.code === 200) {
        const rate = r.data && r.data.completeRate;
        if (onTick) onTick({ progress: `completeRate ${rate}%` });
        return { ok: true, note: `100%（${Math.round(task.sec / 60)} 分钟）` };
      }
      return { ok: false, note: (r && (r.msg || r.message)) || ('code ' + (r && r.code)) };
    }
  });
})();
