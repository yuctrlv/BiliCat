export const radii = { compact: "紧凑 · 8px", medium: "标准 · 12px", rounded: "圆润 · 16px" };
export const densities = { compact: "紧凑", comfortable: "标准", spacious: "宽松" };
export const accents = { pink: "B站樱花粉", blue: "晴空蓝", purple: "芋泥紫", mint: "薄荷绿", amber: "琥珀金", custom: "自定义" };
const colors = { pink: "#FF6699", blue: "#2799E6", purple: "#9568E8", mint: "#17AF90", amber: "#DA941D" };
export const validColor = value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const choice = (map, value, fallback) => typeof value === "string" && Object.hasOwn(map, value) ? map[value] : fallback;

export function accentColor(config) {
  const custom = config.get("ui-accent-custom");
  return choice({ ...colors, custom: validColor(custom) ? custom : colors.pink }, config.get("ui-accent"), colors.pink);
}

// 即使自定义色接近白色，也为浅色卡片提供可读的同色系文字。
export function accentInk(hex) {
  const channels = hex.slice(1).match(/../g).map(value => parseInt(value, 16));
  const scale = Math.min(1, 92 / Math.max(...channels));
  return "rgb(" + channels.map(value => Math.round(value * scale)).join(", ") + ")";
}

export function mountAppearance(ctx) {
  // 设置视图就绪后才会调用此入口，切页时由页面作用域回收。
  const root = document.querySelector(".app_settings");
  if (!root) return;
  const { config } = ctx;
  const style = document.createElement("style");
  style.textContent = `
    .app_settings.bc-native-beautified,
    .app_settings.bc-native-beautified .settings_content { background: var(--bg2); }
    .app_settings.bc-native-beautified .settings_content--item {
      box-sizing: border-box;
      background: var(--bg1);
      border: 1px solid var(--line_regular);
      border-radius: var(--bc-card-radius);
      padding: calc(var(--bc-row-pad) + 6px) 20px;
      margin-block: 0 calc(var(--bc-row-pad) + 4px);
    }
    .app_settings.bc-native-beautified .settings_content--item > :is(h2,h3,.title,.item-title,.settings_content--title,.settings_content--item-title) {
      color: var(--text1);
      font-size: 16px;
      font-weight: 600;
      margin-bottom: var(--bc-row-pad);
    }
    .app_settings.bc-native-beautified .settings_catalog:not(.bl-settings-catalog) {
      position: absolute; left: 24px !important; right: auto !important; top: 24px !important;
      width: 176px !important; max-height: calc(100% - 48px); overflow-y: auto;
    }
    .app_settings.bc-native-beautified:not(:has(.bl-settings-active)) .settings_content--padding {
      padding-left: 224px !important; padding-right: 24px !important;
    }
    .app_settings.bc-native-beautified .settings_catalog .settings_catalog--item {
      display: flex !important; align-items: center; box-sizing: border-box;
      height: 36px !important; line-height: 1.3 !important; padding: 0 12px 0 16px !important;
      border-left: none !important; border-radius: calc(var(--bc-card-radius) * .7);
      box-shadow: none !important;
    }
    .app_settings.bc-native-beautified .settings_catalog .settings_catalog--item::before {
      content: none !important; display: none !important;
    }
    .app_settings.bc-native-beautified .settings_catalog .settings_catalog--item:hover {
      background: var(--bc-tint);
    }
    .app_settings.bc-native-beautified .settings_catalog .settings_catalog--item:is(.active,.is-active,[aria-current="true"],[class*="--active"],[class*="item-active"]) {
      color: var(--bc-accent) !important; background: var(--bc-tint);
      box-shadow: inset 3px 0 var(--bc-accent) !important;
    }
    @media (width < 860px) {
      .app_settings.bc-native-beautified .settings_catalog:not(.bl-settings-catalog) { display: none !important; }
      .app_settings.bc-native-beautified:not(:has(.bl-settings-active)) .settings_content--padding { padding-inline: 16px !important; }
    }
    .app_settings.bc-native-beautified .header_tab .vui_tabs--nav-slider { background: var(--bc-accent) !important; }
  `;
  function update() {
    const accent = accentColor(config);
    root.style.setProperty("--bc-accent", accent);
    root.style.setProperty("--bc-ink", accentInk(accent));
    root.style.setProperty("--bc-tint", accent + "1A");
    root.style.setProperty("--bc-card-radius", choice({ compact: "8px", medium: "12px", rounded: "16px" }, config.get("ui-radius"), "12px"));
    root.style.setProperty("--bc-row-pad", choice({ compact: "8px", comfortable: "12px", spacious: "16px" }, config.get("ui-density"), "12px"));
    root.classList.toggle("bc-native-beautified", config.get("beautify-native-settings") === true);
  }
  document.head.append(style);
  update();
  ctx.onDispose(config.onChange(key => {
    if (key.startsWith("ui-") || key === "beautify-native-settings") update();
  }));
  ctx.onDispose(() => {
    root.classList.remove("bc-native-beautified");
    style.remove();
    for (const key of ["--bc-accent", "--bc-ink", "--bc-tint", "--bc-card-radius", "--bc-row-pad"]) root.style.removeProperty(key);
  });
}

export function mountGlobalAccent(ctx) {
  const previous = new Map();
  let clearStyles;
  function reset() {
    for (const [key, { value, priority, style }] of previous) {
      style.removeProperty(key);
      if (value) style.setProperty(key, value, priority);
    }
    previous.clear();
    clearStyles?.();
    clearStyles = null;
  }
  function update() {
    const color = accentColor(ctx.config);
    if (!ctx.config.get("ui-accent-global") || color.toUpperCase() === colors.pink) return reset();
    const style = document.documentElement.style;
    const rgb = color.slice(1).match(/../g).map(part => parseInt(part, 16));
    const hover = rgb.map(n => Math.round(n + (255 - n) * .18));
    const variables = {
      "--brand_pink": color, "--brand_pink_rgb": rgb.join(", "),
      "--brand_pink_hover": `rgb(${hover.join(", ")})`,
      "--brand_pink_thin": `rgba(${rgb.join(", ")}, 0.12)`,
      "--bpx-primary-color": color,
    };
    const palette = {
      "--brand_pink_active": "var(--Pi6)", "--brand_pink_disabled": "var(--Pi3)",
      "--brand_pink_thin_rgb": rgb.join(", "), "--bpx-fn-color": color,
      "--bpx-fn-hover-color": variables["--brand_pink_hover"],
    };
    const dark = {};
    for (let n = 0; n <= 10; n++) {
      const mix = base => rgb.map(v => Math.round(v + (base - v) * Math.abs(5 - n) * .18));
      const tint = mix(n < 5 ? 255 : 0);
      const night = mix(n < 5 ? 0 : 255);
      for (const suffix of ["", "_u", "_t"]) {
        palette["--Pi" + n + suffix] = n === 5 ? color : `rgb(${tint.join(", ")})`;
        palette["--Pi" + n + suffix + "_rgb"] = tint.join(", ");
        if (suffix !== "_u" && n !== 5) {
          dark["--Pi" + n + suffix] = `rgb(${night.join(", ")})`;
          dark["--Pi" + n + suffix + "_rgb"] = night.join(", ");
        }
      }
    }
    const declarations = values => Object.entries(values)
      .map(([key, value]) => `${key}: ${value} !important;`).join("\n");
    clearStyles?.();
    clearStyles = window.BiliComponents.applyClientStyles(`
      :root, :host, .bili_dark, .bili_light, .bpx-player-container, [style*="--bpx-primary-color"] {
        ${declarations({ ...variables, ...palette })}
      }
      .bpx-player-dm-setting .bui-slider .bui-track .bui-bar-wrap .bui-bar,
      .bpx-player-dm-setting-wrap .bui-slider .bui-bar { background: ${color} !important; }
      :root.bili_dark, .bili_dark, :host-context(.bili_dark) { ${declarations(dark)} }
      .app_sections--area :is(.video-episode-card__info-playing,.video-pages-card__info:hover),
      .app_sections--area .video-episode-card:hover .video-episode-card__info,
      :is(.app_ugc--page,.app_ogv--area) .cur-list .list-box li:is(.on,:hover),
      .local_list--list-item:is(:hover,.active) { background: rgba(${rgb},.1) !important; }
      :is(.app_sections--area,.app_ugc--page,.app_ogv--area) img.cur-play-icon {
        content: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 12'%3E%3Cpath stroke='%23${color.slice(1)}' stroke-width='2' stroke-linecap='round' d='M2 3v6M7 1v10M12 4v4'/%3E%3C/svg%3E") !important;
      }
      .control-area .tabs .active { color: ${color} !important; }
      ${["#fb7299","#ff6699","#f69","#d44e7d","251, 114, 153","255, 102, 153","212, 78, 125"]
        .map(pink => `:is(#user-name > a,.user-name,.sub-user-name,.username,.vip-name,[data-user-profile-id] a)[style*="${pink}" i]`).join(",")}
      { color: ${color} !important; }
      :is([fill="#fb7299" i],[fill="#ff6699" i],[fill="#f69" i]) { fill: ${color} !important; }
      :is([stroke="#fb7299" i],[stroke="#ff6699" i],[stroke="#f69" i]) { stroke: ${color} !important; }
    `);
    for (const [key, value] of Object.entries(variables)) {
      if (!previous.has(key)) previous.set(key, {
        style, value: style.getPropertyValue(key), priority: style.getPropertyPriority(key),
      });
      style.setProperty(key, value, "important");
    }
  }
  ctx.onDispose(reset);
  ctx.onDispose(ctx.config.onChange(key => { if (key.startsWith("ui-accent")) update(); }));
  update();
}
