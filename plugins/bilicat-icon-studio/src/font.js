export function mountFont(ctx) {
  let clear, generation = 0;
  async function update() {
    const token = ++generation;
    clear?.();
    clear = null;
    const file = ctx.config.get("font-file");
    let family = ctx.config.get("font-name");
    let face = "";
    if (file) {
      const data = await ctx.ipc.invoke("readFont");
      if (!data || generation !== token) return;
      family = "BiliCat Local";
      const type = file.endsWith(".woff2") ? "woff2" : file.endsWith(".otf") ? "otf" : "ttf";
      face = `@font-face { font-family: "${family}"; src: url("data:font/${type};base64,${data}"); font-display: swap; }`;
    }
    if (!family || typeof family !== "string" || !/^[\p{L}\p{N}\p{M} ._-]{1,100}$/u.test(family)) return;
    clear = window.BiliComponents.applyClientStyles(`${face}
      :is(html,body,button,input,textarea,select,div,p,a,span,li,label,h1,h2,h3,h4,strong,small,em,section,article,header,nav):not([class*="iconfont"],[class^="bili-icon"],[class*="bpx-player-icon"]) { font-family: "${family}", system-ui, sans-serif !important; }`);
  }
  const sync = () => update().catch(error => console.warn("[BiliCat] 读取字体失败", error));
  ctx.onDispose(ctx.config.onChange(key => { if (key === "font-file" || key === "font-name") sync(); }));
  ctx.onDispose(() => { generation++; clear?.(); });
  sync();
}

export function fontControls(ctx, button, report) {
  const { h, ref } = Vue;
  const family = ref(ctx.config.get("font-name"));
  const uploaded = ref(!!ctx.config.get("font-file"));
  ctx.onDispose(ctx.config.onChange((key, value) => {
    if (key === "font-name") family.value = value;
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
    h("label", null, ["全局字体 ", h("input", {
      class: "bc-input", value: family.value, placeholder: uploaded.value ? "正在使用上传的字体" : "系统字体名，如 微软雅黑",
      maxlength: 100, onInput: e => { family.value = e.target.value; },
    })]),
    button("应用系统字体", () => {
      if (!family.value.trim()) throw new Error("请先输入系统字体名称");
      return ctx.ipc.invoke("setFont", family.value.trim());
    }),
    button("选择字体文件", () => window.BiliComponents.IconTools.chooseFile(".ttf,.otf,.woff2", upload, report)),
    button("恢复默认字体", async () => { await ctx.ipc.invoke("setFont", ""); family.value = ""; }),
  ]));
}

export function mountFontShortcut(view, ctx) {
  const page = document.querySelector(".app_settings");
  if (!page) return;
  const link = document.createElement("button");
  link.className = "bc-btn bc-font-link";
  link.type = "button";
  link.textContent = "自定义系统 / 本地字体（BiliCat）→";
  link.onclick = event => {
    event.stopPropagation();
    view.openSection();
    requestAnimationFrame(() => {
      if (ctx.signal.aborted) return;
      const field = page.querySelector(".bc-font-controls input");
      field?.scrollIntoView({ behavior: "smooth", block: "center" });
      field?.focus({ preventScroll: true });
    });
  };
  function attach() {
    const label = [...page.querySelectorAll(".settings_content--item p,.settings_content--item label")]
      .find(node => node.textContent.trim().startsWith("字体选择"));
    const row = label?.closest(".mt_md") || label?.parentElement;
    const host = row || page.querySelector(".settings_content--item.theme-item")
      || page.querySelector(".settings_content--item.login-item");
    if (host && link.parentNode !== host) host.append(link);
  }
  const observer = new MutationObserver(attach);
  observer.observe(page, { childList: true, subtree: true });
  attach();
  ctx.onDispose(() => { observer.disconnect(); link.remove(); });
}
