"use strict";
const $ = id => document.getElementById(id);
const api = document.querySelector('meta[name=api]').content;
const ready = /^https:\/\/[a-z\d-]+\.[a-z\d-]+\.workers\.dev$/.test(api);
let preview, pending, lastDraft;
function view(track) {
  $("write").setAttribute("aria-pressed", String(!track));
  $("track").setAttribute("aria-pressed", String(track));
  $("lookup").hidden = !ready || !track;
  $("receipt").hidden = track || !$("code").value;
  $("send").hidden = !ready || track || !$("receipt").hidden;
  $("result").textContent = "";
}
$("offline").hidden = ready;
$("write").onclick = () => view(false);
$("track").onclick = () => view(true);
view(false);
$("copy").onclick = async () => {
  $("code").select();
  try {
    await navigator.clipboard.writeText($("code").value);
    $("result").textContent = "查询码已复制。";
  } catch { $("result").textContent = "请手动复制选中的查询码。"; }
};
$("image").onchange = () => {
  if (preview) URL.revokeObjectURL(preview);
  const file = $("image").files[0];
  $("preview").hidden = true;
  $("result").textContent = "";
  if (!file) return;
  if (file.size > 8388608 || !["image/png","image/jpeg","image/webp"].includes(file.type)) {
    $("image").value = "";
    $("result").textContent = "请选用 8 MB 以内的 PNG、JPEG 或 WebP。";
    return;
  }
  $("preview").src = preview = URL.createObjectURL(file);
  $("preview").hidden = false;
};
async function picture(file) {
  if (!file) return "";
  const img = await createImageBitmap(file).catch(() => null);
  if (!img) throw Error("无法读取截图，请重新选择。");
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1500 / Math.max(img.width,img.height));
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0,canvas.width,canvas.height);
  img.close();
  for (const q of [.87,.7,.5]) {
    const data = canvas.toDataURL("image/jpeg",q);
    if (data.length < 720000) return data;
  }
  throw Error("截图压缩后仍过大，请裁剪后再试。");
}
async function request(path, data) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),20000);
  try {
    const res = await fetch(api + path,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(data),signal:controller.signal,credentials:"omit",referrerPolicy:"no-referrer"});
    if (res.ok) return await res.json();
    if (res.status === 429) throw Error("提交过于频繁，请稍后再试。");
    if (res.status === 404) throw Error("未找到记录，请检查完整查询码。");
    if (res.status === 400) throw Error("请检查填写的内容和截图。");
    throw Error("反馈服务暂不可用，请稍后重试。");
  } catch(e) {
    if (e instanceof TypeError || e.name === "AbortError") throw Error("网络中断，未能确认结果。请重新尝试。");
    throw e;
  } finally { clearTimeout(timer); }
}
async function run(e, task) {
  e.preventDefault();
  if (!ready || pending) return;
  pending = true;
  const controls = [...document.querySelectorAll("form button, .tabs button")];
  controls.forEach(b=>b.disabled=true);
  $("result").textContent = "正在处理…";
  try { await task(); } catch(err) { $("result").textContent = err.message; }
  finally { pending=false; controls.forEach(b=>b.disabled=false); }
}
$("send").onsubmit = e => run(e,async()=>{
  const data = Object.fromEntries(new FormData($("send")));
  data.image = await picture($("image").files[0]);
  const content = JSON.stringify(data);
  if (lastDraft?.content !== content) {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,"0")).join("");
    lastDraft = {content, code};
  }
  const receipt = await request("/submit",{...data,code:lastDraft.code});
  $("number").textContent = "编号 QF-" + receipt.id;
  $("code").value = lastDraft.code;
  $("lookup").elements.code.value = lastDraft.code;
  lastDraft = null;
  $("send").reset();
  if (preview) URL.revokeObjectURL(preview);
  view(false);
  $("code").focus();
});
$("lookup").onsubmit = e => run(e, async()=>{
  const code = $("lookup").elements.code.value.trim();
  if (!/^[a-f0-9]{48}$/.test(code)) throw Error("请输入完整的 48 位查询码。");
  const {id,status,release} = await request("/status",{code});
  $("result").textContent = "QF-" + id + " · " + status + (release ? " · 目标版本 " + release : "");
});
