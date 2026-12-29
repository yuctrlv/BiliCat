export function Badge(text, tone = "") {
  return Vue.h("span", { class: ["bl-plugin-tag", tone && "is-" + tone] }, text);
}
