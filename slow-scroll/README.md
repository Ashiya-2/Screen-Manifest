# Slow Scroll

Extension Chrome/Edge (Manifest V3): tự cuộn trang chậm rãi, mỗi nhịp 3-4 giây, cho đến khi bạn click chuột.
Không thu thập hay gửi dữ liệu đi đâu.

## Cài đặt
1. Mở `chrome://extensions` (hoặc `edge://extensions`), bật **Developer mode**.
2. Bấm **Load unpacked** và chọn thư mục `slow-scroll`.

## Dùng
- **Bắt đầu:** bấm icon mũi tên xanh trên thanh công cụ, hoặc nhấn `Alt+Shift+S`. Icon hiện chữ "ON" khi đang cuộn.
- **Dừng:** click chuột bất kỳ đâu trên trang (click vẫn có tác dụng bình thường), hoặc bấm icon lần nữa.
- Tự dừng khi tới cuối trang.

## Chỉnh tốc độ
Sửa ba hằng số ở đầu `scroller.js`, rồi bấm nút reload của extension:

| Hằng số | Mặc định | Ý nghĩa |
|---|---|---|
| `STEP_SECONDS` | 3.5 | Mỗi nhịp cuộn kéo dài bao nhiêu giây |
| `STEP_SCREEN` | 0.5 | Mỗi nhịp cuộn bao nhiêu phần chiều cao vùng đọc |
| `PAUSE_SECONDS` | 0.3 | Nghỉ giữa hai nhịp |

## Cách hoạt động
- `background.js`: khi bấm icon, chèn `scroller.js` vào mọi khung (kể cả iframe) của tab hiện tại và bật/tắt cuộn.
- `scroller.js`: tìm vùng cuộn được lớn nhất đang hiện trên màn hình (cả trang, hoặc khung đọc tài liệu bên trong trang) và cuộn nó. Hết vùng này thì thử vùng kế tiếp, không còn thì dừng.

## Giới hạn
- Không chạy trên `chrome://`, `edge://`, cửa hàng extension.
- Trình duyệt tạm ngưng cuộn khi chuyển sang tab khác.
- Trình xem tài liệu tự vẽ (không dùng thanh cuộn thật của trình duyệt) thì không cuộn được.
- Cần quyền truy cập mọi trang web để vào được iframe khác tên miền.

## Kết hợp với Screen Log PDF
Xem mục "Kết hợp với Slow Scroll" trong [README ở thư mục gốc](../README.md).
