# TASK_20261210_03_W1_01 — Sửa 5 góp ý UI/UX PPTist

Branch: `uiux-fix-5-gop-y` (từ HEAD `a9886e9` trên main, 2026-12-10).
Kiểm chứng: `npx vue-tsc --build --force` exit 0; `npm run build` exit 0 (built in 1m 53s).
Chưa test live trên trình duyệt — cần user mở bản deploy sau khi push để kiểm tra bằng mắt.

## 1. Tooltip + nhãn toolbar (CanvasTool/index.vue)
- Thêm nhãn chữ cho 3 công cụ chính: "Hộp chữ", "Hình", "Ảnh" (class `.tool-label`, màn ≤1366px tự ẩn để khỏi chật).
- Thêm vạch phân nhóm chức năng giữa các cụm chèn: [Hộp chữ/Hình/Ảnh] | [Đường/Biểu đồ/Bảng/Công thức/Media/Ký tự] | [Hợp nhất/Làm mượt].
- Thêm tooltip cho nút "Thêm công cụ" (⋯) vốn chưa có.
- Lưu ý: tooltip (tippy, directive `v-tooltip`) vốn đã có trên gần hết icon và đã đăng ký global trong `main.ts` — review báo "di chuột không hiện" có thể do bản live lúc review cũ hơn code hiện tại, hoặc hover quá nhanh (delay 300ms). Nay thêm nhãn chữ nên không còn phụ thuộc tooltip nữa.

## 2. Chèn hình (CanvasTool/index.vue, ImageLibPanel.vue)
- Bấm thẳng icon Ảnh nay mở menu lựa chọn chèn (Tải ảnh lên / Thư viện ảnh trực tuyến / Thư viện icon / Tạo ảnh AI) thay vì mở ngay hộp chọn file. Mục "Tải ảnh lên" vẫn nằm trong menu.
- Thư viện ảnh: bấm vào ảnh chỉ chọn trước (viền xanh + hiện nút Chèn), bấm Chèn mới chèn; chèn xong tự đóng thư viện (cả tab Tìm ảnh lẫn Tạo ảnh AI) để khỏi bấm thêm gây chèn trùng. Thêm dòng hướng dẫn dưới ô tìm kiếm; đổi ảnh tìm kiếm thì bỏ chọn cũ.

## 3. Panel phải tự chuyển tab + gọn tab Kiểu (Toolbar/index.vue, RichTextBase.vue, TextStylePanel.vue)
- `Toolbar/index.vue`: watch `activeElementIdList` — chọn phần tử khi đang ở tab Thiết kế/Layout thì tự chuyển sang tab Kiểu; đang ở Kiểu/Vị trí thì giữ nguyên.
- `RichTextBase.vue`: dời nhóm "Màu chữ" lên ngay sau "Font & cỡ chữ" (trước đây ở vị trí thứ 3, sau Kiểu dáng). Nhóm "Công cụ" (AI/Cọ định dạng/Link) thu gọn mặc định, bấm tiêu đề để mở.
- `TextStylePanel.vue`: 3 nhóm "Khoảng cách" / "Căn lề trong" / "Chiều cao" gập/mở được bằng tiêu đề; mặc định chỉ mở Khoảng cách, 2 nhóm kia gập sẵn để cuộn ít mới tới Đường viền/Hiệu ứng ở cuối.

## 4. Cụm zoom ở thanh dưới cùng (Remark/index.vue)
- Thêm cụm zoom cố định góc phải thanh ghi chú: −, % (bấm mở menu preset 200/150/125/100/75/50 + Vừa màn hình), +, nút Vừa màn hình — dùng chung `useScaleCanvas` với cụm zoom trên thanh công cụ. Ô ghi chú chừa padding phải 236px để chữ không chui xuống dưới nút.

## 5. Panel slide trái (Editor/index.vue, Thumbnails/index.vue)
- Kéo được mép phải panel để đổi rộng (140–320px, mặc định 160px); thumbnail to theo rộng panel (`panelWidth - 40`, kẹp 120–260px); số thứ tự to lên 13px + đậm.
- Chân trang tiếng Nhật: KHÔNG sửa được vì không tái hiện được trên code hiện tại — `createSlide()` (`hooks/useSlideHandler.ts`) tạo slide trắng `elements: []`, deck mặc định mới mở là 1 slide trắng trống (`App.vue`), không có chuỗi chân trang tiếng Nhật nào trong code hay `public/mocks/*.json`. Nếu user vẫn thấy chân trang tiếng Nhật thì đó là master/layout của bài đang mở (khôi phục từ draft IndexedDB trên trình duyệt của user) — cần user gửi bài mẫu để kiểm chứng, không tự đoán sửa.

## Chưa làm / cần học thêm
- Chưa push lên GitHub (phần push do ACC_1 làm sau, cần phê duyệt).
- Chưa test live trên trình duyệt thật (tooltip có hiện không, kéo panel có mượt không, auto-switch tab có đúng không).
- Panel Kiểu của shape/ảnh (ShapeStylePanel/ImageStylePanel, 747/374 dòng, chia đoạn bằng Divider không tiêu đề) chưa sắp xếp lại — chỉ mới gọn panel chữ; cần học thêm cấu trúc 2 panel này trước khi đụng vào.
