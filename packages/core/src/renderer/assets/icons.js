import { isIconURL } from "../utils/iconImage.js";

let brand;
export function setBrand(preset = "default", custom = "") {
  brand ??= Vue.ref({});
  brand.value = { preset, custom: isIconURL(custom) ? custom : "" };
}

export function catTV(size = 36, watermark = false) {
  const { h } = Vue;
  brand ??= Vue.ref({});
  const { preset, custom } = brand.value;
  const props = { width: size, height: size, class: watermark ? "bc-watermark" : "bc-logo" };
  if (preset === "custom" && custom) {
    return h("img", { ...props, src: custom, alt: "", style: { objectFit: "contain" } });
  }
  if (preset === "duotone" || preset === "fluent") {
    const duo = preset === "duotone";
    return h("svg", { ...props, viewBox: "0 0 28 28", "aria-hidden": "true", fill: "none",
      stroke: "currentColor", "stroke-width": duo ? 1.85 : 1.7, "stroke-linejoin": "round", "stroke-linecap": "round" },
    duo ? [
      h("path", { d: "M6.8 10.5 5.6 5.5l5.1 3h6.6l5.1-3-1.2 5", fill: "currentColor", "fill-opacity": .22 }),
      h("rect", { x: 4.5, y: 9.2, width: 19, height: 14, rx: 5, fill: "currentColor", "fill-opacity": .18 }),
      ...[10.8, 17.2].map(cx => h("circle", { cx, cy: 15.8, r: 1.3, fill: "currentColor", stroke: "none" })),
      h("path", { d: "M12 18.8c.6.8 1.4.8 2 0 .6.8 1.4.8 2 0", "stroke-width": 1.8 }),
    ] : [
      h("path", { d: "M7.2 10.5 6 6l4.8 2.8h6.4L22 6l-1.2 4.5" }),
      h("rect", { x: 5, y: 9.8, width: 18, height: 13, rx: 4 }),
      h("path", { d: "M10.5 15.8h1.8M15.7 15.8h1.8" }),
    ]);
  }
  if (preset === "ragdoll" || preset === "blackcat") {
    const dark = preset === "blackcat";
    return h("svg", { ...props, viewBox: "0 0 48 48", "aria-hidden": "true" }, [
      h("path", { d: "M6 21Q4 9 7 4L18 12Q24 10 30 12L41 4Q44 9 42 21C53 52 -5 52 6 21",
        fill: dark ? "#282639" : "#fff2de", stroke: dark ? "#9891bd" : "#bc886c", "stroke-width": 2 }),
      h("path", { d: "M9 10L15 15L9 18M39 10L33 15L39 18", fill: "#fc93ac" }),
      ...[15, 33].map(cx => h("ellipse", { cx, cy: 26, rx: 3, ry: 4, fill: dark ? "#ffe98c" : "#5894ce" })),
      h("path", { d: "M19 32Q21 35 24 31Q27 35 29 32", stroke: dark ? "#fff" : "#855648", fill: "none", "stroke-width": 2 }),
    ]);
  }
  return h("svg", {
    width: size, height: size, viewBox: "0 0 48 48", "aria-hidden": "true",
    class: watermark ? "bc-watermark" : "bc-logo",
    fill: "none", stroke: "currentColor", "stroke-width": 3,
    "stroke-linecap": "round", "stroke-linejoin": "round",
  }, [
    h("path", { d: "M7 16 8 5Q9 3 11 5L19 11H29L37 5Q39 3 40 5L41 16M14 40V43M34 40V43" }),
    h("rect", { x: 4, y: 12, width: 40, height: 28, rx: 9 }),
    h("path", { d: "M14 23V27M34 23V27M19 29Q21 32 24 28Q27 32 29 29" }),
  ]);
}

export const pluginGlyphs = {
  "bililoader-extension": ["扩展", "M4 8H9V6a3 3 0 1 1 6 0v2h5v5h-2a3 3 0 1 0 0 6h2v2H4Z"],
  "download-enhance": ["下载", "M12 3v12m-5-5 5 5 5-5M4 15v3q0 3 3 3h10q3 0 3-3v-3"],
  "image-viewer-enhance": ["相册", "M6 4h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V7q0-3 3-3M3 16l5-5 4 4 3-3 6 6M15 8h.2"],
  "account-switcher": ["账号", "M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20q0-6 7-6 3 0 4 1M16 9h6l-3-3m3 10h-6l3 3"],
  "theme-fix": ["月亮", "M19 15A9 9 0 0 1 9 4a9 9 0 1 0 10 11ZM17 3v6m-3-3h6"],
  "bilicat-clean-feed": ["清爽内容净化", "M3 4h18l-7 8v6l-4 2v-8ZM19 13v6m-3-3h6"],
  "bilicat-danmaku-filter": ["弹幕盾牌", "M12 2 3 5v6q0 7 9 11 9-4 9-11V5ZM7 8h10v6h-4l-3 2v-2H7ZM10 11h.1m3.8 0h.1"],
  "bilicat-icon-studio": ["画笔", "M8 13 18 3q3-2 3 2L11 16M8 13q-5-1-5 8 9 0 8-5ZM6 3v6M3 6h6"],
  shortcuts: ["键盘", "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.2M10 9h.2M14 9h.2M18 9h.2M6 12h.2M10 12h.2M14 12h.2M18 12h.2M8 15.5h8"],
};

export function pluginAvatar(plugin, custom) {
  const { h } = Vue;
  const selected = Object.hasOwn(pluginGlyphs, custom?.preset);
  const preset = selected ? custom.preset : Object.hasOwn(pluginGlyphs, plugin.icon) ? plugin.icon : plugin.id;
  const src = isIconURL(custom) ? custom : !selected && isIconURL(plugin.icon) ? plugin.icon : null;
  const color = selected && /^#[0-9a-f]{6}$/i.test(custom.color) ? custom.color : undefined;
  const style = color && { color, background: color + "1a" };
  const glyph = Object.hasOwn(pluginGlyphs, preset) && pluginGlyphs[preset][1];
  return h("span", { class: "bc-avatar", style, "aria-hidden": "true" }, [
    src ? h("img", { src, alt: "", width: 36, height: 36, style: { objectFit: "contain", borderRadius: "10px" } })
      : glyph ? h("svg", { width: 26, height: 26, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
        "stroke-width": 1.9, "stroke-linecap": "round", "stroke-linejoin": "round" }, [h("path", { d: glyph })])
        : Array.from(plugin.name || plugin.id)[0],
  ]);
}

export function emptyCat() {
  const { h } = Vue;
  return h("svg", {
    width: 100, height: 70, viewBox: "0 0 100 70", class: "bc-logo",
    fill: "none", stroke: "currentColor", "stroke-width": 2.5,
    "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
  }, [
    h("path", { d: "M14 57H86M24 56Q13 47 21 31L22 12L38 22Q48 19 57 22L73 12L74 31Q82 47 70 56M31 38L39 41L31 43M60 41H66M44 46Q48 51 52 46" }),
    h("circle", { cx: 79, cy: 42, r: 10, fill: "var(--bc-surface)" }),
    h("path", { d: "M86 50L95 59" }),
  ]);
}
