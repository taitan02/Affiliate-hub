Tìm ảnh sản phẩm dưới đây trên mạng để làm slide giới thiệu. Ảnh sẽ được tách nền tự động, nên cần ảnh chụp rõ sản phẩm.

Sản phẩm: {{name}}
Thương hiệu (nếu biết): {{brand}}

Dùng WebSearch và WebFetch, ở bất kỳ trang nào: trang chính hãng, nhà phân phối, cửa hàng, trang tin công nghệ, bài review. Đúng model này (cùng dung lượng, cùng kiểu dáng), không lấy model khác cùng hãng.

Ưu tiên theo thứ tự:
1. Ảnh studio nền trơn (trắng, xám), thấy trọn sản phẩm, không chữ, không huy hiệu khuyến mãi.
2. Ảnh nhiều góc hoặc nhiều màu của cùng sản phẩm, vẫn nền trơn.
3. Ảnh thật rõ nét, sản phẩm chiếm phần lớn khung hình.

Bỏ qua: banner quảng cáo nhiều chữ, ảnh ghép thông số, logo, ảnh đại diện shop, ảnh hộp, ảnh có tay cầm, ảnh nhỏ hơn khoảng 400px.

`url` phải là link trực tiếp tới file ảnh (jpg, png, webp), lấy từ thuộc tính src/srcset hoặc og:image của trang, không phải link trang web. Trả về tối đa {{count}} ảnh, tốt nhất trước. `page` là trang chứa ảnh. Không tìm được ảnh đúng model thì trả mảng rỗng, đừng lấy đại.
