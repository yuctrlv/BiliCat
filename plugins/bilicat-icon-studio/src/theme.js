import { wallpaperChoices, validChoice } from "./wallpaper.js";
import { searchStyles, homeLayouts } from "./layout.js";
import { labels, quickLinks } from "./sidebar.js";
import { radii, densities, accents, validColor } from "./appearance.js";

export const packs = { default: "官方原版", bilicat: "哔哩猫 · 萌耳圆线", duotone: "霜糖双色 · Duotone", minimal: "极简几何 · Fluent" };
export const brands = { default: "猫耳小电视", ragdoll: "软萌猫", blackcat: "酷黑猫", duotone: "霜糖双色猫", fluent: "极简几何猫", custom: "自定义上传" };
const fields = ["sidebar-shortcut", "sidebar-icon-pack", "custom-sidebar-icons", "brand-logo-preset", "brand-logo-custom"];

const choices = { "ui-radius": radii, "ui-density": densities, "ui-accent": accents };
const v2Fields = [...fields, "beautify-native-settings", ...Object.keys(choices), "ui-accent-custom"];

const v3Fields = [...v2Fields, "ui-accent-global", "replace-header-logo", "header-search-style", "home-layout", "sidebar-quick-links"];

// 自定义图片仅保存在本机，导入主题不能指定本地文件名。
const v4Fields = [...v3Fields, "cat-decorations", ...Object.keys(wallpaperChoices)];

export function exportTheme(config) {
  return JSON.stringify({ version: 4, ...Object.fromEntries(v4Fields.map(key => [key, config.get(key)])) }, null, 2);
}

export async function importTheme(text) {
  const data = JSON.parse(text);
  const icons = data?.["custom-sidebar-icons"];
  const logo = data?.["brand-logo-custom"];
  const { normalizeIcon } = window.BiliComponents.IconTools;
  const expected = data?.version === 1 ? fields : data?.version === 2 ? v2Fields : data?.version === 3 ? v3Fields : v4Fields;
  if (![1, 2, 3, 4].includes(data?.version) || Object.keys(data).length !== expected.length + 1
    || !expected.every(key => Object.hasOwn(data, key))
    || typeof data["sidebar-shortcut"] !== "boolean"
    || typeof data["sidebar-icon-pack"] !== "string" || !Object.hasOwn(packs, data["sidebar-icon-pack"])
    || typeof data["brand-logo-preset"] !== "string" || !Object.hasOwn(brands, data["brand-logo-preset"])
    || !icons || typeof icons !== "object" || Array.isArray(icons) || typeof logo !== "string") {
    throw new Error("图标主题包格式或版本不正确");
  }
  if (data.version >= 2 && (typeof data["beautify-native-settings"] !== "boolean"
    || !validColor(data["ui-accent-custom"])
    || Object.entries(choices).some(([key, map]) => typeof data[key] !== "string" || !Object.hasOwn(map, data[key])))) {
    throw new Error("主题包的界面选项或颜色无效");
  }
  if (data.version === 4 && (typeof data["cat-decorations"] !== "boolean"
    || Object.keys(wallpaperChoices).some(key => !validChoice(key, data[key])))) {
    throw new Error("主题包的猫猫装饰或背景壁纸选项无效");
  }
  if (data.version >= 3) {
    const links = data["sidebar-quick-links"];
    if (typeof data["ui-accent-global"] !== "boolean" || typeof data["replace-header-logo"] !== "boolean"
      || typeof data["header-search-style"] !== "string" || !Object.hasOwn(searchStyles, data["header-search-style"])
      || typeof data["home-layout"] !== "string" || !Object.hasOwn(homeLayouts, data["home-layout"])
      || !Array.isArray(links) || new Set(links).size !== links.length
      || links.some(key => typeof key !== "string" || !Object.hasOwn(quickLinks, key))) {
      throw new Error("主题包的布局或快捷入口无效");
    }
  }
  for (const [key, url] of Object.entries(icons)) {
    if (!Object.hasOwn(labels, key)) throw new Error("未知侧边栏入口");
    icons[key] = await normalizeIcon(url);
  }
  if (logo) data["brand-logo-custom"] = await normalizeIcon(logo);
  delete data.version;
  return data;
}
