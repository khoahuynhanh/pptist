// Thông báo nhỏ tự viết cho Office Tiếng Việt (không dùng thư viện ngoài).
function show(text: string, bg: string) {
  const el = document.createElement('div')
  el.textContent = text
  el.style.cssText = `position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:99999;background:${bg};color:#fff;padding:10px 18px;border-radius:10px;font:14px 'Segoe UI',Arial,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.25);max-width:90vw;text-align:center`
  document.body.appendChild(el)
  setTimeout(() => el.remove(), 3200)
}
export default {
  info: (t: string) => show(t, '#0037b0'),
  success: (t: string) => show(t, '#15803d'),
  warning: (t: string) => show(t, '#b45309'),
  error: (t: string) => show(t, '#b91c1c'),
}
