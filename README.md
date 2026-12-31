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

## Kết hợp với Slow Scroll
Thư mục [`slow-scroll/`](slow-scroll/) là một extension riêng: tự cuộn trang chậm rãi cho đến khi bạn click chuột.
Dùng chung, Slow Scroll lo việc cuộn còn Screen Log PDF lo việc chụp, nên cả một trang dài tự thành PDF mà không cần ngồi cuộn tay.

### Cài
Hai extension cài riêng, mỗi cái một lần **Load unpacked**: thư mục gốc cho Screen Log PDF, thư mục `slow-scroll` cho Slow Scroll.

### Các bước
1. Mở trang cần lưu, kéo về đầu trang.
2. Bấm icon Screen Log PDF, chọn phạm vi **Chỉ tab này**, bấm **Bắt đầu**.
3. Nhấn `Alt+Shift+S` (hoặc bấm icon Slow Scroll) để bắt đầu cuộn.
4. Để yên tab đó ở trạng thái đang hiển thị. Chuyển tab hay thu nhỏ cửa sổ thì cả cuộn lẫn chụp đều ngưng.
5. Slow Scroll tự dừng ở cuối trang (hoặc click chuột vào trang để dừng sớm). Sau đó mở Screen Log PDF, bấm **Dừng & xuất PDF**.

Thao tác trong cửa sổ popup của Screen Log PDF không tính là click vào trang, nên không làm Slow Scroll dừng.

### Nên chỉnh Slow Scroll khi dùng chung
Screen Log PDF chờ trang đứng yên 0,7 giây rồi mới chụp; nếu trang đổi liên tục thì vẫn chụp sau 4 giây.
Với mặc định của Slow Scroll (nghỉ 0,3 giây), trang không kịp "yên", nên ảnh được chụp giữa lúc đang cuộn và các trang PDF chồng lên nhau khoảng một nửa. Vẫn đủ nội dung, nhưng PDF dài gấp đôi.

Để mỗi nhịp cuộn cho ra đúng một ảnh chụp lúc trang đứng yên, sửa đầu file `slow-scroll/scroller.js`:

```js
const STEP_SECONDS = 3.5;
const STEP_SCREEN = 0.8;    // mỗi ảnh chồng lên ảnh trước 20%, không sót dòng nào
const PAUSE_SECONDS = 1;    // đủ lâu để Screen Log PDF chụp lúc trang đứng yên
```

Giữ `STEP_SECONDS + PAUSE_SECONDS` từ 4 giây trở lên và `PAUSE_SECONDS` từ 1 giây trở lên. Trong Screen Log PDF, để **Cách nhau tối thiểu** ở 2 giây và **Độ nhạy** ở mức Vừa.

### Tài liệu nằm trong iframe
Screen Log PDF chỉ theo dõi sự kiện cuộn của trang ngoài cùng. Nếu tài liệu nằm trong một iframe, nó không thấy Slow Scroll đang cuộn và chỉ còn chụp nhờ **Quét định kỳ** (5 giây một lần). Khi đó:
- Bật **Quét định kỳ (video, canvas)**.
- Giữ `STEP_SCREEN` không quá 0.8 để hai ảnh liên tiếp vẫn chồng lên nhau.

### Lưu ý
- Quá 300 ảnh thì Screen Log PDF tự xuất một file rồi ghi tiếp, nên trang rất dài sẽ ra nhiều file PDF.
- Trang tải thêm nội dung khi cuộn tới cuối (mạng xã hội) thì Slow Scroll có thể không bao giờ tự dừng: hãy click để dừng.
