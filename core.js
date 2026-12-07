/* 网课助手 · 通用版 — 核心：适配器注册 + 统一面板 + 任务调度
 * 适配器契约：
 *   {
 *     id, name, hosts: [/regex/],
 *     ready() -> Promise<bool>
 *     courses() -> Promise<[{id, name, meta}]>
 *     tasks(courseId, keyword) -> Promise<[{id, name, path, total, done, raw}]>
 *     run(task, onTick) -> Promise<{ok, done, total, note}>
 *     finish() -> Promise<{ok, note}>   // 可选，队列跑完后收尾（考试提交用）
 *   }
 */
(function () {
  'use strict';
  if (window.__SH__) return;
  console.info('[study-helper] content script loaded:', location.hostname, '| frame:', window === window.top ? 'top' : 'child');
  if (window !== window.top) return;      // 面板只挂顶层

  const SH = window.__SH__ = {
    adapters: [],
    active: null,
    running: false,
    stopFlag: false,
    queue: [],
    cursor: 0,
    ok: 0,
    err: 0,
    log: [],
    cur: null,
    register(a) { this.adapters.push(a); console.info('[study-helper] adapter registered:', a.id, '| total:', this.adapters.length); }
  };

  const host = location.hostname;
  // 同一域名可能命中多个适配器（如 studyvideoh5 同时命中 zhs 与 share），按 priority 取高者
  const pickAdapter = () => SH.adapters
    .filter(a => a.hosts.some(r => r.test(host)))
    .sort((x, y) => (y.priority || 0) - (x.priority || 0))[0];

  /* ---------------- UI ---------------- */
  const rootHost = document.createElement('div');
  rootHost.id = 'sh-helper-host';
  rootHost.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;width:340px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;';
  const root = rootHost.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    .card{background:#fff;border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,.2);border:1px solid #e6e8eb;overflow:hidden;font-size:13px;color:#1f2329}
    .hd{display:flex;align-items:center;gap:8px;padding:10px 12px;background:linear-gradient(135deg,#2b3a67,#4a5f9e);color:#fff;cursor:move;user-select:none}
    .hd .t{font-weight:600;flex:1;font-size:13px}
    .hd .tag{font-size:10px;padding:1px 6px;border-radius:99px;background:rgba(255,255,255,.22)}
    .hd .btn{cursor:pointer;padding:2px 6px;border-radius:6px;background:rgba(255,255,255,.2)}
    .bd{padding:12px}.bd.hide{display:none}
    .row{display:flex;align-items:center;gap:8px;margin-bottom:8px}
    .row label{flex:1;font-size:12px;color:#646a73}
    select,input{width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid #d0d3d6;border-radius:8px;font-size:12px;background:#fff;color:#1f2329;outline:none}
    select:focus,input:focus{border-color:#2b6cff}
    .btns{display:flex;gap:8px;margin-top:10px}
    button{flex:1;padding:8px 0;border:none;border-radius:8px;font-size:13px;cursor:pointer;font-weight:500}
    .primary{background:#2b6cff;color:#fff}.primary:disabled{background:#b9cdfd}
    .danger{background:#ff5a5a;color:#fff}.ghost{background:#f2f3f5;color:#1f2329}.ghost:disabled{color:#b0b4ba}
    .bar{height:6px;background:#e9ecef;border-radius:99px;overflow:hidden;margin:10px 0 6px}
    .bar>i{display:block;height:100%;width:0;background:linear-gradient(90deg,#2b6cff,#4f9bff);transition:width .25s}
    .info{font-size:12px;color:#646a73;line-height:1.6;background:#f7f8fa;border-radius:8px;padding:8px;margin-top:8px;word-break:break-all}
    .log{max-height:120px;overflow:auto;font-size:11px;color:#646a73;line-height:1.5;margin-top:6px}
    .log div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ok{color:#0a8f4c}.err{color:#e34d4d}
    .st{font-size:11px;color:#8f959e;margin-top:8px;line-height:1.5}
  </style>
  <div class="card">
    <div class="hd"><span class="t">网课助手</span><span class="tag" id="plat">-</span><span class="btn" id="min">—</span></div>
    <div class="bd" id="bd">
      <div class="row"><label>课程</label></div>
      <div class="row"><select id="course"><option value="">加载中…</option></select></div>
      <div class="row"><label>关键词（留空=全部）</label></div>
      <div class="row"><input id="kw" placeholder="如：量子物理基础 / 第3章" /></div>
      <div class="btns"><button class="ghost" id="scan">扫描</button><button class="primary" id="go">开始</button></div>
      <div class="bar"><i id="pbar"></i></div>
      <div class="info" id="info">初始化…</div>
      <div class="log" id="log"></div>
      <div class="st" id="tip"></div>
    </div>
  </div>`;

  const $ = (id) => root.getElementById(id);
  const elCourse = $('course'), elKw = $('kw'), elGo = $('go'), elScan = $('scan');
  const elBar = $('pbar'), elInfo = $('info'), elLog = $('log'), elPlat = $('plat'), elTip = $('tip');

  let courses = [];
  let pollTimer = null;

  const setInfo = (h) => { elInfo.innerHTML = h; };
  const pushLog = (h) => {
    const d = document.createElement('div');
    d.innerHTML = h;
    elLog.insertBefore(d, elLog.firstChild);
    while (elLog.children.length > 60) elLog.removeChild(elLog.lastChild);
  };

  function renderProgress() {
    const total = SH.queue.length;
    const pct = total ? Math.round((SH.cursor / total) * 100) : 0;
    elBar.style.width = pct + '%';
    setInfo(`<b>${SH.cursor}/${total}</b>（${pct}%）　成功 <b class="ok">${SH.ok}</b>　失败 <b class="err">${SH.err}</b>` +
      (SH.cur ? `<br>▶ ${SH.cur.name || ''}` : ''));
  }

  /* ---------------- 调度 ---------------- */
  async function startRun() {
    const A = SH.active;
    if (!A) return;
    const courseId = elCourse.value;
    if (!courseId) { setInfo('<span class="err">先选课程</span>'); return; }
    if (SH.running) return;

    setInfo('扫描任务…');
    const list = await A.tasks(courseId, elKw.value.trim());
    if (!list.length) { setInfo('<span class="ok">没有需要处理的任务</span>'); return; }

    SH.queue = list;
    SH.cursor = 0; SH.ok = 0; SH.err = 0; SH.log = []; SH.stopFlag = false; SH.running = true;
    elLog.innerHTML = '';
    elGo.textContent = '停止'; elGo.className = 'danger'; elScan.disabled = true;
    renderProgress();

    for (; SH.cursor < SH.queue.length && !SH.stopFlag; SH.cursor++) {
      const task = SH.queue[SH.cursor];
      SH.cur = task;
      renderProgress();
      try {
        const r = await A.run(task, (t) => {
          if (t && t.progress != null) {
            elBar.style.width = Math.round((SH.cursor / SH.queue.length) * 100) + '%';
            setInfo(`<b>${SH.cursor + 1}/${SH.queue.length}</b>　${task.name}<br>${t.progress}`);
          }
        });
        if (r && r.ok) { SH.ok++; pushLog(`<span class="ok">✓</span> ${task.name} — ${r.note || '完成'}`); }
        else { SH.err++; pushLog(`<span class="err">✗</span> ${task.name} — ${(r && r.note) || '失败'}`); }
      } catch (e) {
        SH.err++;
        pushLog(`<span class="err">✗</span> ${task.name} — ${String(e && e.message || e).slice(0, 80)}`);
      }
      renderProgress();
    }

    // 可选收尾钩子（考试类适配器用它提交试卷）
    if (!SH.stopFlag && typeof A.finish === 'function') {
      try {
        const f = await A.finish();
        if (f) pushLog((f.ok ? '<span class="ok">■</span> ' : '<span class="err">■</span> ') + (f.note || '收尾完成'));
      } catch (e) {
        pushLog('<span class="err">■ 收尾失败：' + String(e && e.message || e).slice(0, 80) + '</span>');
      }
    }

    SH.running = false;
    SH.cur = null;
    elGo.textContent = '开始'; elGo.className = 'primary'; elScan.disabled = false;
    setInfo(`本轮结束：成功 <b class="ok">${SH.ok}</b>　失败 <b class="err">${SH.err}</b>`);
  }

  function stopRun() {
    SH.stopFlag = true;
    elTip.textContent = '正在停止…（当前任务跑完就停）';
  }

  /* ---------------- 事件 ---------------- */
  elGo.addEventListener('click', () => (SH.running ? stopRun() : startRun()));

  elScan.addEventListener('click', async () => {
    const A = SH.active;
    if (!A) return;
    const courseId = elCourse.value;
    if (!courseId) { setInfo('<span class="err">先选课程</span>'); return; }
    elScan.disabled = true;
    setInfo('扫描中…');
    try {
      const list = await A.tasks(courseId, elKw.value.trim());
      const totalSec = list.reduce((s, t) => s + Math.max(0, (t.total || 0) - (t.done || 0)), 0);
      setInfo(`待处理 <b>${list.length}</b> 个任务` + (totalSec ? `，约 ${Math.floor(totalSec / 60)} 分钟内容` : '') +
        (list.length ? `<br>首个：${list[0].name}` : ''));
    } catch (e) { setInfo('<span class="err">扫描失败：' + String(e && e.message || e) + '</span>'); }
    elScan.disabled = false;
  });

  let collapsed = false;
  $('min').addEventListener('click', (e) => {
    e.stopPropagation();
    collapsed = !collapsed;
    $('bd').classList.toggle('hide', collapsed);
    $('min').textContent = collapsed ? '+' : '—';
  });
  let drag = false, sx = 0, sy = 0, ox = 0, oy = 0;
  $('min').parentElement.addEventListener('mousedown', (e) => {
    if (e.target.id === 'min') return;
    drag = true;
    const r = rootHost.getBoundingClientRect();
    sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top;
    rootHost.style.right = 'auto'; rootHost.style.bottom = 'auto';
    rootHost.style.left = ox + 'px'; rootHost.style.top = oy + 'px';
    e.preventDefault();
  });
  window.addEventListener('mousemove', (e) => {
    if (!drag) return;
    rootHost.style.left = (ox + e.clientX - sx) + 'px';
    rootHost.style.top = (oy + e.clientY - sy) + 'px';
  });
  window.addEventListener('mouseup', () => { drag = false; });

  /* ---------------- 启动 ---------------- */
  async function boot() {
    const A = pickAdapter();
    if (!A) { elPlat.textContent = '不支持'; setInfo('当前站点没有对应适配器'); return; }
    SH.active = A;
    elPlat.textContent = A.name;
    elTip.textContent = A.tip || '';
    try {
      const ok = await A.ready();
      if (!ok) { setInfo('<span class="err">未登录或页面未就绪</span>'); return; }
      courses = await A.courses();
      if (!courses.length) { elCourse.innerHTML = '<option value="">没有课程</option>'; setInfo('没有可用的课程'); return; }
      elCourse.innerHTML = courses.map(c =>
        `<option value="${c.id}">${c.name}${c.meta ? ' · ' + c.meta : ''}</option>`).join('');
      setInfo(`就绪 · ${courses.length} 门课程`);
    } catch (e) {
      setInfo('<span class="err">初始化失败：' + String(e && e.message || e) + '</span>');
    }
  }

  document.documentElement.appendChild(rootHost);

  // 适配器排在 core.js 之后注入，必须等它们注册完再启动
  let tries = 0;
  const waiter = setInterval(() => {
    tries++;
    if (SH.adapters.length) {
      clearInterval(waiter);
      boot();
    } else if (tries > 60) {           // 约 3 秒
      clearInterval(waiter);
      elPlat.textContent = '无适配器';
      setInfo('<span class="err">适配器未加载</span><br>检查 chrome://extensions 里是否有报错');
    }
  }, 50);
})();
