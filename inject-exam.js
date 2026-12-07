/* MAIN world · document_start — 智慧树考试系统页面请求捕获
 *
 * 为什么必须放在 MAIN world + document_start：
 *   题干由 dynamic-fonts 组件用 canvas 渲染，DOM 里是空节点，读不到文字。
 *   唯一可靠的来源是 doHomework 接口的响应体，所以必须在页面自己的
 *   XHR / fetch 发出之前就把原型方法包好。
 *
 * 抓到后通过 postMessage 交给隔离世界的适配器（跨 world 不能直接共享变量）。
 */
(function () {
  'use strict';
  if (window.__SH_EXAM_HOOKED__) return;
  window.__SH_EXAM_HOOKED__ = true;

  const KEY = '__SH_EXAM_PAPER__';
  const DOM_ID = 'sh-exam-paper';
  let last = null;

  /* 跨 world 传数据有两条路：
   *   1) postMessage —— 快，但有竞态：本脚本在 document_start 就可能抓到包，
   *      而隔离世界的监听器要等 document_idle 才挂上，消息会丢。
   *   2) DOM 节点 —— 隔离世界能读 DOM，写进去的内容不会丢，作为可靠兜底。
   * 两条都走，适配器优先读 DOM。
   */
  function emit(url, text) {
    if (!text || text === last) return;
    last = text;

    try { window[KEY] = text; } catch (e) { /* ignore */ }

    try {
      let node = document.getElementById(DOM_ID);
      if (!node) {
        node = document.createElement('script');
        node.type = 'application/json';
        node.id = DOM_ID;
        node.style.display = 'none';
        (document.head || document.documentElement).appendChild(node);
      }
      node.textContent = text;
    } catch (e) { /* ignore */ }

    try {
      window.postMessage({ __sh_exam__: true, url: String(url || ''), body: text }, '*');
    } catch (e) { /* ignore */ }
  }

  // ---- XHR ----
  const OX = XMLHttpRequest.prototype.open;
  const OS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) {
    try { this.__sh_url = u; } catch (e) { /* ignore */ }
    return OX.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    const self = this;
    const u = self.__sh_url || '';
    if (/doHomework/i.test(u)) {
      self.addEventListener('load', function () {
        try { emit(u, self.responseText); } catch (e) { /* ignore */ }
      });
    }
    return OS.apply(this, arguments);
  };

  // ---- fetch ----
  const OF = window.fetch;
  if (typeof OF === 'function') {
    window.fetch = function (input, init) {
      const u = typeof input === 'string' ? input : (input && input.url) || '';
      const p = OF.apply(this, arguments);
      if (/doHomework/i.test(u)) {
        p.then(function (r) {
          try {
            r.clone().text().then(function (t) { emit(u, t); }).catch(function () {});
          } catch (e) { /* ignore */ }
        }).catch(function () {});
      }
      return p;
    };
  }
})();
