export const FONTS = [
  { label: 'Phông mặc định', value: '' },
  // Font hệ thống Windows — máy Windows nào cũng có sẵn, hiển thị được ngay
  // không cần cài thêm, hỗ trợ tiếng Việt.
  { label: 'Arial', value: 'Arial' },
  { label: 'Arial Black', value: 'Arial Black' },
  { label: 'Calibri', value: 'Calibri' },
  { label: 'Cambria', value: 'Cambria' },
  { label: 'Candara', value: 'Candara' },
  { label: 'Comic Sans MS', value: 'Comic Sans MS' },
  { label: 'Consolas', value: 'Consolas' },
  { label: 'Constantia', value: 'Constantia' },
  { label: 'Corbel', value: 'Corbel' },
  { label: 'Courier New', value: 'Courier New' },
  { label: 'Franklin Gothic Medium', value: 'Franklin Gothic Medium' },
  { label: 'Georgia', value: 'Georgia' },
  { label: 'Impact', value: 'Impact' },
  { label: 'Lucida Console', value: 'Lucida Console' },
  { label: 'Lucida Sans Unicode', value: 'Lucida Sans Unicode' },
  { label: 'Microsoft Sans Serif', value: 'Microsoft Sans Serif' },
  { label: 'Palatino Linotype', value: 'Palatino Linotype' },
  { label: 'Segoe UI', value: 'Segoe UI' },
  { label: 'Tahoma', value: 'Tahoma' },
  { label: 'Times New Roman', value: 'Times New Roman' },
  { label: 'Trebuchet MS', value: 'Trebuchet MS' },
  { label: 'Verdana', value: 'Verdana' },
  { label: 'Meiryo', value: 'Meiryo' },
  { label: 'Meiryo UI', value: 'Meiryo UI' },
  { label: 'Noto Sans JP', value: 'Noto Sans JP' },
  { label: 'Source Han Sans', value: 'SourceHanSans' },
  { label: 'Source Han Serif', value: 'SourceHanSerif' },
  { label: 'WenDing PL KaiTi', value: 'WenDingPLKaiTi' },
  { label: 'WenDing PL SongTi', value: 'WenDingPLSongTi' },
  { label: 'ZhuQue FangSong', value: 'ZhuQueFangSong' },
  { label: 'LXGW WenKai', value: 'LXGWWenKai' },
  { label: 'LXGW Neo ZhiSong', value: 'LXGWNeoZhiSong' },
  { label: 'LXGW Neo XiHei', value: 'LXGWNeoXiHei' },
  { label: 'Alibaba PuHuiTi', value: 'AlibabaPuHuiTi' },
  { label: 'DeYi Hei', value: 'DeYiHei' },
  { label: 'MiSans', value: 'MiSans' },
  { label: 'Source Serif 4', value: 'SourceSerif4' },
  { label: 'JetBrains Mono', value: 'JetBrainsMono' },
  { label: 'Literata', value: 'Literata' },
  { label: 'Inter', value: 'Inter' },
  { label: 'Roboto', value: 'Roboto' },
  { label: 'Roboto Condensed', value: 'Roboto Condensed' },
  { label: 'Roboto Slab', value: 'Roboto Slab' },
  { label: 'Roboto Mono', value: 'Roboto Mono' },
  { label: 'Open Sans', value: 'OpenSans' },
  { label: 'Montserrat', value: 'Montserrat' },
  { label: 'Source Sans Pro', value: 'SourceSansPro' },
  { label: 'Merriweather', value: 'Merriweather' },
  { label: 'Lato', value: 'Lato' },
]

// Font trong máy đã thêm trước đó (qua nút "font trong máy", lưu ở
// localStorage): khôi phục lại để lần sau mở app vẫn chọn được.
try {
  const stored = JSON.parse(localStorage.getItem('pptist-local-fonts') || '[]')
  if (Array.isArray(stored)) {
    const existing = new Set(FONTS.map(font => font.value.toLowerCase()))
    stored
      .filter((name): name is string => typeof name === 'string' && !!name && !existing.has(name.toLowerCase()))
      .forEach(name => FONTS.push({ label: name, value: name }))
  }
}
catch { /* localStorage không dùng được thì thôi */ }