// 评论组件各自使用开放的 ShadowRoot。只检查新增子树，离开页面后释放对应观察器。
export function watchCommentRoots(visit) {
  const roots = new Map();
  function scan(node) {
    if (node.shadowRoot && node.localName.startsWith("bili-comment")) attach(node.shadowRoot);
    for (const child of node.querySelectorAll?.("*") || []) {
      if (child.shadowRoot && child.localName.startsWith("bili-comment")) attach(child.shadowRoot);
    }
  }
  function attach(root) {
    if (roots.has(root)) return;
    const observer = new MutationObserver(records => {
      let removed = false;
      for (const record of records) {
        for (const node of record.addedNodes) if (node.nodeType === 1) scan(node);
        if ([...record.removedNodes].some(node => node.nodeType === 1)) removed = true;
      }
      if (removed) {
        for (const [target, stop] of roots) if (target.host && !target.host.isConnected) stop();
      }
    });
    observer.observe(root, { childList: true, subtree: true });
    const cleanup = visit(root);
    roots.set(root, () => {
      observer.disconnect();
      cleanup?.();
      roots.delete(root);
    });
    scan(root);
  }
  attach(document);
  // 自定义元素可能在首屏节点插入后才注册。
  const registry = window.customElements;
  for (const tag of ["bili-comments", "bili-comment-renderer", "bili-comment-user-info"]) {
    if (registry && !registry.get(tag)) registry.whenDefined(tag).then(() => {
      for (const root of roots.keys()) for (const node of root.querySelectorAll(tag)) scan(node);
    });
  }
  return () => { for (const stop of roots.values()) stop(); };
}

export function applyClientStyles(css) {
  // 同一份样式表可供所有评论共享，避免给每条回复复制字体或调色板。
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return watchCommentRoots(root => {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    return () => { root.adoptedStyleSheets = root.adoptedStyleSheets.filter(s => s !== sheet); };
  });
}
