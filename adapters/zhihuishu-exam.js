/* 适配器：智慧树 · 共享课章节测验（onlineexamh5new）
 * 模式：题目归档（题库 + 导出/导入）
 *
 * ── 为什么必须这么绕 ────────────────────────────────
 * 题干由 dynamic-fonts 组件用 canvas 绘制，DOM 里是空节点：
 *   <div class="subject_describe dynamic-fonts"><div></div><!----></div>
 * innerText / textContent 都是空字符串，所以「从页面读题」这条路走不通。
 *
 * 唯一可靠来源是 doHomework 接口响应体（含明文题干 HTML）。
 * 该接口参数 secretStr 用 AES 加密，密钥未公开，没法自己构造请求，
 * 只能在页面发请求时抓响应 —— 由 inject-exam.js 在 MAIN world 完成。
 *
 * ── 选项顺序是随机的 ────────────────────────────────
 * 页面明示「选择题选项顺序为随机排列」，所以题库必须按**选项内容**匹配，
 * 绝不能按 A/B/C/D 或下标。input.value 是稳定的 optionId，用它定位。
 *
 * ── 页面校验 ────────────────────────────────────────
 * 保存答案时可能弹滑块（"滑块验证未通过，不能答题"）。一旦出现，
 * 本适配器立刻中止，避免把整套题答成 0 分（第十一章就是这么废的）。
 */
(function () {
  'use strict';
  const SH = window.__SH__;
  if (!SH) return;

  const API_HOST = 'studentexam-api.zhihuishu.com';
  const BANK_KEY = 'sh_exam_bank_v1';
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  /* ---------------- 工具 ---------------- */

  const norm = (s) => String(s || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/[\s\u3000]+/g, '')
    .replace(/[（）()【】\[\]「」“”"'’，,。.、；;：:？?！!]/g, '')
    .toLowerCase();

  // 真实鼠标事件序列：页面监听 mousedown/mouseup 才认，单纯 .click() 有时无效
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

  const btnByText = (txt) => Array.from(document.querySelectorAll('button'))
    .find(b => (b.innerText || '').trim() === txt && b.getBoundingClientRect().width > 20);

  const msgs = () => Array.from(document.querySelectorAll('.el-message'))
    .map(e => (e.innerText || '').trim()).filter(Boolean);

  const blocked = () => msgs().some(m => /滑块|验证未通过|异常/.test(m));

  /* ---------------- 抓到的试卷 ---------------- */

  let paper = null;        // { name, questions: [{type, stem, options:[{id,text}]}] }
  let paperRaw = null;
  let aborted = null;      // 页面校验失败/致命错误时置为原因字符串，后续全部跳过

  function parsePaper(text) {
    let j;
    try { j = JSON.parse(text); } catch (e) { return null; }
    const rt = j && j.rt;
    if (!rt) return null;
    const base = rt.examBase || {};
    const qs = [];
    (base.workExamParts || []).forEach(p => (p.questionDtos || []).forEach(q => qs.push(q)));
    if (!qs.length) return null;

    const strip = (h) => String(h || '').replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

    return {
      name: base.name || '未命名测验',
      total: qs.length,
      questions: qs.map(q => ({
        type: (q.questionType && q.questionType.name) || '',
        stem: strip(q.name),
        options: (q.questionOptions || []).map(o => ({ id: String(o.id), text: strip(o.content) }))
      }))
    };
  }

  // inject-exam.js 会同时写 DOM 节点和 postMessage。
  // 优先读 DOM：postMessage 有竞态（MAIN world 在 document_start 就可能抓到包，
  // 而本脚本要等 document_idle 才挂监听器），DOM 内容不会丢。
  const PAPER_DOM_ID = 'sh-exam-paper';

  function readFromDom() {
    const node = document.getElementById(PAPER_DOM_ID);
    const text = node && node.textContent;
    if (!text) return null;
    return parsePaper(text);
  }

  // postMessage 兜底
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || !d.__sh_exam__ || typeof d.body !== 'string') return;
    const p = parsePaper(d.body);
    if (p && !paper) { paper = p; paperRaw = d.body; console.info('[study-helper] 试卷已解析（postMessage）：', p.name, p.total, '题'); }
  });

  async function waitPaper(ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 12000)) {
      if (!paper) {
        const p = readFromDom();
        if (p) { paper = p; paperRaw = document.getElementById(PAPER_DOM_ID).textContent; console.info('[study-helper] 试卷已解析：', p.name, p.total, '题'); }
      }
      if (paper) return paper;
      await sleep(250);
    }
    return null;
  }

  /* ---------------- 题库 ---------------- */

  function loadBank() {
    try { return JSON.parse(localStorage.getItem(BANK_KEY) || '{}'); } catch (e) { return {}; }
  }
  function saveBank(b) {
    try { localStorage.setItem(BANK_KEY, JSON.stringify(b)); } catch (e) { /* ignore */ }
  }

  // 从题库取某题的答案（选项内容数组）
  function lookup(bank, stem) {
    const k = norm(stem);
    if (bank[k]) return bank[k];
    // 退一步：前缀匹配（题干尾部可能有细微差异）
    for (const bk of Object.keys(bank)) {
      if (bk && (k.startsWith(bk.slice(0, 24)) || bk.startsWith(k.slice(0, 24)))) return bank[bk];
    }
    return null;
  }

  /* ---------------- DOM 操作 ---------------- */

  const blocks = () => Array.from(document.querySelectorAll('.examPaper_subject'));

  // 只认真正的选项输入框：checkbox/radio，且 value 是纯数字 optionId
  // （提交后的只读页面上会出现 value="true" 之类的杂项 input，必须排除）
  const isOptionInput = (inp) =>
    !!inp && (inp.type === 'checkbox' || inp.type === 'radio') && /^\d+$/.test(String(inp.value || ''));

  // 在指定题块内按选项文本找 nodeLab
  function findOption(blk, text) {
    const want = norm(text);
    const labs = Array.from(blk.querySelectorAll('.nodeLab'))
      .map(lab => ({ lab, inp: lab.querySelector('input') }))
      .filter(x => isOptionInput(x.inp));
    // 先精确匹配
    for (const { lab, inp } of labs) {
      if (norm(lab.innerText).endsWith(want) || norm(lab.innerText) === want) return { lab, inp };
    }
    // 再包含匹配
    for (const { lab, inp } of labs) {
      if (norm(lab.innerText).indexOf(want) >= 0) return { lab, inp };
    }
    return null;
  }

  async function selectOption(blk, opt) {
    const hit = findOption(blk, opt.text);
    if (!hit) return false;
    if (hit.inp.checked) return true;
    realClick(hit.lab);
    await sleep(200);
    if (!hit.inp.checked) { hit.inp.click(); await sleep(200); }
    return hit.inp.checked;
  }

  /* ---------------- 适配器 ---------------- */

  const ctx = () => {
    const m = location.hash.match(/dohomework\/(\d+)\/([^/]+)\/([^/]+)\/(\d+)\/(\d+)\/(\d+)/);
    if (!m) return null;
    return { recruitId: m[1], token: m[2], examId: m[3], courseId: m[4], p5: m[5], p6: m[6] };
  };

  SH.register({
    id: 'zhs-exam',
    name: '智慧树·章节测验',
    priority: 90,                      // 高于共享课适配器，考试域只命中这个
    hosts: [/^onlineexamh5new\.zhihuishu\.com$/],
    tip: '题干在接口里（页面是 canvas 渲染）。扫描=解析试卷，开始=按题库填写并提交。控制台可用 __SH_EXAM__.export() 导出题目。',

    async ready() {
      return !!ctx();
    },

    async courses() {
      const c = ctx();
      const p = await waitPaper(8000);
      return [{
        id: c ? c.examId : 'exam',
        name: p ? p.name : '当前测验',
        meta: p ? p.total + ' 题' : '等待页面数据…'
      }];
    },

    async tasks() {
      const p = await waitPaper(12000);
      if (!p) throw new Error('没抓到试卷，刷新页面后重试');
      // 每题一个任务；run 负责填这一题并保存
      return p.questions.map((q, i) => ({
        id: i,
        name: `${i + 1}. [${q.type}] ${q.stem.slice(0, 28)}`,
        total: 1,
        done: 0,
        raw: q
      }));
    },

    async run(task, onTick) {
      if (aborted) return { ok: false, note: '已中止：' + aborted };

      const p = paper;
      if (!p) return { ok: false, note: '试卷未就绪' };

      const idx = task.id;
      const q = p.questions[idx];
      const blk = blocks()[idx];
      if (!blk) return { ok: false, note: '题块不存在' };

      // 页面校验一旦出现，后面每道题的保存都会失败，直接整体放弃
      if (blocked()) {
        aborted = '滑块验证未通过';
        return { ok: false, note: '页面校验未通过（滑块），已中止整套' };
      }

      // 必须保证翻页同步：无论这题答没答，都要点「下一题」推进，
      // 否则下一题的 run 会把当前题当成它的题块，整卷错位。
      // 间隔 2.2s 是实测出来的：1.6s 会触发滑块，2.2s 全程无触发。
      const next = btnByText('下一题') || btnByText('保存');
      const advance = async () => {
        if (next) { realClick(next); await sleep(2200); }
      };

      const bank = loadBank();
      const ans = lookup(bank, q.stem);
      if (!ans || !ans.length) {
        await advance();
        return { ok: false, note: '题库无此题，已跳过' };
      }

      let hit = 0;
      for (const text of ans) {
        if (await selectOption(blk, { text })) hit++;
      }
      if (!hit) {
        await advance();
        return { ok: false, note: '选项没匹配上，已跳过' };
      }

      await advance();

      if (blocked()) {
        aborted = '保存时滑块验证未通过';
        return { ok: false, note: '保存时页面校验未通过（滑块），已中止整套' };
      }

      if (onTick) onTick({ progress: `已选 ${hit}/${ans.length} 项` });
      return { ok: true, note: `填 ${hit} 项` };
    },

    /* core.js 在队列跑完后调用（若存在） */
    async finish() {
      if (aborted) return { ok: false, note: '未提交：' + aborted + '（答案可能只存了一部分）' };
      if (blocked()) return { ok: false, note: '页面校验未解除，跳过提交' };

      const sub = btnByText('提交作业');
      if (!sub) return { ok: false, note: '找不到提交按钮' };
      realClick(sub);
      await sleep(2500);

      const box = document.querySelector('.el-message-box');
      if (box) {
        const ok = Array.from(box.querySelectorAll('button'))
          .find(b => (b.innerText || '').trim() === '确定');
        if (ok) realClick(ok);
        await sleep(6000);
      }

      // 结果弹窗里带分数
      const dlg = Array.from(document.querySelectorAll('.el-dialog, .el-message-box'))
        .map(d => (d.innerText || '').replace(/\s+/g, ' '))
        .find(t => /得分|满分/.test(t));
      if (dlg) {
        const m = dlg.match(/得分为?\s*(\d+)/);
        return { ok: true, note: m ? `得分 ${m[1]}` : '已提交' };
      }
      return { ok: true, note: '已提交（未读到分数）' };
    }
  });

  /* ---------------- 控制台 API ---------------- */

  window.__SH_EXAM__ = {
    get paper() { return paper; },
    get raw() { return paperRaw; },

    // 导出题目，交给 AI 或人工作答
    export() {
      if (!paper) { console.warn('还没抓到试卷'); return null; }
      const out = {
        exam: paper.name,
        note: '按 content 回填，answer 填选项的 content 原文数组',
        questions: paper.questions.map((q, i) => ({
          n: i + 1,
          type: q.type,
          stem: q.stem,
          options: q.options.map(o => o.text)
        }))
      };
      const s = JSON.stringify(out, null, 2);
      console.log(s);
      if (navigator.clipboard) navigator.clipboard.writeText(s).catch(() => {});
      return out;
    },

    // 导入答案：{ "题干": ["选项内容", ...] } 或 [{stem, answer:[...]}]
    import(data) {
      const bank = loadBank();
      let n = 0;
      const add = (stem, ans) => {
        if (!stem || !Array.isArray(ans) || !ans.length) return;
        bank[norm(stem)] = ans;
        n++;
      };
      if (Array.isArray(data)) data.forEach(d => add(d.stem, d.answer));
      else Object.keys(data).forEach(k => add(k, data[k]));
      saveBank(bank);
      console.info('[study-helper] 已写入题库：', n, '题，共', Object.keys(bank).length, '题');
      return n;
    },

    bank() { return loadBank(); },
    clearBank() { localStorage.removeItem(BANK_KEY); }
  };
})();
