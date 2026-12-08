// Pool tiếng Việt cho Text dummy: mẫu câu dạng khe + từ vựng theo chủ đề.
// Mỗi mẫu có 2–4 khe, mỗi khe 3–6 lựa chọn → 1 mẫu sinh ra hàng chục câu khác nhau.

export type ViTopicId = 'business' | 'marketing' | 'education' | 'finance' | 'health'

export type ViSlot = 'subject' | 'context' | 'trend' | 'action' | 'goal' | 'object' | 'method' | 'audience'

export interface ViTopic {
  label: string
  vocab: Partial<Record<ViSlot, string[]>>
}

export const VI_DEFAULT_TOPIC: ViTopicId = 'business'

// Từ vựng dùng chung cho mọi chủ đề (khe trend/goal/method không phụ thuộc chủ đề).
const VI_SHARED_VOCAB: Record<'trend' | 'goal' | 'method', string[]> = {
  trend: ['phát triển', 'biến động', 'mở rộng', 'thay đổi'],
  goal: ['tăng trưởng bền vững', 'giữ vững lợi thế cạnh tranh', 'mở rộng thị phần', 'nâng cao hiệu quả hoạt động', 'tạo ra giá trị lâu dài'],
  method: ['ứng dụng trí tuệ nhân tạo', 'chuyển đổi số', 'tự động hóa quy trình', 'phân tích dữ liệu', 'áp dụng công nghệ mới'],
}

export const VI_TOPICS: Record<ViTopicId, ViTopic> = {
  business: {
    label: 'Kinh doanh & Công nghệ hiện đại',
    vocab: {
      subject: ['doanh nghiệp', 'công ty', 'tổ chức', 'đội ngũ quản lý'],
      context: ['thị trường', 'chuyển đổi số', 'cạnh tranh toàn cầu', 'kinh tế số'],
      action: ['tối ưu quy trình', 'nâng cao trải nghiệm khách hàng', 'đổi mới mô hình kinh doanh', 'cải thiện chất lượng sản phẩm', 'mở rộng quy mô hoạt động'],
      object: ['nền tảng số', 'dữ liệu', 'sản phẩm', 'chuỗi cung ứng', 'quy trình vận hành'],
      audience: ['khách hàng', 'người dùng', 'đối tác', 'nhà đầu tư'],
    },
  },
  marketing: {
    label: 'Tiếp thị & Bán hàng',
    vocab: {
      subject: ['thương hiệu', 'đội ngũ tiếp thị', 'doanh nghiệp', 'công ty'],
      context: ['thị trường tiêu dùng', 'truyền thông số', 'thương mại điện tử', 'mạng xã hội'],
      action: ['tối ưu chiến dịch quảng cáo', 'xây dựng nội dung sáng tạo', 'tăng tương tác với khách hàng', 'cá nhân hóa thông điệp tiếp thị', 'mở rộng kênh phân phối'],
      object: ['chiến dịch quảng cáo', 'nội dung thương hiệu', 'kênh bán hàng', 'hình ảnh thương hiệu'],
      audience: ['khách hàng', 'người tiêu dùng', 'người theo dõi', 'đối tác'],
    },
  },
  education: {
    label: 'Giáo dục & Đào tạo',
    vocab: {
      subject: ['nhà trường', 'cơ sở đào tạo', 'đội ngũ giảng viên', 'tổ chức giáo dục'],
      context: ['giáo dục trực tuyến', 'đào tạo nhân lực', 'học tập suốt đời', 'chuyển đổi số trong giáo dục'],
      action: ['cá nhân hóa lộ trình học', 'ứng dụng công nghệ vào giảng dạy', 'đổi mới phương pháp đào tạo', 'nâng cao chất lượng giảng dạy', 'xây dựng môi trường học tập tích cực'],
      object: ['chương trình đào tạo', 'nền tảng học trực tuyến', 'tài liệu giảng dạy', 'môi trường học tập'],
      audience: ['học viên', 'sinh viên', 'giảng viên', 'phụ huynh'],
    },
  },
  finance: {
    label: 'Tài chính & Ngân hàng',
    vocab: {
      subject: ['ngân hàng', 'tổ chức tài chính', 'đội ngũ chuyên gia', 'công ty tài chính'],
      context: ['thị trường tài chính', 'ngân hàng số', 'đầu tư', 'thanh toán điện tử'],
      action: ['số hóa quy trình giao dịch', 'quản trị rủi ro hiệu quả', 'mở rộng dịch vụ trực tuyến', 'tối ưu danh mục đầu tư', 'nâng cao trải nghiệm giao dịch'],
      object: ['sản phẩm tài chính', 'hệ thống thanh toán', 'dữ liệu giao dịch', 'dịch vụ ngân hàng'],
      audience: ['khách hàng', 'nhà đầu tư', 'doanh nghiệp', 'người dùng'],
    },
  },
  health: {
    label: 'Y tế & Sức khỏe',
    vocab: {
      subject: ['bệnh viện', 'cơ sở y tế', 'đội ngũ bác sĩ', 'trung tâm chăm sóc sức khỏe'],
      context: ['chăm sóc sức khỏe', 'y tế số', 'khám chữa bệnh', 'phòng ngừa bệnh tật'],
      action: ['nâng cao chất lượng khám chữa bệnh', 'số hóa hồ sơ bệnh án', 'tối ưu quy trình chăm sóc', 'ứng dụng công nghệ vào chẩn đoán', 'cải thiện dịch vụ y tế'],
      object: ['hệ thống khám chữa bệnh', 'hồ sơ sức khỏe', 'dịch vụ chăm sóc', 'quy trình điều trị'],
      audience: ['bệnh nhân', 'người bệnh', 'gia đình', 'cộng đồng'],
    },
  },
}

// Gộp từ vựng chủ đề với từ vựng dùng chung (chủ đề thắng khi trùng khe).
export const getViVocab = (topic: string): Record<ViSlot, string[]> => {
  const found = (VI_TOPICS as Record<string, ViTopic>)[topic] || VI_TOPICS[VI_DEFAULT_TOPIC]
  return {
    subject: found.vocab.subject || [],
    context: found.vocab.context || [],
    trend: VI_SHARED_VOCAB.trend,
    action: found.vocab.action || [],
    goal: VI_SHARED_VOCAB.goal,
    object: found.vocab.object || [],
    method: VI_SHARED_VOCAB.method,
    audience: found.vocab.audience || [],
  }
}

export const VI_TOPIC_OPTIONS: { label: string, value: string }[] = (
  Object.keys(VI_TOPICS) as ViTopicId[]
).map(id => ({ label: VI_TOPICS[id].label, value: id }))

// Khung mẫu câu: {slot} được thay bằng 1 từ trong kho từ vựng của khe đó.
// Một khe xuất hiện 2 lần trong cùng câu sẽ nhận 2 từ khác nhau.
export const VI_FRAMES: string[] = [
  'Trong bối cảnh {context} ngày càng {trend}, {subject} cần {action} để {goal}.',
  '{subject} đang {action} nhằm {goal}, đồng thời {action} để đáp ứng nhu cầu của {audience}.',
  'Nhờ {method}, {subject} có thể {action} và {goal} trong thời gian ngắn.',
  '{object} là yếu tố then chốt giúp {subject} {goal} trên {context}.',
  'Khi {context} thay đổi nhanh chóng, {subject} phải {action} để không bị tụt lại phía sau.',
  'Việc {action} không chỉ giúp {subject} {goal} mà còn tạo ra {object} cho {audience}.',
  '{subject} tin rằng {method} sẽ mở ra {object} mới và thúc đẩy {goal}.',
  'Để {goal}, {subject} cần đầu tư vào {object} và liên tục {action}.',
  '{audience} ngày càng kỳ vọng {subject} sẽ {action} tốt hơn mỗi ngày.',
  'Với {method}, {subject} có thể {action} nhanh hơn và {goal}.',
  'Trong năm nay, {subject} đặt mục tiêu {action} để {goal} và củng cố vị thế trên {context}.',
  '{subject} đang xây dựng {object} hiện đại, qua đó {action} và mang lại giá trị cho {audience}.',
]
