const MAX_ICON = 128 * 1024;
const MIME = /^data:image\/(png|jpeg|webp|svg\+xml);base64,([A-Za-z0-9+/]+={0,2})$/;

// 白名单只适用于 img.src。SVG 永远不作为页面标记或可导航链接。
export function isIconURL(value) {
  if (typeof value !== "string" || value.length > 175000) return false;
  const match = MIME.exec(value);
  if (!match || match[2].length % 4) return false;
  const bytes = atob(match[2]);
  if (bytes.length > MAX_ICON) return false;
  switch (match[1]) {
    case "png": return bytes.startsWith("\x89PNG\r\n\x1a\n");
    case "jpeg": return bytes.startsWith("\xff\xd8\xff");
    case "webp": return bytes.startsWith("RIFF") && bytes.slice(8, 12) === "WEBP";
    case "svg+xml": return /^(?:\xef\xbb\xbf)?\s*(?:<\?xml[^>]*>\s*)?(?:<!--(?:[^-]|-(?!-))*-->\s*)*<svg[\s/>]/.test(bytes);
  }
}

export async function normalizeIcon(url) {
  if (!isIconURL(url)) throw new Error("图标格式无效或超过 128 KB");
  const image = new Image();
  image.src = url;
  await image.decode();
  if (url.startsWith("data:image/svg+xml") || Math.max(image.naturalWidth, image.naturalHeight) <= 128) return url;
  return thumbnail(image, image.naturalWidth, image.naturalHeight);
}

function thumbnail(image, width, height) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 128 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/png");
  if (!isIconURL(url)) throw new Error("图片压缩失败");
  return url;
}

export function chooseFile(accept, action, report) {
  const picker = document.createElement("input");
  picker.type = "file";
  picker.hidden = true;
  picker.accept = accept;
  picker.onchange = async () => {
    try {
      if (picker.files[0]) await action(picker.files[0]);
    } catch (error) {
      report(error.message);
    }
  };
  picker.click();
}

export function uploadIcon(save, report) {
  chooseFile(".png,.jpg,.jpeg,.webp,.svg", async file => {
    if (/\.svg$/i.test(file.name)) {
      if (file.size > MAX_ICON) throw new Error("SVG 不能超过 128 KB");
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return save(await normalizeIcon("data:image/svg+xml;base64," + btoa(binary)));
    }
    if (!/\.(png|jpe?g|webp)$/i.test(file.name) || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      throw new Error("请选择 PNG、SVG、WebP 或 JPG 图片");
    }
    const bitmap = await createImageBitmap(file);
    try {
      await save(thumbnail(bitmap, bitmap.width, bitmap.height));
    } finally {
      bitmap.close();
    }
  }, report);
}
