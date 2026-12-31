# Screen Log PDF

Extension Chrome/Edge (Manifest V3): tự chụp tab mỗi khi nội dung thay đổi, định kỳ ghép các ảnh thành một file PDF.
Mọi dữ liệu nằm trong trình duyệt, không gửi đi đâu.

## Cài đặt
1. Giải nén thư mục `screen-log-pdf`.
2. Mở `chrome://extensions` (hoặc `edge://extensions`), bật **Developer mode**.
3. Bấm **Load unpacked** và chọn thư mục vừa giải nén.

## Dùng
1. Mở tab cần theo dõi, bấm biểu tượng extension.
2. Chọn chu kỳ xuất PDF (phút) và các tuỳ chọn khác, bấm **Bắt đầu**.
3. PDF tự lưu vào `Tải xuống/ScreenLog/`. Bấm **Dừng & xuất PDF** để kết thúc và xuất phần còn lại.

## Cách hoạt động
- `content.js`: theo dõi DOM, cuộn trang, đổi kích thước; có thêm quét định kỳ cho video/canvas.
- `background.js`: chụp tab, so ảnh mới với ảnh trước trên lưới 64x64, chỉ lưu khi khác đủ nhiều; hẹn giờ xuất bằng `chrome.alarms`.
- `offscreen.js` + `pdf.js`: ghép JPEG thành PDF (mỗi ảnh một trang, kèm thời gian và URL), không dùng thư viện ngoài.
- Ảnh chờ xuất nằm trong IndexedDB và chỉ bị xoá sau khi PDF tải xong.

## Giới hạn
- Chỉ chụp phần đang hiển thị của tab trình duyệt, không chụp toàn màn hình hay ứng dụng khác.
- Tab phải đang được hiển thị; tab nền hoặc cửa sổ thu nhỏ không chụp được.
- Không chụp được các trang `chrome://`, `edge://`, cửa hàng extension.
- Quá 300 ảnh thì xuất PDF sớm để file không quá lớn.
