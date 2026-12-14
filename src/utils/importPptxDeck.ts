
// Nhập PPTX có sẵn vào mô hình deck của Office (chữ + ảnh cơ bản).
export async function parsePptxDeck(file: File) {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(file)
  const parser = new DOMParser()
  let slideW = 12192000, slideH = 6858000
  const presXml = await zip.file('ppt/presentation.xml')?.async('string')
  if (presXml) {
    const doc = parser.parseFromString(presXml, 'text/xml')
    const sz = doc.getElementsByTagName('p:sldSz')[0]
    if (sz) { slideW = Number(sz.getAttribute('cx')) || slideW; slideH = Number(sz.getAttribute('cy')) || slideH }
  }
  const slidePaths = Object.keys(zip.files).filter(p => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a,b)=>Number(a.match(/slide(\d+)/)![1])-Number(b.match(/slide(\d+)/)![1]))
  if (!slidePaths.length) throw new Error('File không có slide')
  const uid = () => Math.random().toString(36).slice(2,10)
  const slides:any[] = []
  for (const path of slidePaths) {
    const xml = await zip.file(path)!.async('string')
    const doc = parser.parseFromString(xml,'text/xml')
    const els:any[] = []
    const shapes = doc.getElementsByTagName('p:sp')
    for (const sp of Array.from(shapes)) {
      const texts = Array.from(sp.getElementsByTagName('a:t')).map(t=>t.textContent||'').filter(Boolean)
      if (!texts.length) continue
      const off = sp.getElementsByTagName('a:off')[0]; const ext = sp.getElementsByTagName('a:ext')[0]
      const x = off ? Number(off.getAttribute('x'))/slideW*960 : 64
      const y = off ? Number(off.getAttribute('y'))/slideH*540 : 64
      const w = ext ? Math.max(80,Number(ext.getAttribute('cx'))/slideW*960) : 800
      const h = ext ? Math.max(36,Number(ext.getAttribute('cy'))/slideH*540) : 80
      const szEl = sp.getElementsByTagName('a:rPr')[0]
      const fontSize = szEl?.getAttribute('sz') ? Math.round(Number(szEl.getAttribute('sz'))/100*1.33) : (y<140?44:26)
      els.push({id:uid(),type:'text',x,y,w,h,text:texts.join('\n'),src:'',shape:'rect',fill:'#0037b0',color:'#1a1b23',fontSize:Math.min(96,Math.max(12,fontSize)),fontFamily:'Segoe UI',bold:y<140,italic:false,underline:false,align:'left',rows:[],data:[],opacity:1,rotate:0})
    }
    // ảnh
    const relPath = path.replace('ppt/slides/','ppt/slides/_rels/')+'.rels'
    const relXml = await zip.file(relPath)?.async('string')
    if (relXml) {
      const relDoc = parser.parseFromString(relXml,'text/xml')
      for (const rel of Array.from(relDoc.getElementsByTagName('Relationship'))) {
        const target = rel.getAttribute('Target')||''
        if (!target.includes('media/')) continue
        const mediaPath = 'ppt/'+target.replace(/^\.\.\//,'')
        const media = zip.file(mediaPath); if(!media) continue
        const blob = await media.async('blob')
        const src = await new Promise<string>(res=>{const r=new FileReader();r.onload=()=>res(String(r.result));r.readAsDataURL(blob)})
        els.push({id:uid(),type:'image',x:64,y:180,w:420,h:260,text:'',src,shape:'rect',fill:'#0037b0',color:'#1a1b23',fontSize:24,fontFamily:'Segoe UI',bold:false,italic:false,underline:false,align:'left',rows:[],data:[],opacity:1,rotate:0})
      }
    }
    slides.push({id:uid(),title:els.find(e=>e.type==='text')?.text?.split('\n')[0]?.slice(0,60)||('Slide '+(slides.length+1)),bg:'#ffffff',notes:'',transition:'fade',els})
  }
  return { title: file.name.replace(/\.pptx$/i,''), slides }
}
export async function openPptxFile(file: File) {
  const deck = await parsePptxDeck(file)
  localStorage.setItem('office-slides-new-v2', JSON.stringify(deck))
  localStorage.setItem('office-slides-new-title', deck.title)
  return deck
}
