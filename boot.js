/* 救活层：三平台前端 CDN 都会对 JS 返回 403 / 卡死，导致白屏。
 * 做法：检测 app 根节点为空 → 带 referrerPolicy:unsafe-url 重新注入官方 bundle。
 * 这是让适配器能拿到页面上下文的必要前置。
 */
(function () {
  'use strict';
  if (window !== window.top) return;
  if (window.__SH_BOOT__) return;
  window.__SH_BOOT__ = true;

  const SETS = [
    {
      test: () => /yuketang\.cn$/.test(location.hostname) && /\/v2\/web\//.test(location.pathname),
      root: '#app',
      base: 'https://fe-static-yuketang.yuketang.cn/fe/static/web/1.2.380/js/',
      files: ['manifest.4e3408a0.js', 'vendors.1cfa54e5.js', 'pc.9656bb82.js']
    },
    {
      test: () => /yuketang\.cn$/.test(location.hostname) && /\/pro\//.test(location.pathname),
      root: '#app',
      base: 'https://fe-static-yuketang.yuketang.cn/fe/static/pro/1.3.347/fe-proxtassets/',
      files: ['manifest_9adca05e00a592a2.js', 'styles_d95ae01368ba429e.js', 'vendor_d518df9e3557e5d5.js', 'app_f46ab95189781383.js']
    },
    {
      test: () => /onlineweb\.zhihuishu\.com$/.test(location.hostname),
      root: '#main-app',
      base: 'https://onlineweb.zhihuishu.com/',
      files: ['vue-runtime.c5e24df1.js', 'chunk-vendors.c5e24df1.js', 'app.c5e24df1.js']
    }
  ];

  const load = (src) => new Promise((res) => {
    const s = document.createElement('script');
    s.src = src;
    s.referrerPolicy = 'unsafe-url';
    s.async = false;
    s.onload = () => res(true);
    s.onerror = () => res(false);
    document.head.appendChild(s);
    setTimeout(() => res('timeout'), 15000);
  });

  async function rescue() {
    const set = SETS.find(s => s.test());
    if (!set) return;
    const el = document.querySelector(set.root);
    if (!el) return;
    if (el.children.length > 0) return;          // 已经正常渲染
    console.warn('[study-helper] 前端未挂载，尝试注入官方 bundle 救活…');
    for (const f of set.files) await load(set.base + f);
    await new Promise(r => setTimeout(r, 2000));
    const after = document.querySelector(set.root);
    console.warn('[study-helper] 救活结果：', after && after.children.length ? '成功' : '仍为空');
  }

  setTimeout(rescue, 2500);
  window.addEventListener('load', () => setTimeout(rescue, 1200), { once: true });
})();
