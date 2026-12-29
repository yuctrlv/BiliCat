export function SettingCard(title, children, props = {}) {
  return Vue.h("section", { class: "bc-card", ...props }, [
    Vue.h("h3", { class: "bc-heading" }, title),
    ...children.map(child => Vue.h("div", { class: "bc-entry" }, [child])),
  ]);
}
