/* 适配器：智慧树 · 知识点掌握度（studywisdomh5）
 * 模式：知识点自测（可反复练习，取最近一次）
 *
 * ── 为什么这块最划算 ────────────────────────────────
 * 平时成绩 = 学习进度(20) + 学习习惯(5) + 互动(5) + 知识点掌握度(10)
 * 掌握度占 10 分，纯客观题，学习周期内**无限次重做，取最新一次结果**。
 * 而且题目是明文 DOM —— 不像章测试用 canvas 渲染需要从页面请求获取。
 *
 * ── 两个页面 ────────────────────────────────────
 * 热力图  /study/mastery?recruitAndCourseId=<secret>
 *   知识点树来自 queryMasteryNodeInfo，节点带 idHash / idStr
 * 测验页  /exam?name=<名称>&knowledgeId=<idHash>&idStr=<idStr>&recruitAndCourseId=<secret>
 *   5 道题全部渲染在 .exam-item 里，一次读完再提交
 *
 * ── 跨页状态 ────────────────────────────────────
 * 每答完一个知识点要跳转，JS 上下文会销毁，所以队列存 localStorage：
 *   sh_mastery_queue = { secret, points:[{name,idHash,idStr}], cursor, done:[], fail:[] }
 *
 * ── 两个必须知道的坑 ──────────────────────────────
 * 1. 每个知识点的题库大于 5 道，**每次进页面重新抽 5 题**。
 *    所以「先读一遍、之后再按选项下标批量提交」一定错位。
 *    必须读题和作答在同一次页面会话里完成（本适配器就是这么做的）。
 * 2. 掌握度得分是**向下取整**：93%→9 分，95%→9 分，96% 以上才是 10 分。
 *    所以低分知识点需要重做，把平均值顶上去。
 */
(function () {
  'use strict';
  const SH = window.__SH__;
  if (!SH) return;

  const QUEUE_KEY = 'sh_mastery_queue';
  const BANK_KEY = 'sh_exam_bank_v1';       // 与章测试共用题库
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  /* ---------------- 工具 ---------------- */

  const norm = (s) => String(s || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[（）()【】\[\]「」“”"'’，,。.、；;：:？?！!]/g, '')
    .toLowerCase();

  function realClick(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    const o = {
      bubbles: true, cancelable: true, view: window, button: 0,
      clientX: r.x + Math.min(20, r.width / 2),
      clientY: r.y + r.height / 2
    };
    el.dispatchEvent(new MouseEvent('mousedown', o));
    el.dispatchEvent(new MouseEvent('mouseup', o));
    el.dispatchEvent(new MouseEvent('click', o));
    return true;
  }

  const loadBank = () => { try { return JSON.parse(localStorage.getItem(BANK_KEY) || '{}'); } catch (e) { return {}; } };
  const loadQueue = () => { try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || 'null'); } catch (e) { return null; } };
  const saveQueue = (q) => { try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); } catch (e) {} };

  /* ---------------- 模式判断 ---------------- */

  const isExamPage = () => /\/exam(\?|$)/.test(location.pathname + location.search);
  const isMapPage = () => /\/study\/mastery/.test(location.pathname);
  const secretFromUrl = () => {
    const m = location.search.match(/recruitAndCourseId=([^&]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  };

  /* ---------------- 知识点树 ---------------- */

  let tree = null;

  // queryMasteryNodeInfo 的响应由页面自己发，这里等它回来
  function flatten(node, out) {
    if (!node) return out;
    const kids = node.children;
    if (!kids || !kids.length) {
      // 叶子 = 知识点
      if (node.idHash && node.idStr && node.nodeName) {
        out.push({ name: node.nodeName, idHash: node.idHash, idStr: node.idStr });
      }
    } else {
      kids.forEach(k => flatten(k, out));
    }
    return out;
  }

  function parseTree(text) {
    let j;
    try { j = JSON.parse(text); } catch (e) { return null; }
    const d = j && (j.data || j.rt);
    if (!d) return null;
    const themes = d.nodeThemeRespVos || [];
    if (!themes.length) return null;
    const points = [];
    themes.forEach(t => flatten(t, points));
    return points.length ? points : null;
  }

  async function waitTree(ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 15000)) {
      if (tree) return tree;
      // inject-mastery.js 把响应体写进这个 DOM 节点（跨 world 唯一可靠通道）
      const node = document.getElementById('sh-mastery-tree');
      const text = node && node.textContent;
      if (text) {
        const p = parseTree(text);
        if (p) {
          tree = p;
          console.info('[study-helper] 知识点树已解析：', p.length, '个');
          return p;
        }
      }
      await sleep(300);
    }
    return null;
  }

  function buildExamUrl(secret, p) {
    return 'https://studywisdomh5.zhihuishu.com/exam?name=' + encodeURIComponent(p.name) +
      '&knowledgeId=' + encodeURIComponent(p.idHash) +
      '&idStr=' + encodeURIComponent(p.idStr) +
      '&recruitAndCourseId=' + encodeURIComponent(secret);
  }

  /* ---------------- 测验页：读题 ---------------- */

  function readQuestions() {
    return Array.from(document.querySelectorAll('.exam-item')).map(it => {
      const type = ((it.querySelector('.quest-type') || {}).innerText || '').trim();
      const stem = ((it.querySelector('.quest-title .option-name') || {}).innerText || '').replace(/\s+/g, ' ').trim();
      const opts = Array.from(it.querySelectorAll('label.el-radio, label.el-checkbox')).map(lab => {
        const inp = lab.querySelector('input');
        const txtEl = lab.querySelector('.preStyle') || lab.querySelector('.el-radio__label') || lab;
        let text = (txtEl.innerText || '').replace(/\s+/g, ' ').trim();
        text = text.replace(/^[A-Z][.．、]\s*/, '');
        return { id: inp ? String(inp.value) : '', type: inp ? inp.type : '', text, lab };
      }).filter(o => /^\d+$/.test(o.id));
      return { type, stem, opts };
    }).filter(q => q.stem && q.opts.length);
  }

  function findOpt(q, text) {
    const want = norm(text);
    let hit = q.opts.find(o => norm(o.text) === want);
    if (hit) return hit;
    hit = q.opts.find(o => norm(o.text).endsWith(want) || norm(o.text).indexOf(want) >= 0);
    return hit || null;
  }

  async function answerQuestion(q, ansTexts) {
    let hit = 0;
    for (const t of ansTexts) {
      const o = findOpt(q, t);
      if (!o) continue;
      if (o.lab.querySelector('input').checked) { hit++; continue; }
      realClick(o.lab);
      await sleep(180);
      const inp = o.lab.querySelector('input');
      if (inp && !inp.checked) { inp.click(); await sleep(180); }
      if (inp && inp.checked) hit++;
    }
    return hit;
  }

  /* ---------------- 适配器 ---------------- */

  SH.register({
    id: 'zhs-mastery',
    name: '智慧树·知识点掌握度',
    priority: 95,
    hosts: [/^studywisdomh5\.zhihuishu\.com$/, /^fusioncourseh5\.zhihuishu\.com$/],
    tip: '热力图页扫描=列出知识点；开始=逐个打开测验页做练习。题库与章测试共用。掌握度可反复练习，取最近一次。',

    async ready() {
      return isExamPage() || isMapPage();
    },

    async courses() {
      const secret = secretFromUrl();
      const q = loadQueue();
      const label = isExamPage()
        ? '当前知识点（测验页）'
        : (q ? `进行中：${q.cursor}/${q.points.length}` : '知识点掌握度');
      return [{ id: secret || 'mastery', name: label, meta: isExamPage() ? '测验页' : '热力图' }];
    },

    async tasks() {
      if (isExamPage()) {
        // 测验页：只有一个任务 —— 当前这份卷
        const qs = readQuestions();
        return [{ id: 'current', name: `当前知识点（${qs.length} 题）`, total: 1, done: 0 }];
      }
      const points = await waitTree(15000);
      if (!points) throw new Error('没拿到知识点树，刷新热力图页重试');
      return points.map((p, i) => ({
        id: i,
        name: p.name,
        total: 1,
        done: 0,
        raw: p
      }));
    },

    async run(task, onTick) {
      const secret = secretFromUrl();
      if (!secret) return { ok: false, note: 'URL 里没有 recruitAndCourseId' };

      // ── 模式 A：热力图页 —— 建队列并跳到第一个知识点 ──
      if (isMapPage()) {
        const points = await waitTree(15000);
        if (!points) return { ok: false, note: '知识点树未就绪' };
        const q = { secret, points, cursor: 0, done: [], fail: [], startedAt: Date.now() };
        saveQueue(q);
        if (onTick) onTick({ progress: `共 ${points.length} 个知识点，跳转第一个…` });
        await sleep(600);
        location.href = buildExamUrl(secret, points[0]);
        return { ok: true, note: `队列已建（${points.length} 个），已跳转` };
      }

      // ── 模式 B：测验页 —— 作答当前知识点 ──
      const q = loadQueue();
      if (!q) return { ok: false, note: '没有进行中的队列，先去热力图页点「开始」' };

      const qs = readQuestions();
      if (!qs.length) return { ok: false, note: '没读到题目（页面可能还没渲染完）' };

      const bank = loadBank();
      let answered = 0, missed = 0;
      for (const item of qs) {
        const key = norm(item.stem);
        const ans = bank[key] || Object.keys(bank).find(k => k && (key.startsWith(k.slice(0, 24)) || k.startsWith(key.slice(0, 24))));
        const ansTexts = ans ? bank[ans] : null;
        if (!ansTexts) { missed++; continue; }
        const n = await answerQuestion(item, ansTexts);
        if (n) answered++; else missed++;
      }

      if (!answered) return { ok: false, note: `题库无此题（${qs.length} 题全部跳过）` };

      // ── 提交 ──
      // 实测：点 .submit 直接出「提交成功」toast，没有确认弹窗。
      // 但别的版本可能弹 .el-message-box，两种都兜住。
      const submit = document.querySelector('.submit') || Array.from(document.querySelectorAll('div,span,button'))
        .find(e => (e.innerText || '').trim() === '提交' && e.getBoundingClientRect().width > 20);
      if (!submit) return { ok: false, note: '找不到提交按钮' };
      realClick(submit);

      let submitted = false;
      for (let i = 0; i < 10; i++) {
        await sleep(600);
        const toasts = Array.from(document.querySelectorAll('.el-message'))
          .map(e => (e.innerText || '').trim()).filter(Boolean);
        if (toasts.some(t => /提交成功/.test(t))) { submitted = true; break; }
        const box = document.querySelector('.el-message-box, .el-dialog');
        if (box) {
          const ok = Array.from(box.querySelectorAll('button, .el-button'))
            .find(b => /确定|确认/.test((b.innerText || '').trim()));
          if (ok) realClick(ok);
          await sleep(2500);
          submitted = true;
          break;
        }
      }
      if (!submitted) return { ok: false, note: '提交未确认（没等到「提交成功」）' };

      // 提交后页面会重新抽题并刷新，读一下这次的掌握度（如果有）
      const bodyTxt = (document.body.innerText || '').replace(/\s+/g, ' ');
      const pctMatch = bodyTxt.match(/(\d+)%\s*掌握度/);

      // 记录进度，跳下一个
      q.done.push({
        name: q.points[q.cursor] ? q.points[q.cursor].name : '',
        answered, missed,
        pct: pctMatch ? +pctMatch[1] : null
      });
      q.cursor++;
      saveQueue(q);

      if (q.cursor < q.points.length) {
        const next = q.points[q.cursor];
        if (onTick) onTick({ progress: `已答 ${answered}/${qs.length}，跳转下一个：${next.name}` });
        await sleep(1200);
        location.href = buildExamUrl(q.secret, next);
        return { ok: true, note: `答 ${answered}/${qs.length}，跳转 ${q.cursor + 1}/${q.points.length}` };
      }

      // 全部跑完，回热力图
      if (onTick) onTick({ progress: '全部知识点已跑完，回热力图刷新掌握度' });
      await sleep(1000);
      location.href = 'https://studywisdomh5.zhihuishu.com/study/mastery?recruitAndCourseId=' + encodeURIComponent(q.secret);
      return { ok: true, note: `全部完成（${q.points.length} 个知识点）` };
    },

    async finish() {
      const q = loadQueue();
      if (!q) return { ok: false, note: '' };
      if (q.cursor >= q.points.length) {
        return { ok: true, note: `掌握度刷完：${q.done.length} 个知识点，回热力图看新的掌握度` };
      }
      return { ok: false, note: `还剩 ${q.points.length - q.cursor} 个知识点，重新点「开始」继续` };
    }
  });

  /* ---------------- 控制台 API ---------------- */

  window.__SH_MASTERY__ = {
    get queue() { return loadQueue(); },
    reset() { localStorage.removeItem(QUEUE_KEY); console.info('队列已清空'); },
    async list() {
      const p = await waitTree(10000);
      console.log(p);
      return p;
    },
    // 直接把热力图页的知识点树抓出来（调试用）
    async dump() {
      const p = await waitTree(10000);
      if (!p) return null;
      const s = JSON.stringify(p, null, 2);
      console.log(s);
      if (navigator.clipboard) navigator.clipboard.writeText(s).catch(() => {});
      return p;
    }
  };
})();
