// 仅在展开时监听文档，卸载或切换页面时同步释放。
export const Menu = {
  props: { label: String, items: Array, title: String },
  setup(props) {
    const { h, ref } = Vue;
    const open = ref(false);
    let trigger;
    function close() {
      open.value = false;
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape, true);
    }
    function outside(event) {
      if (!trigger.parentElement.contains(event.target)) close();
    }
    function escape(event) {
      if (event.key === "Escape") {
        close();
        trigger.focus();
      }
    }
    function toggle(event) {
      if (open.value) return close();
      trigger = event.currentTarget;
      open.value = true;
      document.addEventListener("pointerdown", outside, true);
      document.addEventListener("keydown", escape, true);
    }
    return () => h("div", { class: "bc-menu bc-scope", onVnodeBeforeUnmount: close }, [
      h("button", {
        type: "button", class: "bc-trigger", "aria-label": props.title || props.label,
        "aria-expanded": open.value, onClick: toggle,
      }, props.label),
      open.value && h("div", {
        class: "bc-options",
        onVnodeMounted: ({ el }) => {
          const rect = trigger.getBoundingClientRect();
          const below = window.innerHeight - rect.bottom - 12;
          if (el.offsetHeight > below && rect.top > below) {
            el.style.bottom = "calc(100% + 4px)";
            el.style.maxHeight = Math.max(60, rect.top - 12) + "px";
          } else el.style.maxHeight = Math.max(60, below) + "px";
        },
      }, props.items.filter(Boolean).map(item => h("button", {
        type: "button", disabled: item.disabled,
        class: [item.danger && "is-error", item.active && "active"],
        onClick: () => { close(); item.action(); },
      }, item.label))),
    ]);
  },
};
