/* 适配器：智慧树 · 成绩分析（stuonline）
 * 模式：只读解析 —— 不提交、不改任何东西
 *
 * ── 为什么要这个 ────────────────────────────────
 * 同样是共享课，每门课的权重完全不同：
 *   职业生涯规划：总成绩 = 平时40 + 章测试20 + 期末40
 *   大学与青年发展：总成绩 = 平时100 + 章测试×0 + 期末×0
 * 大学与青年发展的章测试公式是「÷ 总分 × 0」，做了也不计分。
 * 开刷前先读规则卡，才能知道「该刷什么、刷了有没有用」。
 *
 * ── 页面结构 ────────────────────────────────────
 * 顶部：`37 当前课程总得分 = 20 平时成绩 + 17 平时测试成绩 + 0 见面课 + 0 期末`
 * 标签：#LRStuCourse_pag / #LR_StudyHabit_pag / #LRCourseForum_pag /
 *       #LRKnowledgeMaster_pag / #LR_ChapterTesting_pag / #LRMeetLevy_pag
 * 每个标签下：`我的得分 X/Y分`
 * 底部：成绩规则卡（老师配的，可能没有）
 */
(function () {
  'use strict';
  const SH = window.__SH__;
  if (!SH) return;

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  const TABS = [
    { id: 'LRStuCourse_pag', name: '学习进度', auto: '接口直刷', key: 'progress' },
    { id: 'LR_StudyHabit_pag', name: '学习习惯', auto: '只能靠时间（每天≥25分钟）', key: 'habit' },
    { id: 'LRCourseForum_pag', name: '我的互动', auto: '不建议自动（有效性由系统判定）', key: 'forum' },
    { id: 'LRKnowledgeMaster_pag', name: '知识点掌握度', auto: '可全自动（明文题目，可无限重做）', key: 'mastery' },
    { id: 'LR_ChapterTesting_pag', name: '平时测试', auto: '题目归档（章测试）', key: 'test' },
    { id: 'LRMeetLevy_pag', name: '见面课', auto: '签到/现场，无法自动', key: 'meet' }
  ];

  const bodyText = () => (document.body.innerText || '').replace(/\s+/g, ' ');

  /* ---------------- 解析 ---------------- */

  // 顶部总分解：`37 当前课程总得分 = 20 平时成绩 ... + 17 平时测试成绩 + ...`
  function parseTotal() {
    const t = bodyText();
    const m = t.match(/(\d+(?:\.\d+)?)\s*当前课程总得分\s*=\s*(.+?)(?:\s*学习进度\s*学习习惯|$)/);
    if (!m) return null;
    const total = parseFloat(m[1]);
    const parts = [];
    const re = /(\d+(?:\.\d+)?)\s*(平时成绩|平时测试成绩|见面课成绩|期末考试成绩)/g;
    let x;
    while ((x = re.exec(m[2])) !== null) parts.push({ name: x[2], score: parseFloat(x[1]) });
    return { total, parts };
  }

  // 规则卡里的权重
  function parseRules() {
    const t = bodyText();
    const out = { total: null, parts: {}, raw: null };
    const clean = (s) => String(s || '').replace(/^[+\s]+/, '').trim();

    const mt = t.match(/总成绩\(100分\)\s*=\s*(.+?)(?:\s*\d、|$)/);
    if (mt) {
      out.raw = mt[1].slice(0, 200);
      const re = /([^\s+]+?成绩)\((\d+(?:\.\d+)?)分\)/g;
      let x;
      while ((x = re.exec(mt[1])) !== null) out.parts[clean(x[1])] = parseFloat(x[2]);
    }

    const mp = t.match(/平时成绩\s*=\s*(.+?)(?:\s*学习结束之前|$)/);
    if (mp) {
      out.raw = (out.raw ? out.raw + ' | ' : '') + mp[1].slice(0, 200);
      const re2 = /([^\s+=]+?成绩)\((\d+(?:\.\d+)?)分\)/g;
      let y;
      while ((y = re2.exec(mp[1])) !== null) out.parts['平时-' + clean(y[1])] = parseFloat(y[2]);
    }

    // 章测试公式里的乘数：×20 或 *20 或 ×0 或 *0
    // ×0 说明这门课的章测试不计分（大学与青年发展就是这样）
    const mc = t.match(/平时测试成绩\s*=\s*[^×*]*[×*]\s*(\d+(?:\.\d+)?)/);
    if (mc) out.chapterWeight = parseFloat(mc[1]);

    return out;
  }

  function currentTabScore() {
    const m = bodyText().match(/我的得分\s*([\d.]+)\s*\/\s*([\d.]+)\s*分/);
    return m ? { got: parseFloat(m[1]), full: parseFloat(m[2]) } : null;
  }

  // 学习习惯：已规律 N 天 / 还需 N 天 / 建议学习时长 N 分钟
  // 这一项服务端按真实日期判定，没有任何加速办法，只能提前知道还剩多少天
  function parseHabit() {
    const t = bodyText();
    const d = t.match(/已规律学习\s*(\d+)\s*天/);
    const n = t.match(/还需规律学习\s*(\d+)\s*天/);
    const m = t.match(/建议学习时长[：:]\s*(\d+)\s*分钟/);
    if (!d && !n) return null;
    return {
      done: d ? +d[1] : null,
      need: n ? +n[1] : null,
      minutes: m ? +m[1] : 25
    };
  }

  // 学习截止时间（规则卡里的「学/习/时/间 A 至 B」）
  function parseDeadline() {
    const t = bodyText();
    const m = t.match(/学\/习\/时\/间\s*([\d-]+\s*[\d:]+)\s*至\s*([\d-]+\s*[\d:]+)/);
    return m ? m[2].trim() : null;
  }

  /* ---------------- 适配器 ---------------- */

  SH.register({
    id: 'zhs-grade',
    name: '智慧树·成绩分析',
    priority: 95,
    hosts: [/^stuonline\.zhihuishu\.com$/],
    tip: '只读解析：扫描各维度得分与权重，告诉你哪些能刷、值多少分。不提交任何东西。',

    async ready() { return !!document.querySelector('.course_tab'); },

    async courses() {
      const t = bodyText();
      const name = (t.match(/^(\S+?)\s*在线学堂/) || [])[1] || '当前课程';
      const m = location.search.match(/recruitId=(\d+)/);
      return [{ id: m ? m[1] : 'grade', name, meta: '成绩分析' }];
    },

    async tasks() {
      return TABS.map((t, i) => ({ id: i, name: t.name, total: 1, done: 0, raw: t }));
    },

    async run(task, onTick) {
      const tab = task.raw;
      const el = document.getElementById(tab.id);
      if (!el) return { ok: false, note: '标签不存在' };
      el.click();
      await sleep(1800);
      const s = currentTabScore();
      if (!s) return { ok: false, note: '没读到分数' };
      const gain = s.full - s.got;
      const note = `${s.got}/${s.full}分` + (gain > 0 ? `（可补 ${gain}）` : '（已满）') + ' · ' + tab.auto;
      if (onTick) onTick({ progress: note });
      return { ok: true, note };
    },

    async finish() {
      // 回到第一个标签，避免停在某个奇怪的位置
      const first = document.getElementById(TABS[0].id);
      if (first) first.click();
      await sleep(800);

      const total = parseTotal();
      const rules = parseRules();
      const habit = parseHabit();
      const deadline = parseDeadline();
      const lines = [];

      if (total) lines.push(`当前总得分 ${total.total}：` + total.parts.map(p => `${p.name} ${p.score}`).join(' + '));
      if (rules.raw) lines.push('规则卡：' + rules.raw);
      if (rules.chapterWeight === 0) lines.push('⚠ 章测试权重为 0 —— 做了不计分，别浪费时间');
      if (habit) lines.push(`学习习惯：已规律 ${habit.done} 天，还需 ${habit.need} 天（每天 ≥${habit.minutes} 分钟）`);
      if (deadline) lines.push(`学习截止 ${deadline}，学习习惯刷不了只能熬，越早开始越好`);

      console.info('[study-helper] 成绩分析', { total, rules, habit, deadline });
      return { ok: true, note: lines.join('；').slice(0, 240) };
    }
  });

  /* ---------------- 控制台 API ---------------- */

  window.__SH_GRADE__ = {
    report() {
      const r = { total: parseTotal(), rules: parseRules() };
      console.log(JSON.stringify(r, null, 2));
      if (navigator.clipboard) navigator.clipboard.writeText(JSON.stringify(r, null, 2)).catch(() => {});
      return r;
    }
  };
})();
