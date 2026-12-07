/* 适配器：智慧树 · 共享课（studyvideoh5 / studyh5）
 * 模式：接口直刷（已实测 100%，含叶子课）
 *
 * 关键坑（都是实测踩出来的）：
 *   1. 叶子课（ishaveChildrenLesson = 0）的 lessonVideoId 必须是 0，不是课节 id，
 *      且 ev 签名第三位同样是 0。传错 → 服务端验签失败 → 421「该账号无权限」。
 *   2. 叶子课的进度存在 queryStuyInfo 的 data.lesson[lessonId]，
 *      有子集的课存在 data.lv[smallLessonId]。读错字段会以为「没刷上」。
 *   3. -12 = 需要滑块验证（粘性，只能人工过一次）
 *      -10 = 疑是多窗口观看（同号在别处播放），退避重试即可
 *   4. 必须从 studyvideoh5 域发起，其它域 SameSite=Lax 不发送会话 cookie
 */
(function () {
  'use strict';
  const SH = window.__SH__;
  if (!SH) return;

  const IV = '1g3qqdh4jvbskb9x';
  const HOME_KEY = '7q9oko0vqb3la20r';
  const VIDEO_KEY = 'azp53h0kft7qi78q';
  const EVKEY = 'zzpttjd';
  const BASE = 'https://studyservice-api.zhihuishu.com/gateway/t/v1/learning/';
  const API_SHARE = 'https://onlineservice-api.zhihuishu.com/gateway/t/v1/student/course/share/queryShareCourseInfo';

  const enc = new TextEncoder();
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  /* ---------- 加密 / 签名 ---------- */
  async function aesB64(keyStr, obj) {
    const key = await crypto.subtle.importKey('raw', enc.encode(keyStr), { name: 'AES-CBC' }, false, ['encrypt']);
    const ct = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: enc.encode(IV) }, key, enc.encode(JSON.stringify(obj)));
    let s = '';
    for (const b of new Uint8Array(ct)) s += String.fromCharCode(b);
    return btoa(s);
  }

  // XOR 循环密钥，每字符 2 位 hex（等价 python 的 tmp[-4:]）
  function getEv(list) {
    let ki = 0, ev = '';
    for (const ch of list.map(String).join(';')) {
      const x = ch.charCodeAt(0) ^ EVKEY.charCodeAt(ki % EVKEY.length);
      ki++;
      let h = x.toString(16);
      if (h.length < 2) h = '0' + h;
      ev += h.slice(-4);
    }
    return ev;
  }

  const HMS = (s) => {
    s = Math.max(0, Math.floor(s));
    return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':');
  };

  // watchPoint：每 2 秒一个点，值 = i//5+2
  const wp = (a, b) => {
    const o = [];
    for (let i = a; i <= b; i += 2) o.push(Math.floor(i / 5) + 2);
    return o.join(',');
  };

  async function post(url, data, key = VIDEO_KEY) {
    const ts = Date.now();
    const body = new URLSearchParams();
    body.append('secretStr', await aesB64(key, Object.assign({}, data, { dateFormate: ts })));
    body.append('dateFormate', String(ts));
    const r = await fetch(url, { method: 'POST', credentials: 'include', body });
    const t = await r.text();
    try { return JSON.parse(t); } catch (e) { return { code: -999, message: '非 JSON 响应: ' + t.slice(0, 80) }; }
  }

  const uuid = () => {
    const m = document.cookie.match(/(?:^|;\s*)CASLOGC=([^;]*)/);
    if (!m) return null;
    try { return JSON.parse(decodeURIComponent(m[1])).uuid || null; } catch (e) { return null; }
  };

  /* ---------- 取课程 + 章节树 ---------- */
  async function loadCourse(RAC) {
    const cj = await post(BASE + 'queryCourse', { recruitAndCourseId: RAC });
    if (!cj || !cj.data) throw new Error('queryCourse ' + (cj && (cj.code + ' ' + (cj.message || ''))));
    const recruitId = cj.data.recruitId;
    const ccCourseId = cj.data.courseInfo.courseId;

    const vj = await post(BASE + 'videolist', { recruitAndCourseId: RAC });
    if (!vj || !vj.data) throw new Error('videolist ' + (vj && vj.code));
    const courseId = vj.data.courseId || ccCourseId;

    const list = [];
    (vj.data.videoChapterDtos || []).forEach(ch => (ch.videoLessons || []).forEach(l => {
      const leaf = !l.ishaveChildrenLesson;
      const subs = (l.videoSmallLessons && l.videoSmallLessons.length)
        ? l.videoSmallLessons
        : [{ id: 0, videoId: l.videoId, videoSec: l.videoSec }];
      subs.forEach(s => list.push({
        leaf,
        chapterName: (ch.name || '').slice(0, 12),
        chapterId: ch.id,
        lessonId: l.id,
        lvId: leaf ? 0 : s.id,          // ★ 叶子课 = 0
        videoId: s.videoId,
        sec: s.videoSec || l.videoSec || 0,
        name: (l.name || '').slice(0, 40)
      }));
    }));

    // ★ lessonVideoIds 里不能出现 0，否则整个查询返回 null
    const realIds = [...new Set(list.filter(x => x.lvId !== 0).map(x => x.lvId))];
    const sj = await post(BASE + 'queryStuyInfo', {
      lessonIds: [...new Set(list.map(x => x.lessonId))],
      lessonVideoIds: realIds,
      recruitId
    });
    const lv = (sj && sj.data && sj.data.lv) || {};
    const les = (sj && sj.data && sj.data.lesson) || {};
    list.forEach(x => {
      x.done = Math.max(
        (lv[String(x.lvId)] || {}).studyTotalTime || 0,
        (les[String(x.lessonId)] || {}).studyTotalTime || 0   // ★ 叶子课进度在这里
      );
    });

    return { RAC, recruitId, ccCourseId, courseId, list };
  }

  /* ---------- 单个视频上报 ---------- */
  async function reportVideo(course, v, onTick) {
    const note = await post(BASE + 'prelearningNote', {
      ccCourseId: course.ccCourseId,
      chapterId: v.chapterId,
      isApply: 1,
      lessonId: v.lessonId,
      lessonVideoId: v.lvId,        // ★ 叶子课传 0
      recruitId: course.recruitId,
      videoId: v.videoId
    });
    if (!note || !note.data) {
      return { ok: false, note: 'prelearningNote ' + (note && (note.code + ' ' + (note.message || ''))) };
    }
    const token = btoa(String(note.data.studiedLessonDto.id));

    let prev = v.done;
    let captcha = 0;
    while (prev < v.sec) {
      const end = Math.min(prev + 480, v.sec);
      const raw = [
        course.recruitId, v.lessonId, v.lvId, v.videoId, v.chapterId,
        '0', end - prev, end, HMS(Math.min(v.sec, end)), (uuid() || '') + 'zhs'
      ];
      const r = await post(BASE + 'saveDatabaseIntervalTimeV2', {
        ewssw: wp(prev, end),
        sdsew: getEv(raw),
        zwsds: token,
        courseId: course.courseId
      });

      if (r && r.code === -12) {
        captcha++;
        if (captcha > 2) return { ok: false, note: '需要滑块验证：请在页面上播放一次视频，手动通过验证码后重试' };
        await sleep(40000);
        continue;
      }
      if (r && r.code === -10) {          // 多窗口，退避重试
        await sleep(8000);
        continue;
      }
      if (!r || r.code !== 0) {
        return { ok: false, note: (r && (r.message || r.msg)) || ('code ' + (r && r.code)) };
      }
      prev = end;
      if (onTick) onTick({ progress: `${prev}/${v.sec}s` });
      await sleep(700);
    }
    return { ok: true, note: `${v.sec}s 已满` };
  }

  /* ---------- 注册 ---------- */
  SH.register({
    id: 'zhs-share',
    name: '智慧树·共享课',
    priority: 60,
    hosts: [/studyvideoh5\.zhihuishu\.com$/, /studyh5\.zhihuishu\.com$/],
    tip: '接口直刷：课程进度由服务端回读确认，不依赖真实播放。',

    async ready() { return !!uuid(); },

    async courses() {
      const j = await post(API_SHARE, { status: 0, pageNo: 1, pageSize: 50 }, HOME_KEY);
      const list = (j && j.result && j.result.courseOpenDtos) || [];
      if (!list.length) {
        throw new Error('没有共享课（' + ((j && (j.code + ' ' + (j.message || ''))) || '空列表') + '）');
      }
      return list.map(c => ({
        id: c.secret,                       // recruitAndCourseId
        name: c.courseName,
        meta: (c.progress || c.studyRate || '0%') + ''
      }));
    },

    async tasks(RAC, kw) {
      const course = await loadCourse(RAC);
      let out = course.list.filter(x => x.done < x.sec).map(x => Object.assign({}, x, { course, total: x.sec }));
      const k = (kw || '').trim();
      if (k) out = out.filter(t => (t.name || '').indexOf(k) >= 0 || (t.chapterName || '').indexOf(k) >= 0);
      return out;
    },

    async run(task, onTick) {
      const course = task.course || await loadCourse(task.RAC);
      return reportVideo(course, task, onTick);
    }
  });
})();
