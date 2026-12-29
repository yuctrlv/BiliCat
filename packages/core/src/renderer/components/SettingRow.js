import { renderSwitch } from "./Switch.js";
import { presentation } from "./presentation.js";

export function SettingRow(label, description, control) {
  const { h } = Vue;
  return h("div", { class: "bc-row" }, [
    h("div", { class: "bc-row-label" }, [
      label, description && h("p", { class: "bc-muted" }, description),
    ]),
    control,
  ]);
}

// 复用原控件的 ref 和保存序号，外部配置同步与失败回滚共用同一个实例。
export function renderSetting(control) {
  const meta = control[presentation];
  if (!meta) return control.renderVNode();
  if (meta.toggle && typeof control.value.value === "boolean") {
    return SettingRow(meta.label, meta.description,
      renderSwitch(meta.label, control.value.value, meta.disabled, meta.toggle));
  }
  if (meta.input) return SettingRow(meta.label, meta.description, meta.input());
  return control.renderVNode();
}
