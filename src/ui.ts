import { buildArchive, imageBytes } from "./archive";
import {
  api,
  send,
  prefs,
  type Preferences,
  type ImageItem,
  type Job,
} from "./core";
import "./style.css";
const root = document.querySelector<HTMLElement>("#app")!;
const page = location.pathname.split("/").pop()?.split(".")[0] || "popup";
const brand = "PicLatch";
root.innerHTML = `<header><a class="brand" href="onboarding.html" target="_blank"><img src="icons/icon48.png" alt="">PicLatch</a><a class="support-link" href="https://ko-fi.com/declane47" target="_blank" rel="noopener noreferrer">在 Ko-fi 上支持</a></header><main></main><footer><span>免费且开源</span><a href="about.html" target="_blank">关于与隐私 ↗</a></footer>`;
const main = root.querySelector("main")!;
function status(text: string, error = false) {
  let box = document.querySelector<HTMLElement>("#status");
  if (!box) {
    box = document.createElement("p");
    box.id = "status";
    box.setAttribute("role", "status");
    main.prepend(box);
  }
  box.className = error ? "notice error" : "notice";
  box.textContent = text;
}
function click(id: string, fn: () => any) {
  document.getElementById(id)!.addEventListener("click", () => {
    try {
      Promise.resolve(fn()).catch((e) => status(e.message, true));
    } catch (e) {
      status((e as Error).message, true);
    }
  });
}
async function active() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw Error("请先打开一个网站。");
  return tab;
}
async function grant(origins: string[]) {
  const accepted = await api.permissions.request({ origins });
  if (!accepted)
    throw Error(
      "未获准访问。你可以重试，或选择“仅在此页面启用”。",
    );
  status("已启用访问权限。打开或重新加载网站即可开始保存。");
}
if (page === "onboarding") {
  main.innerHTML = `<section class="hero"><h1>设置<br><mark>PicLatch</mark></h1><p>按住 <kbd>Alt</kbd>（Mac 上为 Option）并点击图片。<br>原始文件将保存到下载文件夹。</p><div class="demo"><div class="demo-picture"><span>SAVE<br>IMAGES</span><b>↖</b></div><div><strong>保存原始图片文件。</strong><p>无需账号、没有广告、不追踪。</p></div></div><h2>要在哪些网站启用保存？</h2><p>获得网站访问权限后，PicLatch 才能识别你点击的图片。图片由来源网站直接发送到浏览器，不会经过我们的服务器。</p><div class="actions"><button id="everywhere" class="primary">在所有网站启用 ↗</button><button id="selected">需要时再选择网站</button></div><p class="muted">你可以随时暂停，也可以单独对某个网站停用。</p><p id="choice" role="status"></p></section>`;
  click("everywhere", () => grant(["http://*/*", "https://*/*"]));
  click("selected", () => {
    document.getElementById("choice")!.textContent =
      "设置完成。请将 PicLatch 固定到工具栏并打开网站，然后选择“仅在此页面启用”或“始终在此网站启用”。";
  });
} else if (page === "popup") {
  document.body.classList.add("popup");
  const p = await prefs();
  const tab = await active();
  let hostname = "";
  try {
    hostname = new URL(tab.url || "").hostname;
  } catch {}
  main.innerHTML = `<h1>保存图片</h1><div class="mode"><div><strong>保存模式</strong><small id="mode-label"></small></div><button id="pause" aria-pressed="false">暂停</button></div><button id="collect" class="primary wide">收集图片 <span>↗</span></button><div class="actions" id="access-actions" hidden><button id="activate">仅在此页面启用</button><button id="site">始终在此网站启用</button></div><label class="check"><input type="checkbox" id="excluded">在此网站停用保存</label><details><summary>设置</summary><label>保存快捷操作<select id="modifier"><option value="alt">Alt / Option + 点击</option><option value="shift">Shift + 点击</option><option value="ctrl">Ctrl + 点击</option></select></label><label>下载子文件夹<input id="folder" maxlength="150" placeholder="浏览器默认文件夹"></label><button id="settings">保存设置</button><button id="all">在所有网站启用</button><button id="revoke">移除已保存的网站访问权限</button></details>`;
  async function refreshAccess() {
    const website = /^https?:/.test(tab.url || "");
    const siteAllowed =
      website &&
      (await api.permissions.contains({
        origins: [new URL(tab.url!).origin + "/*"],
      }));
    const allAllowed = await api.permissions.contains({
      origins: ["http://*/*", "https://*/*"],
    });
    const granted = await api.permissions.getAll();
    document.getElementById("access-actions")!.hidden = !website || siteAllowed;
    document.getElementById("all")!.hidden = allAllowed;
    document.getElementById("revoke")!.hidden = !(granted.origins || []).length;
    document.querySelector<HTMLInputElement>("#excluded")!.disabled = !website;
  }
  await refreshAccess();
  api.permissions.onAdded.addListener(() => {
    void refreshAccess().catch((e) => status(e.message, true));
  });
  api.permissions.onRemoved.addListener(() => {
    void refreshAccess().catch((e) => status(e.message, true));
  });
  const modifier = document.querySelector<HTMLSelectElement>("#modifier")!;
  modifier.value = p.modifier;
  const folder = document.querySelector<HTMLInputElement>("#folder")!;
  folder.value = p.folder;
  const excluded = document.querySelector<HTMLInputElement>("#excluded")!;
  excluded.checked = p.excluded.includes(hostname);
  const paint = (v: Preferences) => {
    document.getElementById("mode-label")!.textContent = v.paused
      ? "已在所有网站暂停"
      : `${v.modifier === "alt" ? "Alt / Option" : v.modifier === "ctrl" ? "Ctrl" : "Shift"} + 点击以保存`;
    const b = document.getElementById("pause")!;
    b.textContent = v.paused ? "Resume" : "Pause";
    b.setAttribute("aria-pressed", String(v.paused));
  };
  paint(p);
  click("pause", async () =>
    paint(
      await send({
        type: "setPreferences",
        patch: { paused: !(await prefs()).paused },
      }),
    ),
  );
  click("activate", async () => {
    await send({ type: "activate", tabId: tab.id! });
    status("已在此页面启用。按住保存快捷键并点击图片即可保存。");
  });
  click("site", () => {
    if (!/^https?:/.test(tab.url || ""))
      throw Error("请先打开普通网站。");
    return grant([new URL(tab.url!).origin + "/*"]);
  });
  click("all", () => grant(["http://*/*", "https://*/*"]));
  click("revoke", async () => {
    const permissions = await api.permissions.getAll();
    await api.permissions.remove({ origins: permissions.origins || [] });
    status(
      "已移除已保存的访问权限。请重新加载已打开的页面，以移除现有的页面监听。",
    );
  });
  excluded.onchange = () => {
    void (async () => {
      const current = await prefs();
      await send({
        type: "setPreferences",
        patch: {
          excluded: excluded.checked
            ? [...new Set([...current.excluded, hostname])]
            : current.excluded.filter((x) => x !== hostname),
        },
      });
    })().catch((e) => status(e.message, true));
  };
  click("settings", async () => {
    paint(
      await send({
        type: "setPreferences",
        patch: {
          modifier: modifier.value as Preferences["modifier"],
          folder: folder.value,
        },
      }),
    );
    status("设置已保存。");
  });
  click("collect", async () => {
    await send({ type: "activate", tabId: tab.id! });
    await api.tabs.create({
      url: api.runtime.getURL("collection.html") + "?tab=" + tab.id,
    });
  });
} else if (page === "collection") {
  const source = Number(new URLSearchParams(location.search).get("tab"));
  const self = await api.tabs.getCurrent();
  const collection = self!.id!;
  let images: ImageItem[] = [];
  const selection = new Set<string>();
  let jobs: Job[] = [];
  let loading = false;
  let archiveController: AbortController | undefined;
  let archiveDownload: number | undefined;
  let archiveURL: string | undefined;
  let archiveStatus = "";
  let archiveFailed: ImageItem[] = [];
  main.innerHTML = `<div class="collection-heading"><div><h1>页面图片</h1><p>选择一张图片即可保存，或选择多张图片打包下载为 ZIP。</p></div><button id="refresh">滚动后刷新 ↻</button></div><div class="tools"><label>最小宽度 <input id="minimum" type="number" min="0" value="0" step="50"> px</label><button id="select">选择可见图片</button><button id="clear">清除选择</button><span id="count" aria-live="polite"></span></div><p class="muted">仅收集网页当前已加载的图片。请在原网页滚动后刷新。受限框架中的图片可能无法访问。尺寸未知的图片仍会显示为 0 px。</p><div id="grid" class="grid"></div><div class="download-bar"><div><strong id="selection">0 selected</strong><small id="progress" role="status">临时收集列表。关闭此标签页后，所选内容将被清除。</small></div><div class="actions"><button id="cancel">取消队列</button><button id="retry">重试失败项</button><button id="download" class="primary">下载所选图片 ↓</button></div></div>`;
  const grid = document.getElementById("grid")!;
  const minimum = document.querySelector<HTMLInputElement>("#minimum")!;
  const visible = () => images.filter((i) => i.width >= Number(minimum.value));
  function counts() {
    document.getElementById("selection")!.textContent =
      `${selection.size} selected`;
    document.getElementById("count")!.textContent =
      `${visible().length} / ${images.length} 张图片`;
    document.querySelector<HTMLButtonElement>("#download")!.disabled =
      selection.size === 0 ||
      !!archiveController ||
      archiveDownload !== undefined;
    document.getElementById("download")!.textContent =
      selection.size > 1
        ? `将 ${selection.size} 张图片打包下载为 ZIP ↓`
        : "下载所选图片 ↓";
  }
  function render() {
    grid.replaceChildren();
    for (const i of visible()) {
      const card = document.createElement("label");
      card.className = "image-card";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = selection.has(i.url);
      input.setAttribute("aria-label", "Select " + i.name);
      input.onchange = () => {
        input.checked ? selection.add(i.url) : selection.delete(i.url);
        counts();
      };
      const img = document.createElement("img");
      img.src = i.url;
      img.alt = i.name;
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => {
        card.classList.add("unavailable");
      };
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = i.name;
      const meta = document.createElement("small");
      meta.textContent = `${i.width || "?"} × ${i.height || "?"} · ${i.format}`;
      info.append(title, meta);
      card.append(input, img, info);
      grid.append(card);
    }
    counts();
    if (!images.length)
      status("未找到图片。请在原网页滚动后刷新。");
  }
  async function refresh() {
    if (loading) return;
    loading = true;
    try {
      images = await send({ type: "collect", tabId: source });
      for (const u of selection)
        if (!images.some((i) => i.url === u)) selection.delete(u);
      render();
    } finally {
      loading = false;
    }
  }
  minimum.oninput = render;
  click("refresh", refresh);
  click("select", () => {
    visible().forEach((i) => selection.add(i.url));
    render();
  });
  click("clear", () => {
    selection.clear();
    render();
  });
  async function downloadSelected() {
    const chosen = images.filter((i) => selection.has(i.url));
    if (!chosen.length || archiveController || archiveDownload !== undefined)
      return;
    if (chosen.length === 1) {
      archiveStatus = "";
      archiveFailed = [];
      await send({ type: "save", images: chosen, tabId: source, collection });
      selection.clear();
      render();
      return;
    }
    // Request only the image hosts needed for this ZIP, from the button's user gesture.
    const origins = [
      ...new Set(
        chosen
          .filter((i) => /^https?:/.test(i.url))
          .map((i) => new URL(i.url).origin + "/*"),
      ),
    ];
    if (origins.length && !(await api.permissions.request({ origins })))
      throw Error(
        "创建此 ZIP 需要访问图片来源网站。请允许访问后重试。",
      );
    const p = await prefs();
    if (p.paused)
      throw Error("保存模式已暂停。请在工具栏中恢复。");
    archiveController = new AbortController();
    archiveFailed = [...chosen];
    counts();
    try {
      const result = await buildArchive(
        chosen,
        async (image, signal) => {
          let url = image.url;
          if (url.startsWith("blob:")) {
            const r = await api.tabs.sendMessage(
              source,
              { type: "prepare", url },
              { frameId: image.frameId || 0 },
            );
            if (r.error) throw Error(r.error);
            url = r.url;
          }
          try {
            return await imageBytes(
              await fetch(url, {
                signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
                credentials: "include",
              }),
              signal,
            );
          } catch (e) {
            signal.throwIfAborted();
            throw Error(
              (e as Error).message +
                " 请打开原网页并确认图片可以访问。",
            );
          }
        },
        archiveController.signal,
        (done, total) => {
          archiveStatus = "正在准备 ZIP：" + done + " of " + total + " 张图片";
          document.getElementById("progress")!.textContent = archiveStatus;
        },
      );
      archiveController.signal.throwIfAborted();
      archiveFailed = result.failed.map((f) => f.image);
      archiveURL = URL.createObjectURL(
        new Blob([result.bytes as BlobPart], { type: "application/zip" }),
      );
      const { filename } = await import("./core");
      archiveDownload = await api.downloads.download({
        url: archiveURL,
        filename: filename(
          "https://local/piclatch-images-" +
            new Date().toISOString().slice(0, 10) +
            ".zip",
          p.folder,
        ),
        conflictAction: "uniquify",
      });
      if (archiveController.signal.aborted) {
        await api.downloads.cancel(archiveDownload).catch(() => {});
        throw new DOMException("Cancelled", "AbortError");
      }
      archiveStatus =
        "ZIP 下载已开始：" +
        result.count +
        " 张图片" +
        (result.failed.length
          ? " - " +
            result.failed.length +
            " 张失败。点击“重试失败项”再次尝试。"
          : "");
      const [download] = await api.downloads.search({ id: archiveDownload });
      if (download?.state === "complete")
        archiveStatus =
          "ZIP 已保存。" +
          (archiveFailed.length
            ? " " + archiveFailed.length + " images failed. Use Retry failed."
            : "");
      if (download?.state === "interrupted")
        throw Error(download.error || "ZIP 下载中断。");
      if (download?.state === "complete") {
        URL.revokeObjectURL(archiveURL);
        archiveURL = undefined;
        archiveDownload = undefined;
      }
      selection.clear();
      for (const failed of archiveFailed) selection.add(failed.url);
      render();
    } catch (e) {
      archiveStatus = archiveController.signal.aborted
        ? "ZIP 已取消。"
        : (e as Error).message;
      status(archiveStatus, !archiveController.signal.aborted);
    } finally {
      archiveController = undefined;
      if (archiveDownload === undefined && archiveURL) {
        URL.revokeObjectURL(archiveURL);
        archiveURL = undefined;
      }
      counts();
      document.getElementById("progress")!.textContent = archiveStatus;
    }
  }
  api.downloads.onChanged.addListener((delta) => {
    if (delta.id !== archiveDownload || !delta.state) return;
    if (delta.state.current === "complete")
      archiveStatus =
        "ZIP 已保存。" +
        (archiveFailed.length
          ? " " + archiveFailed.length + " images failed. Use Retry failed."
          : "");
    if (delta.state.current === "interrupted")
      archiveStatus =
        "ZIP 下载失败。" + (delta.error?.current || "Try again.");
    if (delta.state.current !== "in_progress") {
      if (archiveURL) URL.revokeObjectURL(archiveURL);
      archiveURL = undefined;
      archiveDownload = undefined;
      counts();
      document.getElementById("progress")!.textContent = archiveStatus;
    }
  });
  window.addEventListener("pagehide", () => {
    archiveController?.abort();
    if (archiveURL) URL.revokeObjectURL(archiveURL);
  });
  click("download", downloadSelected);
  click("cancel", async () => {
    archiveController?.abort();
    if (archiveDownload !== undefined)
      await api.downloads.cancel(archiveDownload).catch(() => {});
    await send({ type: "cancel", collection });
  });
  click("retry", () => {
    if (archiveFailed.length) {
      selection.clear();
      archiveFailed.forEach((i) => selection.add(i.url));
      render();
      return downloadSelected();
    }
    return send({ type: "retry", collection });
  });
  async function poll() {
    jobs = await send({ type: "jobs", collection });
    if (archiveStatus || archiveController) return;
    if (jobs.length) {
      const failed = jobs.filter((j) => j.state === "failed");
      document.getElementById("progress")!.textContent =
        `${jobs.filter((j) => j.state === "complete").length} saved · ${failed.length} failed · ${jobs.filter((j) => ["queued", "active", "starting"].includes(j.state)).length} remaining${failed[0]?.error ? " - " + failed[0].error : ""}`;
    }
  }
  await refresh().catch((e) => status(e.message, true));
  setInterval(() => {
    void poll().catch((e) => status(e.message, true));
  }, 1000);
} else {
  main.innerHTML = `<section class="hero"><h1>关于与隐私</h1><p>PicLatch - Image Downloader</p><p id="extension-version"></p><h2>隐私</h2><p>我们不会收集浏览历史、分析数据、图片或个人信息。无需账号，没有广告、代理服务或远程代码。浏览器会直接向图片所在网站请求图片文件；这些网站仍会收到常规图片请求。</p><p>设置仅保存在此设备上。下载队列信息仅存于浏览器会话存储，并会在浏览器会话结束时清除。下载历史由浏览器自行保存。图片收集列表为临时内容。</p><h2>为什么需要这些权限？</h2><dl><dt>下载</dt><dd>保存原始文件并报告成功或失败状态。</dd><dt>存储</dt><dd>Keep your preferences and current session’s download queue.</dd><dt>当前标签页与脚本</dt><dd>Find images and enable the save gesture on pages you choose.</dd><dt>右键菜单</dt><dd>在图片右键菜单中添加“使用 PicLatch 保存图片”。</dd><dt>可选的网站访问权限</dt><dd>Enable saving automatically on selected websites or everywhere, only after you agree.</dd></dl><h2>版权与合理使用</h2><p>You are responsible for ensuring that downloading, copying, storing, sharing or otherwise using an image is lawful. Only save and use content you own, have permission to use, or are otherwise legally entitled to use. Follow applicable copyright and intellectual property laws, licence conditions, attribution requirements, privacy rights and website terms.</p><p>Images remain the property of their respective rights holders. Availability online does not make an image free to reuse. PicLatch provides a downloading tool; it does not grant rights to images, verify permissions or authorise bypassing access restrictions. The extension’s GPL licence covers its software, not downloaded content.</p><p>To the extent permitted by applicable law, PicLatch is provided without warranty, and its contributors are not liable for unlawful use or infringement by users. Nothing in this notice excludes liability or statutory rights that cannot lawfully be excluded.</p><h2>网站无法正常使用？</h2><p><a href="https://github.com/DeclanE47/piclatch/issues/new" target="_blank" rel="noopener noreferrer">在 GitHub 上报告网站问题</a>. Include the website, your browser and the version shown above, plus what happened. Please leave out private links and personal information.</p><p>If you can fix it, pull requests are welcome. Otherwise, I’ll look into it when I can.</p><h2>开源 · GPL-3.0-only</h2><p><a href="https://github.com/DeclanE47/piclatch" target="_blank" rel="noopener noreferrer">在 GitHub 上查看源代码</a>. The code, graphics and build instructions are available under GPL-3.0-only. Every feature is free.</p><p><a href="https://ko-fi.com/declane47" target="_blank" rel="noreferrer">在 Ko-fi 上支持开发</a></p></section>`;
  document.getElementById("extension-version")!.textContent =
    "Version " + api.runtime.getManifest().version;
}
