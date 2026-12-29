import { Toast } from "../components/Toast.js";

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    Toast.show({ content: "已复制" });
  } catch {
    Toast.show({ content: "复制失败，请检查剪贴板权限" });
  }
}
