import {
  BaseComponent, Button, Checkbox, ConfirmDialog, Menu, SettingCard, SettingRow, Tabs, Toast
} from "../components/index.js";
import { presentation } from "../components/presentation.js";
import { renderSetting } from "../components/SettingRow.js";
import { catTV, emptyCat } from "../assets/icons.js";
import { ConfigManager } from "../utils/config.js";
import { createAboutSection } from "./AboutSection.js";
import { mountPluginsView } from "./PluginsView.js";

const CATALOG_MIN_WIDTH = 860;

// 同一优先级保留插件声明的 order 和注册顺序。
const groups = [
  "bl-home-item", "bl-live-item", "bilicat-danmaku-filter", "bl-video-item", "bilicat-series-progress", "bilicat-shortcuts",
  "bilicat-icon-studio", "bc-wallpaper", "bc-home-header", "bc-branding", "bl-sidebar-item",
  "bilicat-fun", "bl-general-item",
];
const utilities = ["account-switcher", "download-enhance", "image-viewer-enhance"];
function priority({ id, owner }) {
  if (typeof id !== "string") return groups.length + 1;
  if (!owner && id === "bililoader") return groups.length + 2;
  if (!owner && id === "bililoader-about") return groups.length + 3;
  if (utilities.includes(owner)) return groups.length;
  const index = groups.indexOf(id === "bc-sidebar-links" ? "bl-sidebar-item" : id);
  const expected = id.startsWith("bl-") ? "bililoader-extension" : id.startsWith("bc-") ? "bilicat-icon-studio" : id;
  return index >= 0 && owner === expected ? index : groups.length + 1;
}

function renderChild(child, query) {
  if (child instanceof BaseComponent) return renderSetting(child);
  if (!child?.disclosure) return child;
  const match = query && searchable(child).toLowerCase().includes(query);
  return Vue.h("details", { class: "bc-disclosure", key: child.disclosure, open: Boolean(match) }, [
    Vue.h("summary", null, child.disclosure),
    Vue.h("div", null, child.children.map(item => Vue.h("div", { class: "bc-entry" }, [renderChild(item, query)]))),
  ]);
}

const keys = new WeakMap();

function searchable(child) {
  if (Array.isArray(child)) return child.map(searchable).join(" ");
  if (!child || typeof child !== "object") return String(child ?? "");
  const meta = child[presentation];
  const nested = meta?.children || child.children;
  return [child.disclosure, keys.get(child), meta?.label, meta?.description, meta?.placeholder, child._label,
    child._props?.text, child.props?.title, child.props?.description,
    Array.isArray(child._options) ? child._options.map(option => option.label).join(" ") : "",
    Array.isArray(nested) || typeof nested === "string" ? searchable(nested) : "",
  ].join(" ");
}

export class PluginConfigView {
  constructor(config, signal, relaunch) {
    this.relaunch = relaunch;
    this.signal = signal;
    this.config = config;
    this.settings_wrapper = null;
    this.plugins_wrapper = null;
    this.settings_items = Vue.reactive([]);
    this._catalogState = Vue.reactive({
      query: "",
      activeIndex: 0,
      visible: false,
      narrow: false,
    });
    this._syncCatalogActive = () => {};
    this._pluginsView = null;
    this._aboutSection = null;
  }

  static async createInstance(signal, management, onPluginsStopped) {
    const config = new ConfigManager(management.config);
    let configError;
    try {
      await config.load();
    } catch (error) {
      configError = error;
    }
    if (signal.aborted) {
      config.dispose();
      return null;
    }
    signal.addEventListener("abort", () => config.dispose(), { once: true });

    // 路由先完成，首次打开设置页时客户端可能还在加载组件。
    const page = await new Promise(resolve => {
      const observer = new MutationObserver(check);
      function check() {
        const settings = document.querySelector(".app_settings");
        const active = !signal.aborted && location.hash.startsWith("#/page/settings");
        if (active && (!settings?.querySelector(".header_slot .vui_tabs--nav-item")
          || !settings.querySelector(".settings_content--wrapper"))) return;
        observer.disconnect();
        signal.removeEventListener("abort", check);
        resolve(active ? settings : null);
      }
      observer.observe(document.body, { childList: true, subtree: true });
      signal.addEventListener("abort", check);
      check();
    });
    if (signal.aborted || !page || page.querySelector('[data-bl-tab="BiliLoader"]')) {
      config.dispose();
      return null;
    }

    const header = page.querySelector(".header_slot > div");
    const original = page.querySelector(".settings_content--wrapper");
    const view = new PluginConfigView(config, signal, management.relaunch);
    config.onChange(key => {
      view._pluginsView?.syncConfig();
      if (key === "pluginCustomIcons") return;
      view._pluginsView?.refreshPlugins();
      view._aboutSection?.syncConfig();
    });
    view.injectStyle();
    view.initializeSettingsWrapper(original);
    view.initializeCatalog(original);
    view.renderTabs(header, original, !configError);
    view.renderSettingsWrapper();
    if (configError) {
      view.createSettingsItem({
        name: "BiliCat 配置读取失败",
        children: [
          Vue.h("p", { class: "b_text text2 mt_md" }, configError.message),
          Vue.h("p", { class: "b_text text2 mt_md" }, "请检查配置目录中的 config.json，修复后重启客户端。"),
          new Button({
            text: "打开配置目录",
            onClick: () => management.openProfileFolder().catch(error => Toast.show({ content: error.message })),
          }),
          new Button({
            text: "导出脱敏诊断日志",
            onClick: () => management.exportDiagnostics(true).catch(error => Toast.show({ content: error.message })),
          }),
        ],
      });
      return null;
    }
    view._renderPluginSettings();
    view._pluginsView = mountPluginsView(view.plugins_wrapper, {
      config, management, signal,
      settingsFor: id => {
        if (!view.sections().some(group => group.owner === id)) return null;
        return () => view.openSection(id, signal);
      },
    });
    const unsubscribe = onPluginsStopped(() => view._pluginsView.refreshPlugins());
    signal.addEventListener("abort", unsubscribe, { once: true });
    view._aboutSection = createAboutSection(view, management);
    return view;
  }

  injectStyle() {
    const href = "bililoader://root/src/renderer/assets/styles.css";
    if (document.head.querySelector(`link[href="${href}"]`)) return;
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = href;
    document.head.appendChild(style);
  }

  renderTabs(header, original, showPlugins) {
    const scroller = original.parentElement;
    const scrollPositions = { Settings: 0, BiliLoader: 0, Plugins: 0 };
    let active = "Settings";
    const vnode = new Tabs({
      defaultValue: active,
      tabs: [
        { label: "设置", value: "Settings" },
        { label: "BiliCat", value: "BiliLoader" },
        ...(showPlugins ? [{ label: "插件中心", value: "Plugins" }] : []),
      ],
      onTabChange: (tab) => {
        scrollPositions[active] = scroller.scrollTop;
        active = tab;
        original.style.display = tab === "Settings" ? "" : "none";
        this.settings_wrapper.style.display = tab === "BiliLoader" ? "" : "none";
        this.plugins_wrapper.style.display = tab === "Plugins" ? "" : "none";
        scroller.classList.toggle("bl-settings-active", tab !== "Settings");
        scroller.scrollTop = scrollPositions[tab];
        this._setCatalogVisible(tab === "BiliLoader");
      },
    }).renderVNode();
    vnode.appContext = app.__vue_app__._context;
    const originalTabs = [...header.childNodes];
    const display = original.style.display;
    this.signal.addEventListener("abort", () => {
      Vue.render(null, header);
      if (!header.childNodes.length) header.append(...originalTabs);
      original.style.display = display;
      delete original.dataset.blTab;
      scroller.classList.remove("bl-settings-active");
      for (const wrapper of [this.settings_wrapper, this.plugins_wrapper]) {
        Vue.render(null, wrapper);
        wrapper.remove();
      }
    }, { once: true });
    header.replaceChildren();
    Vue.render(vnode, header);
    // 保持 VTabs 的字符串标签，避免部分版本把 VNode 转成文本。
    const icons = [
      "M9 4l1-2h4l1 2 2 1 2-.3 2 3.5-1.6 2v3.6l1.6 2-2 3.5-2-.3-2 1-1 2h-4l-1-2-2-1-2 .3-2-3.5 1.6-2v-3.6L3 8.2l2-3.5L7 5z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0",
      null,
      "M4 5h5a3 3 0 1 1 6 0h5v5a3 3 0 1 0 0 6v5h-6a3 3 0 1 0-6 0H4v-6a3 3 0 1 0 0-6z",
    ].slice(0, showPlugins ? 3 : 2).map(d => {
      const icon = document.createElement("span");
      icon.className = "bc-tab-icon";
      icon.setAttribute("aria-hidden", "true");
      Vue.render(Vue.h(() => d ? Vue.h("svg", {
        width: 16, height: 16, viewBox: "0 0 24 24", fill: "none",
        stroke: "currentColor", "stroke-width": 1.8, "stroke-linejoin": "round",
      }, [Vue.h("path", { d })]) : catTV(16)), icon);
      return icon;
    });
    const attach = () => {
      const tab = header.querySelectorAll(".vui_tabs--nav-item")[1];
      if (tab && !tab.hasAttribute("data-bc-settings-tab")) {
        tab.setAttribute("data-bc-settings-tab", "");
        document.dispatchEvent(new Event("bilicat:settings-ready"));
      }
      const labels = header.querySelectorAll(".vui_tabs--nav-text");
      icons.forEach((icon, index) => {
        const label = labels[index];
        if (label && !label.contains(icon)) label.prepend(icon);
      });
    };
    const observer = new MutationObserver(attach);
    observer.observe(header, { childList: true, subtree: true });
    attach();
    this.signal.addEventListener("abort", () => {
      observer.disconnect();
      icons.forEach(icon => Vue.render(null, icon));
    }, { once: true });
  }

  sections() {
    // 仅合并展示，保留各插件的控件和订阅，任一插件退出时自动回退。
    const items = this.settings_items.slice().sort((a, b) => priority(a) - priority(b));
    const sidebar = items.find(item => item.owner === "bililoader-extension" && item.id === "bl-sidebar-item");
    const links = items.find(item => item.owner === "bilicat-icon-studio" && item.id === "bc-sidebar-links");
    if (!sidebar || !links) return items;
    const children = sidebar.children.slice();
    const index = children.findIndex(child => keys.get(child) === "hide-sidebar-buttons");
    children.splice(index < 0 ? children.length : index + 1, 0, ...links.children);
    return items.filter(item => item !== links).map(item => item === sidebar ? { ...item, children } : item);
  }

  filteredItems() {
    const items = this.sections();
    const query = this._catalogState.query.trim().toLowerCase();
    if (!query) return items;
    return items.filter(item =>
      [item.name, item.id, item.description, searchable(item.children)].join(" ").toLowerCase().includes(query));
  }

  renderSettingsWrapper() {
    const { h } = Vue;
    const state = this._catalogState;
    const search = value => {
      state.query = value;
      state.activeIndex = 0;
      this.settings_wrapper.parentElement.scrollTop = 0;
      this._syncCatalogActive();
    };
    // 滚动只更新目录，避免重新创建所有插件控件。
    const Catalog = ({ items }) => {
      const links = items.map((item, index) => ({
        label: item.name, active: index === state.activeIndex,
        action: () => this._scrollToSection(index),
      }));
      return h("nav", { class: "bc-catalog", "aria-label": "设置目录" },
        state.narrow ? [h(Menu, { label: "目录 · " + (items[state.activeIndex]?.name || "选择分组") + " ▾", items: links })]
          : links.map(link => h("button", {
            type: "button", class: link.active && "active", onClick: link.action,
            "aria-current": link.active ? "location" : undefined,
          }, link.label))
      );
    };
    const Panel = {
      setup: () => () => {
        const items = this.filteredItems();
        return h("div", { class: ["bc-layout", state.narrow && "bc-narrow"] }, [
          h("header", { class: "bc-brand" }, [
            catTV(36),
            h("div", null, [
              h("h2", null, "BiliCat 哔哩猫"),
              h("p", { class: "bc-muted" }, "自定义你的哔哩哔哩桌面客户端"),
            ]),
            h("input", {
              class: "bc-search", type: "search", placeholder: "搜索设置或配置键",
              "aria-label": "搜索设置", value: state.query,
              onInput: e => search(e.target.value),
              onKeydown: e => { if (e.key === "Escape") search(""); },
            }),
          ]),
          items.length ? h(Catalog, { items }) : null,
          items.length ? h("main", { class: "bc-sections" }, items.map((item, index) => {
            const props = { key: item.id, "data-bl-section-index": index };
            if (item.id === "bililoader-about" && !item.owner) return h("section", props, item.children);
            return SettingCard(item.name, item.children.map(child =>
              renderChild(child, state.query.trim().toLowerCase())
            ), props);
          })) : h("div", { class: "bc-empty", role: "status" }, [
            emptyCat(), h("p", null, "没有找到相关设置，换个关键词试试吧"),
            h("button", { type: "button", class: "bc-btn", onClick: () => search("") }, "清空搜索"),
          ]),
        ]);
      },
    };
    Vue.render(h(Panel), this.settings_wrapper);
  }

  initializeCatalog(original) {
    const scroller = original.parentElement;
    const state = this._catalogState;
    let lockTimer, frame, reveal;
    const sync = () => {
      if (frame != null || !state.visible || lockTimer || this.signal.aborted) return;
      frame = requestAnimationFrame(measure);
    };
    const measure = () => {
      frame = null;
      if (!state.visible || lockTimer || this.signal.aborted) return;
      const sections = this.settings_wrapper.querySelectorAll("[data-bl-section-index]");
      const top = scroller.getBoundingClientRect().top;
      const atEnd = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 8;
      let active = 0;
      let end = sections.length;
      while (active + 1 < end) {
        const mid = (active + end) >> 1;
        if (atEnd || sections[mid].getBoundingClientRect().top - top <= 80) active = mid;
        else end = mid;
      }
      if (state.activeIndex === active) return;
      state.activeIndex = active;
      reveal = requestAnimationFrame(() => {
        reveal = null;
        if (this.signal.aborted || !state.visible) return;
        const nav = this.settings_wrapper.querySelector(".bc-catalog");
        const button = nav?.querySelector("button.active");
        if (!state.narrow && button && (button.offsetTop < nav.scrollTop ||
          button.offsetTop + button.offsetHeight > nav.scrollTop + nav.clientHeight)) {
          nav.scrollTop = button.offsetTop;
        }
      });
    };
    this._scrollToSection = index => {
      const el = this.settings_wrapper.querySelector('[data-bl-section-index="' + index + '"]');
      if (!el) return;
      state.activeIndex = index;
      clearTimeout(lockTimer);
      lockTimer = setTimeout(() => { lockTimer = null; sync(); }, 500);
      const offset = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      scroller.scrollTo({ top: scroller.scrollTop + offset - (state.narrow ? 62 : 16), behavior: "smooth" });
    };
    const resize = () => {
      state.narrow = scroller.clientWidth < CATALOG_MIN_WIDTH;
      this.settings_wrapper.style.setProperty("--bc-nav-height", Math.max(100, scroller.clientHeight - 32) + "px");
      sync();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(scroller);
    resize();
    scroller.addEventListener("scroll", sync, { passive: true });
    this._setCatalogVisible = visible => {
      state.visible = visible;
      if (visible) sync();
    };
    this._syncCatalogActive = sync;
    this.signal.addEventListener("abort", () => {
      clearTimeout(lockTimer);
      if (frame != null) cancelAnimationFrame(frame);
      if (reveal != null) cancelAnimationFrame(reveal);
      observer.disconnect();
      scroller.removeEventListener("scroll", sync);
    }, { once: true });
  }

  _setCatalogVisible() {}

  openSection(owner, signal) {
    if (signal.aborted) return;
    this._catalogState.query = "";
    document.querySelector(".app_settings [data-bc-settings-tab]")?.click();
    requestAnimationFrame(() => {
      if (signal.aborted) return;
      const index = this.sections().findIndex(group => group.owner === owner);
      if (index >= 0) this._scrollToSection(index);
    });
  }

  forPlugin(signal, owner) {
    // 共用设置面板和目录，控件订阅和分组随各自插件释放。
    return {
      bind: (config, key, Control, props) => this.bind(config, key, Control, props, signal),
      openSection: () => this.openSection(owner, signal),
      createSettingsItem: item => this.createSettingsItem(item, signal, owner),
    };
  }

  bind(config, key, Control, { restart, ...props } = {}, signal = this.signal) {
    const control = new Control({
      ...props,
      defaultValue: config.get(key),
      onChange: async value => {
        await config.set(key, value);
        if (restart && !signal.aborted) {
          await new ConfirmDialog({
            title: "需要重启",
            content: "设置已更改，需要重启客户端才能生效。",
            confirmText: "立即重启",
            cancelText: "稍后",
            onConfirm: () => this.relaunch(),
          }).show();
        }
      },
    });
    keys.set(control, key);
    const unsubscribe = config.onChange((changed, value) => {
      if (changed === key) control.setValue(value);
    });
    signal.addEventListener("abort", unsubscribe, { once: true });
    return control;
  }

  _renderPluginSettings() {
    const config = this.config;
    const port = Vue.ref(config.get("mcpDebugPort"));
    const unsubscribe = config.onChange((key, value) => {
      if (key === "mcpDebugPort") port.value = value;
    });
    this.signal.addEventListener("abort", unsubscribe, { once: true });
    const portInput = Vue.h(() => Vue.h("input", {
      class: "bc-input", type: "number", min: 1, max: 65534, value: port.value,
      "aria-label": "MCP 调试端口",
      async onChange({ target }) {
        const value = Number(target.value);
        try {
          if (!Number.isInteger(value) || value < 1 || value > 65534) throw Error("请输入 1 到 65534 的整数");
          await config.set("mcpDebugPort", value);
          Toast.show({ content: "端口已保存，重启客户端后生效" });
        } catch (error) {
          target.value = port.value;
          Toast.show({ content: error.message });
        }
      },
    }));
    const portRow = SettingRow("MCP 调试端口", "1–65534，重启后生效", portInput);
    keys.set(portRow, "mcpDebugPort");
    this.createSettingsItem({
      id: "bililoader", name: "BiliCat 框架设置",
      children: [
        this.bind(config, "enabled", Checkbox, { label: "启用插件", restart: true }),
        { disclosure: "高级与开发者选项", children: [
          this.bind(config, "blockAppUpdate", Checkbox, { label: "阻止客户端自动更新", restart: true }),
          this.bind(config, "enableMcpServer", Checkbox, { label: "启用 MCP 调试服务器", restart: true }),
          portRow,
        ] },
      ],
    });
  }

  initializeSettingsWrapper(original) {
    original.dataset.blTab = "Settings";
    const settingsWrapper = original.cloneNode(false);
    settingsWrapper.dataset.blTab = "BiliLoader";
    settingsWrapper.style.display = "none";
    settingsWrapper.classList.add("bc-root");
    this.settings_wrapper = settingsWrapper;

    const pluginsWrapper = original.cloneNode(false);
    pluginsWrapper.dataset.blTab = "Plugins";
    pluginsWrapper.style.display = "none";
    pluginsWrapper.classList.add("bc-root");
    this.plugins_wrapper = pluginsWrapper;

    original.after(settingsWrapper, pluginsWrapper);
  }

  createSettingsItem({ id, name, className, children, description, order = 0 }, signal = this.signal, owner) {
    if (signal.aborted) return;
    // 保持控件实例原样，避免 Vue 深层代理自动解包其内部 ref。
    const item = Object.freeze({ id: id || className || name, name, className, children, description, order, owner });
    const index = this.settings_items.findIndex(other => other.order > order);
    if (index < 0) this.settings_items.push(item);
    else this.settings_items.splice(index, 0, item);
    signal.addEventListener("abort", () => {
      const current = this.settings_items.indexOf(item);
      if (current >= 0) this.settings_items.splice(current, 1);
      this._syncCatalogActive();
    }, { once: true });
    if (this._catalogState.visible) this._syncCatalogActive();
  }
}
