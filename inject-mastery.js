/* MAIN world · document_start — 智慧树知识点树页面请求捕获
 *
 * queryMasteryNodeInfo 返回完整知识点树（含 idHash / idStr），
 * 是拼出测验页 URL 的唯一来源。参数 secretStr 是 AES 加密的，自己构造不了，
 * 只能等页面发请求时抓响应。
 *
 * 跨 world 用 DOM 节点传递（postMessage 有竞态会丢消息）。
 */
(function () {
  'use strict';
  if (window.__SH_MASTERY_HOOKED__) return;
  window.__SH_MASTERY_HOOKED__ = true;

  const DOM_ID = 'sh-mastery-tree';
  let last = null;

  function emit(text) {
    if (!text || text === last) return;
    last = text;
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
  }

  const OX = XMLHttpRequest.prototype.open;
  const OS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) {
    try { this.__sh_url = u; } catch (e) {}
    return OX.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    const self = this;
    const u = self.__sh_url || '';
    if (/queryMasteryNodeInfo|getAllMasteryInfos|getKgMasteryStatisticsInfo/i.test(u)) {
      self.addEventListener('load', function () {
        try { emit(self.responseText); } catch (e) {}
      });
    }
    return OS.apply(this, arguments);
  };

  const OF = window.fetch;
  if (typeof OF === 'function') {
    window.fetch = function (input, init) {
      const u = typeof input === 'string' ? input : (input && input.url) || '';
      const p = OF.apply(this, arguments);
      if (/queryMasteryNodeInfo|getAllMasteryInfos|getKgMasteryStatisticsInfo/i.test(u)) {
        p.then(function (r) {
          try { r.clone().text().then(emit).catch(function () {}); } catch (e) {}
        }).catch(function () {});
      }
      return p;
    };
  }
})();
