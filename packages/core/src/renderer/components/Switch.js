import { describe } from "./presentation.js";
import { BaseComponent } from "./BaseComponent.js";

export function renderSwitch(label, checked, disabled, change) {
  return Vue.h("button", {
    type: "button", role: "switch", class: "bc-switch",
    "aria-label": label, "aria-checked": checked, disabled,
    onClick: () => { if (!disabled) return change(!checked); },
  });
}

export class Switch extends BaseComponent {
  constructor({ label = "", defaultValue = false, disabled = false, onChange = () => {}, margin } = {}) {
    super({ margin });
    this.value = Vue.ref(defaultValue);
    describe(this, {
      label, disabled, toggle: value => this._changeValue(value, onChange),
    });
    this._component = {
      setup: () => () => renderSwitch(label, this.value.value, disabled, value => this._changeValue(value, onChange)),
    };
  }
}
