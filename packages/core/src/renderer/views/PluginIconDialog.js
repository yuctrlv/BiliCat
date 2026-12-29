import { ContentDialog, Toast } from "../components/index.js";
import { pluginAvatar, pluginGlyphs } from "../assets/icons.js";
import { isIconURL, uploadIcon } from "../utils/iconImage.js";

export async function savePluginIcon(config, id, value) {
  const icons = { ...config.get("pluginCustomIcons") };
  if (value == null) delete icons[id];
  else if (isIconURL(value)) icons[id] = value;
  else if (typeof value.preset === "string" && typeof value.color === "string" &&
      Object.hasOwn(pluginGlyphs, value.preset) && /^#[0-9a-f]{6}$/i.test(value.color)) {
    icons[id] = { preset: value.preset, color: value.color };
  } else throw new Error("图标格式无效");
  await config.set("pluginCustomIcons", icons);
}

export function editPluginIcon(plugin, config, signal) {
  const { h, ref } = Vue;
  const draft = ref(config.get("pluginCustomIcons")?.[plugin.id]);
  const busy = ref(false);
  const report = content => Toast.show({ content });
  const save = async () => {
    if (busy.value || signal.aborted) return;
    busy.value = true;
    try {
      await savePluginIcon(config, plugin.id, draft.value);
      dialog.hide();
    } catch (error) {
      report(error.message);
    } finally {
      busy.value = false;
    }
  };
  const dialog = new ContentDialog({
    title: "自定义图标 · " + plugin.name, width: 460,
    content: () => {
      const color = draft.value?.color || "#f06491";
      const preset = draft.value?.preset;
      return h("div", { class: "bc-icon-editor" }, [
        h("div", { class: "bc-actions" }, [
          pluginAvatar(plugin, draft.value),
          h("button", { type: "button", class: "bc-btn", onClick: () => uploadIcon(url => { draft.value = url; }, report) }, "上传图片"),
          h("button", { type: "button", class: "bc-btn", onClick: () => { draft.value = null; } }, "恢复默认图标"),
        ]),
        h("p", { class: "bc-muted" }, "选择预设和主题色，或上传 PNG、SVG、WebP、JPG。"),
        h("div", { class: "bc-actions" }, Object.entries(pluginGlyphs).map(([key, [name]]) =>
          h("button", { type: "button", class: "bc-btn", title: name, "aria-label": name, "aria-pressed": preset === key,
            onClick: () => { draft.value = { preset: key, color }; },
          }, [pluginAvatar(plugin, { preset: key, color })]))),
        h("div", { class: "bc-actions" }, [
          h("label", null, ["主题色 ", h("input", { class: "bc-input", type: "color", value: color, disabled: !preset,
            onInput: e => { draft.value = { preset, color: e.target.value }; } })]),
          h("button", { type: "button", class: "bc-btn", style: { marginLeft: "auto" }, onClick: () => dialog.hide() }, "取消"),
          h("button", { type: "button", class: "bc-btn bc-save", disabled: busy.value, onClick: save }, "保存"),
        ]),
      ]);
    },
  });
  return dialog.show({ signal });
}
