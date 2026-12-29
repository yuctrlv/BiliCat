function mountShortcut(ctx, open) {
  const page = document.querySelector(".app_settings");
  if (!page) return;
  const link = document.createElement("button");
  link.type = "button";
  link.className = "bc-keys-link";
  link.style.cssText = "display:flex;align-items:center;gap:7px;margin-top:12px;padding:8px 13px;border:0;border-radius:12px;background:var(--bc-tint,var(--brand_pink_thin));font-weight:600;cursor:pointer";
  link.onmouseenter = () => { link.style.boxShadow = "inset 0 0 0 1px currentColor"; };
  link.onmouseleave = () => { link.style.boxShadow = ""; };
  link.innerHTML = `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 8V3l5 4h4l5-4v5"/><rect x="2" y="7" width="20" height="14" rx="4"/>
    <path d="M6 12h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M8 16h8"/></svg>管理播放 / 直播快捷键（BiliCat）→`;
  link.onclick = event => {
    event.stopPropagation();
    open();
  };
  let disposed = false;
  function attach() {
    if (disposed) return;
    const card = page.querySelector(".settings_content--item.hotkey-item");
    if (card && link.parentNode !== card) card.append(link);
  }
  const observer = new MutationObserver((records = []) => {
    if (!link.isConnected || !records.length || records.some(record => record.target === page)) attach();
  });
  observer.observe(page, { childList: true, subtree: true });
  attach();
  ctx.onDispose(() => {
    disposed = true;
    observer.disconnect();
    link.onclick = null;
    link.remove();
  });
}

export function onSettingsPageLoaded(view, ctx) {
  const { config } = ctx;
  const { h, ref } = Vue;
  const { Checkbox, ContentDialog } = window.BiliComponents;
  const { groups, items, binding, fromEvent, conflict, normalizeBlocked, isIME } = window.__bilicatShortcuts;
  const rules = ref(config.get("rules") || {});
  const blockedKeys = ref(normalizeBlocked(config.get("blockedKeys")));
  const recording = ref("");
  const notice = ref("");
  const busy = ref(false);
  ctx.onDispose(config.onChange((key, value) => {
    if (key === "blockedKeys") blockedKeys.value = normalizeBlocked(value);
    if (key === "enabled" && !value) cancel();
    if (key === "rules") rules.value = value || {};
  }));

  let pendingModifier, composing = false;
  function composition(event) {
    composing = event.type === "compositionstart";
    pendingModifier = null;
  }
  function cancel() {
    pendingModifier = null;
    composing = false;
    window.removeEventListener("compositionstart", composition, { capture: true });
    window.removeEventListener("compositionend", composition, { capture: true });
    window.removeEventListener("keyup", releaseModifier, { capture: true });
    recording.value = "";
    window.removeEventListener("keydown", record, { capture: true });
  }
  async function save(item, change) {
    cancel();
    if (busy.value) return;
    notice.value = "";
    const next = item ? { ...rules.value } : {};
    if (item) {
      const [id] = item;
      if (change) next[id] = { disabled: false, customKey: "", ...next[id], ...change };
      else delete next[id];
      if (next[id] && !next[id].disabled && !next[id].customKey) delete next[id];
      if (!next[id]?.disabled) {
        const key = binding(item, next);
        if (blockedKeys.value.includes(key)) {
          notice.value = key + " 已被屏蔽，请先解除屏蔽。";
          return;
        }
        const owner = conflict(id, key, next);
        if (owner) {
          notice.value = "按键已分配给「" + owner + "」，请先改键或禁用该项。";
          return;
        }
      }
    }
    return persist(() => item ? config.set("rules", next) : config.patch({ rules: {}, blockedKeys: [] }));
  }
  async function persist(write) {
    cancel();
    if (busy.value) return;
    notice.value = "";
    busy.value = true;
    try {
      await write();
    } catch (error) {
      notice.value = "保存失败，" + error.message;
    } finally {
      busy.value = false;
    }
  }
  function releaseModifier(event) {
    if (pendingModifier && event.code === pendingModifier.code && !composing && !isIME(event)) {
      accept(pendingModifier.key);
    }
  }
  function record(event) {
    if (composing || isIME(event)) {
      pendingModifier = null;
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === "Escape" || event.code === "Escape") return cancel();
    if (event.repeat) return;
    pendingModifier = null;
    const key = fromEvent(event);
    if (["Shift", "Control", "Alt", "Meta"].includes(event.key)) {
      if (recording.value === "block") pendingModifier = { code: event.code, key };
      return;
    }
    return accept(key);
  }
  function accept(key) {
    if (!key) {
      notice.value = "请换一个按键，按 Esc 可取消。";
      return;
    }
    if (recording.value === "block") {
      cancel();
      const owner = items.find(item => !rules.value[item[0]]?.disabled
        && binding(item, rules.value) !== item[2] && binding(item, rules.value) === key);
      if (owner) {
        notice.value = "按键已分配给「" + owner[1] + "」，请先改键或禁用该项。";
        return;
      }
      if (blockedKeys.value.includes(key)) {
        notice.value = key + " 已在屏蔽列表中。";
        return;
      }
      return persist(() => config.set("blockedKeys", [...blockedKeys.value, key]));
    }
    const item = items.find(([id]) => id === recording.value);
    return save(item, { customKey: key === item[2] ? "" : key, disabled: false });
  }
  const button = (text, onClick, props) => h("button", {
    type: "button", disabled: busy.value, onClick, ...props,
  }, text);
  function recorder(id, label) {
    const active = recording.value === id;
    return button(active ? "请按键…" : label, event => {
      cancel();
      notice.value = "";
      if (active) return;
      event.currentTarget.focus();
      recording.value = id;
      window.addEventListener("compositionstart", composition, { capture: true });
      window.addEventListener("compositionend", composition, { capture: true });
      if (id === "block") window.addEventListener("keyup", releaseModifier, { capture: true });
      window.addEventListener("keydown", record, { capture: true });
    }, { "data-bc-recording": active ? "" : undefined, onBlur: cancel });
  }
  function row(item) {
    const [id, label, original] = item;
    const disabled = !!rules.value[id]?.disabled;
    return h("div", { class: "bc-key-row", key: id }, [
      h("span", null, [label, disabled && h("small", { class: "bc-muted" }, " · 已禁用")]),
      h("kbd", { title: "默认 " + original, style: { opacity: disabled ? .5 : 1 } }, binding(item, rules.value)),
      recorder(id, "点击改键"),
      h("button", {
        type: "button", role: "switch", class: "bc-switch", disabled: busy.value,
        "aria-label": "启用" + label, "aria-checked": !disabled,
        title: disabled ? "已禁用，点击启用" : "已启用，点击禁用",
        onClick: () => save(item, { disabled: !disabled }),
      }),
      button("还原", () => save(item), { disabled: busy.value || !rules.value[id] }),
    ]);
  }
  const dialog = new ContentDialog({
    title: "管理快捷键", width: 640,
    content: () => h("div", { class: "bc-key-editor", onVnodeBeforeUnmount: cancel }, [
      h("p", { class: "bc-muted bc-key-status", role: "status" }, notice.value || "按 Esc 取消录制。改键后自动启用该项，输入文字时放行。投币预设 Shift+W，需客户端支持。"),
      h("div", { class: "scrollbar_sm", style: { maxHeight: "54vh", minHeight: 0, overflowY: "auto" } },
        [
          h("section", null, [
            h("h4", null, "自定义屏蔽按键"),
            h("div", { class: "bc-row", style: { flexWrap: "wrap" } }, [
              recorder("block", "＋ 录制屏蔽按键"),
              ...blockedKeys.value.map(key => h("span", { key, class: "bc-key-chip" }, [
                key, button("×", () => persist(() => config.set("blockedKeys", blockedKeys.value.filter(k => k !== key))),
                  { "aria-label": "解除屏蔽 " + key }),
              ])),
            ]),
          ]),
          ...Object.entries(groups).map(([title, entries]) => h("section", { key: title }, [
            h("h4", null, title), ...entries.map(row),
          ])),
        ]),
      h("div", { class: "bc-row" }, [
        button("全部恢复默认", () => save()),
        button("完成", () => dialog.hide()),
      ]),
    ]),
  });
  ctx.onDispose(() => { cancel(); dialog.hide(); });
  ctx.onActiveChange?.(active => { if (!active) { cancel(); dialog.hide(); } });
  function manage() {
    notice.value = "";
    return dialog.show();
  }
  const attach = active => mountShortcut(active, () => {
    view.openSection();
    manage();
  });
  if (ctx.whileActive) ctx.whileActive(attach);
  else attach(ctx);
  view.createSettingsItem({
    id: "bilicat-shortcuts", name: "快捷键",
    description: "自定义屏蔽按键 " + items.map(item => item[1]).join(" "),
    children: [
      view.bind(config, "enabled", Checkbox, { label: "启用快捷键自定义与屏蔽" }),
      h(() => h("div", { class: "bc-icon-editor" }, [
        h("div", { class: "bc-row" }, [
          button("管理快捷键（共 " + items.length + " 项）", manage, { class: "bc-save" }),
          h("span", { class: "bc-muted" }, "已改键 " + items.filter(item => binding(item, rules.value) !== item[2]).length
            + " · 已禁用 " + items.filter(([id]) => rules.value[id]?.disabled).length
            + " · 已屏蔽 " + blockedKeys.value.length),
        ]),
      ])),
    ],
  });
}
