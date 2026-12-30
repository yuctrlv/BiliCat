const video = [
  ".bili-video-card", ".bili-video-card__wrap", ".bili-bangumi-card", ".bili-live-card",
  ".app_home--video-item", ".favorite_video_card",
  ".video-card", ".video-episode-card", ".video-pages-card", ".bpx-player-container",
  ".app_player", ".app_ugc--page", ".app_ogv--area", ".app_sections--area",
];
const danmaku = [".b-danmaku", ".b-danmaku-wrap", ".bpx-player-dm-wrap", ".bpx-player-row-dm-wrap"];
const icons = [
  "svg", "bili-icon", "bpx-player-icon", '[class*="iconfont" i]', '[class*="bili-icon"]',
  '[class*="bpx-player-icon"]', '[style*="iconfont" i]',
];

function fontStyle(family, includeVideo, uploaded) {
  const native = (includeVideo ? danmaku : [...danmaku, ...video]).join(",");
  // 只排除子树仍会继承父级字体。保留沿途祖先的原始规则，其他分支照常覆盖。
  const skip = [...icons, native].join(",");
  // #app 提供高于客户端 html[data-font] ... !important 的优先级，* 同时匹配弹层和评论 Shadow DOM。
  return `:is(#app,*):not(:is(${skip}), :is(${skip}) *, :has(${native})) {
    font-family: "${family}", system-ui, sans-serif !important;
    ${uploaded ? "font-synthesis-weight: none;" : ""}
  }`;
}

export function mountFont(ctx) {
  let clearFace, clearStyle, generation = 0;
  let family;
  function apply() {
    clearStyle?.();
    clearStyle = null;
    const includeVideo = ctx.config.get("font-video") !== false;
    if (!family || (!includeVideo && location.pathname.endsWith("/player.html"))) return;
    clearStyle = window.BiliComponents.applyClientStyles(fontStyle(family, includeVideo, !!clearFace));
  }
  function reset() {
    generation++;
    family = null;
    clearStyle?.();
    clearFace?.();
    clearStyle = clearFace = null;
  }
  async function update() {
    reset();
    const token = generation;
    const file = ctx.config.get("font-file");
    if (file) {
      const data = await ctx.ipc.invoke("readFont");
      if (!data || generation !== token) return;
      family = "BiliCat Local";
      const type = file.endsWith(".woff2") ? "woff2" : file.endsWith(".otf") ? "otf" : "ttf";
      // 单字重文件在各档位沿用原始笔画，可变字体仍可使用自身的字重轴。
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(`@font-face {
        font-family: "${family}"; font-weight: 100 900; font-display: swap;
        src: url("data:font/${type};base64,${data}");
      }`);
      // 在文档注册一次，切换视频范围时无需重新解析字体文件。
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      clearFace = () => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter(s => s !== sheet); };
    } else {
      const name = ctx.config.get("font-name");
      if (typeof name !== "string" || !/^[\p{L}\p{N}\p{M} ._-]{1,100}$/u.test(name)) return;
      family = name;
    }
    apply();
  }
  const sync = () => update().catch(error => console.warn("[BiliCat] 读取字体失败", error));
  ctx.onDispose(ctx.config.onChange(key => {
    if (key === "font-video") apply();
    if (key === "font-file" || key === "font-name") sync();
  }));
  ctx.onDispose(reset);
  sync();
}

export function fontControls(ctx, button, report) {
  const { h, ref } = Vue;
  const uploaded = ref(!!ctx.config.get("font-file"));
  ctx.onDispose(ctx.config.onChange((key, value) => {
    if (key === "font-file") uploaded.value = !!value;
  }));
  async function upload(file) {
    if (!file) return;
    try {
      if (!/\.(ttf|otf|woff2)$/i.test(file.name) || !file.size || file.size > 32 * 1024 * 1024) {
        throw new Error("请选择 32 MB 以内的 TTF、OTF 或 WOFF2 文件");
      }
      // 交由 Chromium 的字体解析器确认文件可用，再保存副本。
      await new FontFace("BiliCat Check", await file.arrayBuffer()).load();
      const url = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      await ctx.ipc.invoke("setFont", "", file.name.split(".").pop().toLowerCase(), url.split(",")[1]);
      report("已应用本地字体");
    } catch (error) { report(error.message); }
  }
  return h(() => h("div", { class: "bc-actions bc-font-controls" }, [
    h("span", null, "全局字体"),
    button("选择字体文件", () => window.BiliComponents.IconTools.chooseFile(".ttf,.otf,.woff2", upload, report)),
    button("恢复默认字体", () => ctx.ipc.invoke("setFont", "")),
    uploaded.value ? h("span", null, "正在使用上传的字体") : null,
  ]));
}

export function mountFontShortcut(view, ctx) {
  const page = document.querySelector(".app_settings");
  if (!page) return;
  const link = document.createElement("button");
  link.className = "bc-btn bc-font-link";
  link.type = "button";
  link.textContent = "自定义全局字体（BiliCat）→";
  let frame;
  link.onclick = event => {
    event.stopPropagation();
    view.openSection();
    if (frame != null) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = undefined;
      if (ctx.signal.aborted) return;
      const field = page.querySelector(".bc-font-controls button");
      field?.scrollIntoView({ behavior: "smooth", block: "center" });
      field?.focus({ preventScroll: true });
    });
  };
  function attach() {
    if (ctx.signal.aborted) return;
    const label = [...page.querySelectorAll(".settings_content--item p,.settings_content--item label")]
      .find(node => node.textContent.trim().startsWith("字体选择"));
    const row = label?.closest(".mt_md") || label?.parentElement;
    const host = row || page.querySelector(".settings_content--item.theme-item")
      || page.querySelector(".settings_content--item.login-item");
    if (host && link.parentNode !== host) host.append(link);
  }
  const observer = new MutationObserver(() => { if (!link.isConnected) attach(); });
  observer.observe(page, { childList: true, subtree: true });
  attach();
  ctx.onDispose(() => {
    if (frame != null) cancelAnimationFrame(frame);
    observer.disconnect();
    link.onclick = null;
    link.remove();
  });
}
