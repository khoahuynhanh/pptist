// Bảng tra từ khóa tiếng Việt -> tiếng Anh để tìm ảnh trên Wikimedia Commons.
//
// Commons tìm tiếng Việt cho kết quả kém (VD "con chó" ra tranh minh họa,
// "phong cảnh" ra sắc phong triều Nguyễn) trong khi tìm tiếng Anh ra ảnh thật
// chuẩn, nên từ khóa được dịch sang tiếng Anh trước khi gọi API.
//
// Key viết thường, GIỮ NGUYÊN DẤU tiếng Việt. Tra cứu 2 tầng:
//   1. Khớp chính xác có dấu trước (VD "chó" -> dog, "chợ" -> market) —
//      vì bỏ dấu sẽ làm "chó"/"chợ", "hổ"/"hồ", "phở"/"phố" trùng nhau.
//   2. Không khớp thì tra không dấu (VD "cho" -> dog) để người gõ không dấu
//      vẫn tìm được; khi trùng nhau thì nghĩa phổ biến hơn (đứng trước trong
//      bảng) được chọn.
// Từ nào không dịch được thì giữ nguyên từ gốc.
// Các từ đệm/chỉ loại (con, cái, chiếc, các, những) map thành '' để bỏ đi,
// VD "con chó" -> "dog" chứ không phải "con dog".

export const VI_EN_KEYWORDS: Record<string, string> = {
  // Động vật
  'chó': 'dog',
  'mèo': 'cat',
  'chim': 'bird',
  'cá': 'fish',
  'ngựa': 'horse',
  'bò': 'cow',
  'lợn': 'pig',
  'gà': 'chicken',
  'voi': 'elephant',
  'hổ': 'tiger',
  'sư tử': 'lion',
  'chó con': 'puppy',
  'mèo con': 'kitten',

  // Thiên nhiên / phong cảnh
  'phong cảnh': 'landscape',
  'biển': 'beach',
  'núi': 'mountain',
  'sông': 'river',
  'rừng': 'forest',
  'cây': 'tree',
  'hoa': 'flower',
  'mặt trời': 'sun',
  'mặt trăng': 'moon',
  'hoàng hôn': 'sunset',
  'bình minh': 'sunrise',
  'bãi biển': 'beach',
  'thác nước': 'waterfall',
  'hồ nước': 'lake',
  'vườn': 'garden',

  // Đồ ăn / thức uống
  'cà phê': 'coffee',
  'đồ ăn': 'food',
  'cơm': 'rice',
  'phở': 'pho',
  'bánh mì': 'baguette',
  'trái cây': 'fruit',
  'trà': 'tea',
  'sữa': 'milk',
  'nhà hàng': 'restaurant',
  'bếp': 'kitchen',

  // Con người
  'người': 'people',
  'trẻ em': 'children',
  'em bé': 'baby',
  'đàn ông': 'man',
  'phụ nữ': 'woman',
  'gia đình': 'family',
  'bạn bè': 'friends',
  'học sinh': 'student',
  'giáo viên': 'teacher',
  'bác sĩ': 'doctor',

  // Địa điểm / công trình
  'thành phố': 'city',
  'phố': 'street',
  'nhà': 'house',
  'trường học': 'school',
  'bệnh viện': 'hospital',
  'văn phòng': 'office',
  'hội nghị': 'conference',
  'sân bay': 'airport',
  'khách sạn': 'hotel',
  'chợ': 'market',
  'thư viện': 'library',
  'bảo tàng': 'museum',
  'công viên': 'park',

  // Đồ vật / phương tiện / công nghệ
  'xe': 'car',
  'xe hơi': 'car',
  'xe máy': 'motorbike',
  'xe đạp': 'bicycle',
  'máy bay': 'airplane',
  'tàu': 'train',
  'thuyền': 'boat',
  'máy tính': 'computer',
  'điện thoại': 'phone',
  'sách': 'book',
  'bàn': 'table',
  'ghế': 'chair',
  'đồng hồ': 'clock',
  'đèn': 'lamp',
  'giày': 'shoes',

  // Hoạt động / chủ đề
  'du lịch': 'travel',
  'thể thao': 'sport',
  'âm nhạc': 'music',
  'bóng đá': 'football',
  'bơi lội': 'swimming',
  'chạy bộ': 'running',
  'đọc sách': 'reading',
  'học tập': 'study',
  'kinh doanh': 'business',
  'giáo dục': 'education',
  'sức khỏe': 'health',
  'môi trường': 'environment',
  'công nghệ': 'technology',
  'nghệ thuật': 'art',

  // Nghề nghiệp / học tập (dùng cho AIPPT: tìm ảnh theo chủ đề)
  'kế hoạch': 'plan',
  'nghề nghiệp': 'career',
  'nghề': 'career',
  'sinh viên': 'student',
  'công việc': 'job',
  'việc làm': 'job',
  'kỹ năng': 'skill',
  'phát triển': 'development',
  'mục tiêu': 'goal',
  'tương lai': 'future',
  'đại học': 'university',
  'trường': 'school',
  'phỏng vấn': 'interview',
  'hồ sơ': 'resume',
  'mạng lưới': 'network',
  'thị trường': 'market',
  'lao động': 'labor',
  'kinh nghiệm': 'experience',
  'thực tập': 'internship',
  'thành công': 'success',
  'định hướng': 'orientation',
  'tuyển dụng': 'recruitment',
  'làm việc': 'work',

  // Từ đệm / chỉ loại: bỏ đi khi dịch (VD "con chó" -> "dog")
  'con': '',
  'cái': '',
  'chiếc': '',
  'các': '',
  'những': '',
  'lập': '',
  'cho': '',
  'của': '',
  'và': '',
  'với': '',
  'để': '',
  'là': '',
  'trong': '',
  'theo': '',
}

// Chỉ mục tra không dấu, dựng 1 lần từ bảng trên. Khi nhiều từ cùng dạng
// không dấu (VD "chó"/"chợ" -> "cho") thì mục đứng trước trong bảng thắng.
// Ngoại lệ: không đưa 'ho' (hổ) vào — "hồ" (Hồ Chí Minh, hồ nước) bỏ dấu
// cũng thành "ho", dịch nhầm thành tiger; gõ "hổ" có dấu vẫn dịch đúng.
const STRIPPED_SKIP = new Set(['ho'])
const STRIPPED_INDEX: Record<string, string> = {}
for (const key of Object.keys(VI_EN_KEYWORDS)) {
  const stripped = key.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
  if (STRIPPED_SKIP.has(stripped)) continue
  if (!Object.prototype.hasOwnProperty.call(STRIPPED_INDEX, stripped)) {
    STRIPPED_INDEX[stripped] = VI_EN_KEYWORDS[key]
  }
}

// Bỏ dấu câu ở đầu/cuối từ, giữ nguyên dấu tiếng Việt, viết thường.
const cleanWord = (word: string): string =>
  word.replace(/^[^a-zA-ZÀ-ỹđĐ]+|[^a-zA-ZÀ-ỹđĐ]+$/g, '').toLowerCase()

// Bỏ dấu tiếng Việt + viết thường để tra không dấu.
const stripTones = (word: string): string =>
  word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()

const hasKey = (map: Record<string, string>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(map, key)

// Tra 1 từ/cụm: khớp có dấu trước, không có thì tra không dấu.
// Trả về undefined nếu không dịch được, '' nếu là từ đệm cần bỏ.
function lookup(phrase: string): string | undefined {
  const exact = cleanWord(phrase)
  if (hasKey(VI_EN_KEYWORDS, exact)) return VI_EN_KEYWORDS[exact]
  const stripped = stripTones(exact)
  if (hasKey(STRIPPED_INDEX, stripped)) return STRIPPED_INDEX[stripped]
  return undefined
}

// Dịch truy vấn tiếng Việt sang tiếng Anh để tìm ảnh.
// Ưu tiên khớp cụm 2 từ (VD "phong cảnh", "trẻ em") rồi mới khớp từ đơn;
// từ nào không dịch được thì giữ nguyên từ gốc.
export function translateKeywordViToEn(query: string): string {
  const words = (query || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return ''

  const out: string[] = []
  let i = 0
  while (i < words.length) {
    // Ưu tiên cụm 2 từ có trong bảng
    if (i + 1 < words.length) {
      const mapped = lookup(`${words[i]} ${words[i + 1]}`)
      if (mapped !== undefined) {
        if (mapped) out.push(mapped) // '' = từ đệm, bỏ đi
        i += 2
        continue
      }
    }
    const mapped = lookup(words[i])
    if (mapped !== undefined) {
      if (mapped) out.push(mapped) // '' = từ đệm, bỏ đi
    }
    else {
      out.push(words[i]) // Không dịch được: giữ nguyên từ gốc
    }
    i += 1
  }
  return out.join(' ')
}

// Bản strict: chỉ giữ từ dịch được, bỏ hẳn từ không dịch được.
// Dùng làm phương án dự phòng khi tìm ảnh: truy vấn tiếng Việt nguyên
// văn gần như không có kết quả trên Commons (VD "Lập kế hoạch nghề
// nghiệp cho sinh viên" chỉ ra 1 file), còn truy vấn chỉ gồm từ tiếng
// Anh dịch được thì vẫn ra ảnh đúng chủ đề.
export function translateKeywordViToEnStrict(query: string): string {
  const words = (query || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return ''

  const out: string[] = []
  let i = 0
  while (i < words.length) {
    if (i + 1 < words.length) {
      const mapped = lookup(`${words[i]} ${words[i + 1]}`)
      if (mapped !== undefined) {
        if (mapped) out.push(mapped)
        i += 2
        continue
      }
    }
    const mapped = lookup(words[i])
    if (mapped !== undefined) {
      if (mapped) out.push(mapped)
    }
    i += 1
  }
  return out.join(' ')
}
