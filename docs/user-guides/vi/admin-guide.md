# Hướng dẫn quản trị: Tổ chức và Phân quyền

**Phân hệ:** Organization & Authorization Management · **Đối tượng:** Quản trị viên hệ thống (vai trò ADMIN) · **Phiên bản tài liệu:** AO4.1 · Tiếng Việt · [English](../en/admin-guide.md)

> Tài liệu hướng dẫn quản trị viên thiết lập và vận hành cơ cấu tổ chức, nhân sự, tài khoản, vai trò, phân quyền, kho được cấp và nhóm ứng viên quy trình. Mọi thao tác thực hiện trên giao diện, không cần kiến thức lập trình.
>
> Ví dụ trong tài liệu dùng **Công ty mẫu**: 10 đơn vị, 15 nhân sự, 9 vai trò nghiệp vụ. Bạn thay bằng dữ liệu của doanh nghiệp mình.

**Quy ước:**

- **Hệ thống → Người dùng** nghĩa là mở menu **Hệ thống** ở góc phải thanh tiêu đề rồi chọn **Người dùng**.
- Tên nút, tab và trường được **in đậm** đúng như trên giao diện.
- `PR.APPROVE` là mã quyền. Màn hình Vai trò & Phân quyền hiển thị cả tên và mã quyền.
- Viết tắt: **HĐ** là Hợp đồng bán; **PR** là Đề nghị mua hàng; **PO** là Đơn đặt hàng; **ĐNNK**, **PNK**, **ĐNXK**, **PXK** lần lượt là Đề nghị nhập kho, Phiếu nhập kho, Đề nghị xuất kho và Phiếu xuất kho.

![Màn hình chính với dropdown Hệ thống đang mở](../screenshots/vi/00-01-main-system-menu.png)
*Hình: Màn hình chính với dropdown Hệ thống đang mở*

---

## Mục lục

1. [Tổng quan hệ thống tổ chức và phân quyền](#1-tổng-quan-hệ-thống-tổ-chức-và-phân-quyền)
2. [Khởi tạo hệ thống và tài khoản quản trị](#2-khởi-tạo-hệ-thống-và-tài-khoản-quản-trị)
3. [Thiết lập cơ cấu tổ chức](#3-thiết-lập-cơ-cấu-tổ-chức)
4. [Thiết lập chức danh](#4-thiết-lập-chức-danh)
5. [Quản lý nhân viên và tài khoản](#5-quản-lý-nhân-viên-và-tài-khoản)
6. [Cấu hình vai trò, quyền chức năng và phạm vi dữ liệu](#6-cấu-hình-vai-trò-quyền-chức-năng-và-phạm-vi-dữ-liệu)
7. [Phân bổ nhân sự, vai trò và kho](#7-phân-bổ-nhân-sự-vai-trò-và-kho)
8. [Cấu hình quy trình và nhóm ứng viên](#8-cấu-hình-quy-trình-và-nhóm-ứng-viên)
9. [Kiểm tra quyền hiệu lực](#9-kiểm-tra-quyền-hiệu-lực)
10. [Minh họa vận hành hợp đồng bán và đề nghị mua hàng](#10-minh-họa-vận-hành-hợp-đồng-bán-và-đề-nghị-mua-hàng)
11. [Quản trị thay đổi nhân sự và tổ chức](#11-quản-trị-thay-đổi-nhân-sự-và-tổ-chức)
12. [Các lỗi cấu hình thường gặp và cách xử lý](#12-các-lỗi-cấu-hình-thường-gặp-và-cách-xử-lý)

[Phụ lục A. Bảng tra phạm vi dữ liệu](#phụ-lục-a-bảng-tra-phạm-vi-dữ-liệu) · [Phụ lục B. Cấu hình mẫu Công ty mẫu](#phụ-lục-b-cấu-hình-mẫu-công-ty-mẫu) · [Phụ lục C. Giới hạn hiện tại](#phụ-lục-c-giới-hạn-hiện-tại)

---

## 1. Tổng quan hệ thống tổ chức và phân quyền

### 1.1 Mục đích

Hệ thống trả lời ba câu hỏi mỗi khi một người dùng thao tác:

1. **Người này được làm gì?** Được xác định bởi **quyền chức năng**.
2. **Người này được làm trên dữ liệu nào?** Được xác định bởi **phạm vi dữ liệu** và **kho được cấp**.
3. **Thao tác có đúng quy tắc nghiệp vụ không?** Ví dụ: hợp đồng đã chốt thì không sửa được, và người duyệt phải là người được giao.

Thao tác chỉ thành công khi cả ba điều kiện đều đạt. Quản trị viên cũng phải tuân theo quy tắc nghiệp vụ như mọi người dùng khác.

### 1.2 Các thành phần và vai trò của từng thành phần

| Thành phần | Trả lời câu hỏi | Có cấp quyền không? | Nơi cấu hình |
|---|---|---|---|
| **Cơ cấu tổ chức** (đơn vị) | Nhân sự thuộc bộ phận nào? Chứng từ thuộc bộ phận nào? | **Không.** Chỉ có tác dụng qua phạm vi *Đơn vị tham gia* và *Đơn vị và cấp dưới*. | Hệ thống → Cơ cấu tổ chức |
| **Chức danh** | Nhân sự giữ chức danh gì trong đơn vị? | **Không.** Chỉ mang tính mô tả. | Hệ thống → Chức danh |
| **Trưởng đơn vị**, **Quản lý trực tiếp** | Ai đứng đầu đơn vị, ai quản lý ai? | **Không.** Chỉ để tra cứu. | Cơ cấu tổ chức; tab **Tổ chức** của Người dùng |
| **Vai trò** | Nhóm quyền theo công việc, ví dụ Sales hay Thủ kho. | **Có.** Đây là nguồn quyền duy nhất. | Hệ thống → Vai trò & Phân quyền |
| **Quyền chức năng** | Được xem, tạo, duyệt hoặc tiếp nhận loại chứng từ nào? | Được gán vào vai trò. | Tab **Phân quyền** của Vai trò |
| **Phạm vi dữ liệu** | Trong loại chứng từ đó, được xem hoặc thao tác trên những chứng từ nào? | Đi kèm từng quyền trong vai trò. | Tab **Phân quyền** của Vai trò |
| **Kho được cấp** | Được làm việc với chứng từ và tồn kho của kho nào? | **Không.** Chỉ giới hạn dữ liệu kho. | Tab **Kho** của Người dùng |
| **Nhóm ứng viên** | Ai được chọn làm Sales/PM phụ trách HĐ, người duyệt PR, người tiếp nhận PR? | **Không.** Chỉ xác định danh sách người được chọn. | Hệ thống → Cấu hình quy trình |

> ⚠️ **Ba hiểu lầm thường gặp:**
>
> - Trưởng đơn vị **không** tự động xem được dữ liệu của đơn vị. Muốn xem, người đó cần một vai trò có phạm vi *Đơn vị và cấp dưới*.
> - Kho được cấp **không** cho phép thao tác kho. Người dùng vẫn cần vai trò có quyền như `GR.CREATE`.
> - Thêm người vào nhóm ứng viên **không** cấp quyền duyệt. Người đó vẫn phải có quyền nghiệp vụ bắt buộc của nhóm.

### 1.3 Quyền được tổng hợp như thế nào

- Một người dùng có thể giữ nhiều vai trò. Quyền hiệu lực là **hợp** quyền của mọi vai trò **đang hoạt động** mà người dùng giữ.
- Không có quyền cấp trực tiếp cho cá nhân, không có quyền kế thừa và không có quyền "cấm". Muốn bớt quyền, bạn phải gỡ vai trò hoặc sửa vai trò.
- Nếu cùng một quyền có nhiều phạm vi dữ liệu, chứng từ **chỉ cần khớp một trong các phạm vi**.
- Hệ thống không có quyền xem ngầm. Người tạo hoặc người được giao một chứng từ vẫn cần quyền xem (`X.VIEW`) với phạm vi phù hợp mới mở được chứng từ đó.

![Sơ đồ: thành phần cấp quyền, thành phần giới hạn dữ liệu và nhóm ứng viên chọn người xử lý](../screenshots/vi/01-01-concept.svg)
*Hình: Sơ đồ: thành phần cấp quyền, thành phần giới hạn dữ liệu và nhóm ứng viên chọn người xử lý*

### 1.4 Vai trò hệ thống ADMIN

- **ADMIN** là vai trò hệ thống duy nhất được quản trị hệ thống. ADMIN luôn có toàn bộ quyền và không chỉnh sửa được.
- Các quyền quản trị như quản lý người dùng, vai trò, cơ cấu tổ chức, cấu hình quy trình và cấu hình hồ sơ hiển thị nhãn **Chỉ dành cho vai trò hệ thống ADMIN**. Các quyền này không gán được cho vai trò nghiệp vụ.
- Hệ thống luôn giữ ít nhất một quản trị viên hoạt động.

**Giới hạn tự quản trị của ADMIN.** Để tránh quản trị viên tự khóa mình hoặc tự nâng quyền, hệ thống phân biệt ba nhóm thao tác trên chính tài khoản của ADMIN:

| Nhóm thao tác | ADMIN tự thực hiện được? | Ghi chú |
|---|---|---|
| Đổi mật khẩu, cập nhật email và số điện thoại | **Có** | Như mọi người dùng, qua menu **Tài khoản** (**Đổi mật khẩu**, **Hồ sơ cá nhân**). |
| Phân công tổ chức và kho được cấp của mình | **Có** | Thay đổi có hiệu lực ngay với phạm vi dữ liệu của chính ADMIN. |
| Gán/gỡ vai trò, thao tác tài khoản (vô hiệu hóa, đặt lại mật khẩu…), ngừng làm việc của chính mình | **Không** | Nếu doanh nghiệp có quản trị viên khác đủ quyền, nhờ người đó thực hiện. |

---

## 2. Khởi tạo hệ thống và tài khoản quản trị

### 2.1 Điều kiện ban đầu

Sau khi triển khai, hệ thống có:

- một tài khoản quản trị (`admin`);
- vai trò **ADMIN** và một số vai trò mẫu;
- kho mẫu và đơn vị tính mẫu;
- chưa có đơn vị tổ chức và chưa có chứng từ;
- năm nhóm ứng viên quy trình chưa có thành viên.

> ℹ️ Vai trò mẫu chỉ để tham khảo. Nên tạo vai trò theo đúng ma trận phân quyền của doanh nghiệp (mục 6), rồi chuyển các vai trò mẫu không dùng sang **Ngừng hoạt động** để tránh chọn nhầm.

### 2.2 Đăng nhập lần đầu

1. Đăng nhập bằng tài khoản quản trị do bộ phận triển khai cung cấp.
2. Hệ thống yêu cầu **Đổi mật khẩu để tiếp tục**. Nhập mật khẩu mới tối thiểu 12 ký tự. Có thể dùng cụm từ dài; không bắt buộc ký tự đặc biệt.
3. Sau khi đổi mật khẩu, mọi phiên đăng nhập kết thúc. Đăng nhập lại bằng mật khẩu mới.

**Kết quả mong đợi:** thanh tiêu đề có **Danh mục**, **Hệ thống**, **Ngôn ngữ**, **Thông báo** và **Tài khoản**. Thanh bên trái có các phân hệ vận hành **Bán hàng**, **Mua hàng** và **Kho vận**. Nút **Thu gọn menu** ở cuối thanh bên chỉ giữ lại icon (rê chuột để xem tên chức năng); trình duyệt ghi nhớ lựa chọn này cho các lần mở sau.


### 2.3 Chính sách tài khoản cần biết

| Quy tắc | Ý nghĩa với quản trị viên |
|---|---|
| Mật khẩu tối thiểu 12 ký tự | Áp dụng cho mật khẩu khởi tạo, mật khẩu tạm và mật khẩu mới. |
| Bắt buộc đổi mật khẩu | Áp dụng khi đăng nhập lần đầu và sau khi quản trị viên **Đặt lại mật khẩu**. |
| Sai mật khẩu 5 lần liên tiếp | Tài khoản bị **Khóa tạm thời** 15 phút. Quản trị viên có thể **Mở khóa** sớm. |
| Đổi hoặc đặt lại mật khẩu, vô hiệu hóa tài khoản | Mọi phiên đăng nhập của người dùng kết thúc. |

### 2.4 Trình tự thiết lập khuyến nghị

Thực hiện theo thứ tự sau, vì mỗi bước dùng dữ liệu của bước trước:

| # | Bước | Mục | Lý do thứ tự |
|---|---|---|---|
| 1 | Danh mục nền: **Đơn vị tính**, **Kho** | (Danh mục) | Kho phải có trước khi cấp kho cho người dùng. |
| 2 | **Cơ cấu tổ chức** | 3 | Nhân sự cần đơn vị để phân công. |
| 3 | **Chức danh** | 4 | Mỗi phân công tổ chức cần chức danh. |
| 4 | **Vai trò & Phân quyền** | 6 | Vai trò phải có trước khi gán cho người dùng. |
| 5 | **Người dùng**: nhân sự, tài khoản, đơn vị, vai trò, kho | 5, 7 | |
| 6 | **Trưởng đơn vị** | 7.4 | Trưởng đơn vị phải là nhân sự đang thuộc đơn vị đó. |
| 7 | Kiểm tra **Quyền hiệu lực** | 9 | Phát hiện sai sót trước khi mở quy trình. |
| 8 | **Cấu hình quy trình** (nhóm ứng viên) | 8 | Ứng viên chỉ đủ điều kiện khi đã có quyền. |
| 9 | Kiểm tra vận hành bằng HĐ/PR mẫu | 10 | |

---

## 3. Thiết lập cơ cấu tổ chức

### 3.1 Mục đích

Cơ cấu tổ chức mô tả các đơn vị của doanh nghiệp dưới dạng cây. Cây tổ chức dùng để:

- phân công nhân sự vào đơn vị;
- xác định **đơn vị chịu trách nhiệm** của HĐ và PR;
- tính phạm vi *Đơn vị tham gia* và *Đơn vị và cấp dưới*.

**Đơn vị chịu trách nhiệm được xác định khi tạo chứng từ:**

| Tình huống của người tạo | Đơn vị chịu trách nhiệm |
|---|---|
| Thuộc một đơn vị | Đơn vị đó (hiển thị chỉ đọc trên form). |
| Thuộc nhiều đơn vị | Mặc định là **đơn vị chính**. Người tạo có thể chọn đơn vị khác đang tham gia ở trường **Đơn vị chịu trách nhiệm**. |
| Không có phân công tổ chức | *Chưa có đơn vị*. Chứng từ này không khớp phạm vi *Đơn vị tham gia* / *Đơn vị và cấp dưới* của bất kỳ ai. |

> ℹ️ Đơn vị chịu trách nhiệm cố định sau khi tạo: không sửa được, không đổi khi người tạo chuyển đơn vị, và PR không kế thừa đơn vị của HĐ nguồn. Vì vậy, hãy phân công tổ chức cho nhân sự **trước** khi họ bắt đầu lập chứng từ.

### 3.2 Cách thiết kế cây

- Thiết kế cây theo **cấp quản lý dữ liệu** thực tế, không cần theo đúng sơ đồ hành chính. Nếu trưởng phòng cần xem dữ liệu của các nhóm, hãy đặt các nhóm làm đơn vị con của phòng.
- Đơn vị kho, ví dụ KHO-A, chỉ để phân công nhân sự kho. **Quyền theo kho đi qua Kho được cấp**, không đi qua đơn vị.

Cây tổ chức của Công ty mẫu:

```
CTY    Công ty mẫu
├── BGD    Ban Giám đốc
├── KD     Phòng Kinh doanh
│   ├── KD-T1  Team Sales 1
│   └── KD-T2  Team Sales 2
├── DA     Phòng Dự án
├── MH     Phòng Mua hàng
└── KHO    Khối Kho
    ├── KHO-A  Kho A (HCM)
    └── KHO-B  Kho B (HN)
```

### 3.3 Thao tác: tạo đơn vị

1. Mở **Hệ thống → Cơ cấu tổ chức**.
2. Tạo đơn vị gốc: bấm **Thêm đơn vị**, nhập **Mã đơn vị** `CTY`, **Tên đơn vị** `Công ty mẫu`, để **Đơn vị cha** là *— Đơn vị gốc —*, rồi bấm Lưu.
3. Tạo đơn vị con: di chuột vào đơn vị cha trên cây và bấm nút ⊕ **Thêm đơn vị con vào {mã}**, hoặc chọn đơn vị cha rồi bấm **Thêm đơn vị con** ở đầu trang chi tiết. Popup **Thêm đơn vị con** đã điền sẵn đơn vị cha.
4. Lặp lại theo thứ tự **cha trước, con sau**.

**Kết quả mong đợi:**

- Cây hiển thị đúng ba cấp.
- Mỗi đơn vị có dòng phụ dạng "Cấp N · X đơn vị con · Y nhân sự".
- **Trưởng đơn vị** hiển thị *Chưa chỉ định*. Trưởng đơn vị được chọn sau khi đơn vị có nhân sự (mục 7.4).

![Cây Cơ cấu tổ chức và tab Thông tin chung của Phòng Kinh doanh](../screenshots/vi/03-01-org-tree.png)
*Hình: Cây Cơ cấu tổ chức và tab Thông tin chung của Phòng Kinh doanh*

![Popup Thêm đơn vị con với đơn vị cha điền sẵn](../screenshots/vi/03-02-add-child-unit.png)
*Hình: Popup Thêm đơn vị con với đơn vị cha điền sẵn*

### 3.4 Ràng buộc khi chỉnh sửa và ngừng hoạt động

| Thao tác | Ràng buộc | Ảnh hưởng |
|---|---|---|
| **Chuyển đơn vị cha** | Toàn bộ đơn vị con đi cùng. Hệ thống hiện popup **Xác nhận chuyển đơn vị cha** với vị trí trước/sau và số phân công nhân sự bị ảnh hưởng. | Phạm vi *Đơn vị và cấp dưới* của người ở đơn vị cấp trên cũ và mới thay đổi. Họ có thể mất hoặc có thêm quyền xem chứng từ của nhánh vừa chuyển. |
| **Ngừng hoạt động** | Không ngừng được nếu còn đơn vị con đang hoạt động hoặc còn nhân sự đang phân công. | Đơn vị vẫn hiển thị trên cây nhưng không chọn được làm đơn vị cha. |
| **Kích hoạt** | Đơn vị cha phải đang hoạt động. | |

![Popup Xác nhận chuyển đơn vị cha (tình huống minh họa, chưa lưu)](../screenshots/vi/03-03-move-parent-confirm.png)
*Hình: Popup Xác nhận chuyển đơn vị cha (tình huống minh họa, chưa lưu)*

Mọi thay đổi đơn vị được ghi ở tab **Lịch sử** của đơn vị.

---

## 4. Thiết lập chức danh

### 4.1 Mục đích

Chức danh mô tả vị trí của nhân sự trong một đơn vị, ví dụ Trưởng phòng hay Thủ kho. Mỗi phân công tổ chức gồm **đơn vị** và **chức danh**.

> ⚠️ Chức danh **không cấp quyền**. Hai người cùng chức danh "Trưởng phòng" có thể có quyền khác nhau tùy vai trò được gán.

### 4.2 Thao tác

1. Mở **Hệ thống → Chức danh** và bấm **Thêm chức danh**.
2. Nhập **Mã chức danh** (tối đa 50 ký tự: chữ, số, gạch dưới, gạch ngang hoặc dấu chấm) và **Tên chức danh**.

Chức danh của Công ty mẫu: Quản trị hệ thống, Giám đốc vận hành, Trưởng phòng, Nhân viên kinh doanh, Quản lý dự án, Nhân viên mua hàng, Thủ kho, Nhân viên kho.

> 💡 Nên dùng chức danh chung như "Trưởng phòng" cho mọi phòng, vì đơn vị đã cho biết là phòng nào. Như vậy danh mục chức danh gọn và dễ duy trì.

### 4.3 Ngừng hoạt động

Chức danh ngừng hoạt động không còn được chọn khi phân công nhân sự. Hệ thống **không cho ngừng** chức danh đang được nhân sự hoạt động sử dụng. Lịch sử phân công đã kết thúc được giữ nguyên.

![Danh sách Chức danh và popup Thêm chức danh](../screenshots/vi/04-01-job-titles.png)
*Hình: Danh sách Chức danh và popup Thêm chức danh*

---

## 5. Quản lý nhân viên và tài khoản

### 5.1 Nhân sự và tài khoản là hai khái niệm riêng

| Khái niệm | Trạng thái | Ý nghĩa |
|---|---|---|
| **Nhân sự** | Đang làm việc / Ngừng làm việc | Người trong tổ chức. Nhân sự có thể thuộc đơn vị, làm trưởng đơn vị hoặc quản lý trực tiếp mà **không cần tài khoản**. |
| **Tài khoản** | Hoạt động / Vô hiệu hóa / Khóa tạm thời / Không có | Quyền đăng nhập. Chỉ tài khoản hoạt động mới có quyền hiệu lực. |

Ví dụ: một giám đốc không dùng hệ thống vẫn có thể là nhân sự để làm trưởng đơn vị mà không cần cấp tài khoản.

### 5.2 Thêm người dùng

1. Mở **Hệ thống → Người dùng** và bấm **Thêm người dùng**.
2. Tab **Thông tin chung**: nhập **Mã nhân viên** (không đổi được sau khi tạo), **Họ tên**, **Email** và **Số điện thoại**.
3. Nếu người này cần đăng nhập, mở tab **Tài khoản**, chọn **Tạo tài khoản đăng nhập cùng nhân sự**, rồi nhập **Tên đăng nhập** (không phân biệt hoa thường, không đổi được sau khi cấp) và **Mật khẩu khởi tạo** (tối thiểu 12 ký tự).
4. Nhập tiếp các tab **Tổ chức**, **Vai trò** và **Kho** (mục 7), rồi bấm **Lưu**.

**Kết quả mong đợi:** hệ thống mở trang chi tiết người dùng. Tài khoản ở trạng thái **Hoạt động** kèm nhãn **Phải đổi mật khẩu**.

> 🔒 Gửi mật khẩu khởi tạo cho người dùng qua kênh riêng. Không ghi mật khẩu vào email nhóm hay tài liệu chung.

![Thêm người dùng: tab Tài khoản với tùy chọn tạo tài khoản đăng nhập (tình huống minh họa, chưa lưu)](../screenshots/vi/05-01-add-user.png)
*Hình: Thêm người dùng: tab Tài khoản với tùy chọn tạo tài khoản đăng nhập (tình huống minh họa, chưa lưu)*

![Danh sách Người dùng](../screenshots/vi/05-02-users-list.png)
*Hình: Danh sách Người dùng*

### 5.3 Thao tác tài khoản

Các thao tác tài khoản nằm ở tab **Tài khoản**, ở chế độ xem (không phải chế độ chỉnh sửa). Mỗi thao tác đều có popup xác nhận.

| Thao tác | Khi nào dùng | Hiệu ứng |
|---|---|---|
| **Cấp tài khoản** | Nhân sự chưa có tài khoản nay cần đăng nhập. | Tài khoản hoạt động ngay với mật khẩu khởi tạo. Người dùng phải đổi mật khẩu khi đăng nhập lần đầu. |
| **Đặt lại mật khẩu** | Người dùng quên mật khẩu. Quản trị viên nhập **Mật khẩu tạm** (tối thiểu 12 ký tự) trong popup. | Mọi phiên đăng nhập kết thúc và tài khoản được mở khóa. Người dùng phải đổi mật khẩu tạm khi đăng nhập lần tiếp theo. |
| **Vô hiệu hóa tài khoản** | Tạm dừng quyền truy cập. | Người dùng không đăng nhập được và mọi phiên kết thúc. Vai trò, tổ chức và kho được cấp **giữ nguyên**. |
| **Kích hoạt tài khoản** | Mở lại tài khoản đã vô hiệu hóa. | Người dùng đăng nhập lại được bằng mật khẩu hiện có. Phiên cũ không có hiệu lực trở lại. |
| **Mở khóa** | Tài khoản bị khóa do sai mật khẩu nhiều lần. | Gỡ khóa tạm thời. Người dùng đăng nhập lại được ngay. |

![Popup Xác nhận đặt lại mật khẩu (tình huống minh họa, chưa lưu)](../screenshots/vi/05-03-reset-password-confirm.png)
*Hình: Popup Xác nhận đặt lại mật khẩu (tình huống minh họa, chưa lưu)*

### 5.4 Ngừng làm việc và kích hoạt lại nhân sự

- **Ngừng làm việc**: tài khoản bị vô hiệu hóa, mọi phiên kết thúc và nhân sự không còn quyền hiệu lực. Đơn vị, chức danh, vai trò và kho được cấp giữ nguyên để tra cứu.
  - **Điều kiện:** nhân sự không còn là trưởng đơn vị hay quản lý trực tiếp của người khác. Nếu còn, phải đổi các quan hệ đó trước.
- **Kích hoạt lại nhân sự**: nhân sự trở lại trạng thái đang làm việc. Tài khoản **không tự kích hoạt**; bạn phải bấm **Kích hoạt tài khoản** riêng.
  - **Điều kiện:** đơn vị, chức danh và quản lý trực tiếp hiện tại phải đang hoạt động.

### 5.5 Hồ sơ cá nhân của người dùng

Mỗi người dùng tự xem **Hồ sơ cá nhân** từ menu **Tài khoản**. Hồ sơ có ba tab: Thông tin chung, Tổ chức, Vai trò & Kho. Người dùng chỉ tự sửa được **email** và **số điện thoại**. Các thông tin khác do quản trị viên quản lý.

---

## 6. Cấu hình vai trò, quyền chức năng và phạm vi dữ liệu

Đây là phần quan trọng nhất của cấu hình phân quyền.

### 6.1 Nguyên tắc thiết kế vai trò

- **Thiết kế vai trò theo trách nhiệm công việc**, ví dụ Sales, Trưởng phòng Kinh doanh hay Thủ kho. Không tạo vai trò riêng cho từng người.
- **Cấp vai trò theo trách nhiệm thực tế của người dùng.** Người kiêm nhiệm nhiều trách nhiệm có thể giữ nhiều vai trò; quyền hiệu lực là hợp các vai trò. Trước khi gán thêm, kiểm tra quyền hợp lại không vượt quá trách nhiệm của người đó.
- **Không tách vai trò theo kho hay theo phòng.** Kho được phân biệt bằng Kho được cấp. Phòng được phân biệt bằng phân công tổ chức kết hợp phạm vi *Đơn vị tham gia* hoặc *Đơn vị và cấp dưới*.
- **Quyền tối thiểu.** Chỉ cấp quyền và phạm vi mà công việc cần. Không cấp *Toàn bộ dữ liệu* khi *Đơn vị và cấp dưới* hoặc *Do mình phụ trách* đã đủ.
- Muốn có quyền thao tác trên một chứng từ, vai trò cũng cần **quyền xem** chứng từ đó.

### 6.2 Quyền chức năng

Quyền được nhóm theo module: Danh mục, Hồ sơ chứng từ, Hợp đồng bán, Đề nghị mua hàng, Đơn đặt hàng, Nhập kho, Xuất kho, Tồn kho và Quản trị hệ thống. Mỗi quyền có dạng **Đối tượng.Hành động**:

| Hành động | Ý nghĩa | Ví dụ |
|---|---|---|
| `VIEW` | Xem danh sách và chi tiết | `PR.VIEW` |
| `CREATE` | Tạo, chỉnh sửa và gửi chứng từ của mình | `SALES_CONTRACT.CREATE` |
| `APPROVE` | Duyệt hoặc từ chối | `PR.APPROVE`, `GI.APPROVE` |
| `RECEIVE` | Tiếp nhận PR | `PR.RECEIVE` |
| `ASSIGN_PM` | Phân công PM phụ trách HĐ | `SALES_CONTRACT.ASSIGN_PM` |
| `REASSIGN` | Phân công lại công việc PR đang chờ | `PR.REASSIGN` |
| `DOSSIER_MANAGE` | Quản lý hồ sơ chứng từ của PR | `PR.DOSSIER_MANAGE` |
| `DECLARE_DETAILS`, `COMPLETE` | Khai báo chi tiết PNK, xác nhận hoàn thành xuất | `GR.DECLARE_DETAILS`, `GIR.COMPLETE` |

### 6.3 Phạm vi dữ liệu

Phạm vi dữ liệu trả lời câu hỏi: **trong loại chứng từ này, người dùng được tác động lên những chứng từ nào?**

> ℹ️ Hiện tại phạm vi dữ liệu chỉ áp dụng cho **Hợp đồng bán** và **Đề nghị mua hàng**. Các quyền khác hiển thị *Không yêu cầu phạm vi dữ liệu*. Chứng từ kho được giới hạn bằng **Kho được cấp** (mục 7.3).

| Phạm vi (tên trên giao diện) | Chứng từ khớp khi… |
|---|---|
| **Toàn bộ dữ liệu** | Mọi chứng từ. Khi chọn phạm vi này, các phạm vi khác bị bỏ. |
| **Do mình tạo** | Người dùng là người tạo chứng từ. |
| **Do mình phụ trách** | Người dùng là Sales hoặc PM phụ trách HĐ. Với PR, xét Sales hoặc PM phụ trách HĐ nguồn. |
| **Được giao xử lý** | PR đã được phân công cho người dùng, kể cả phân công trong lịch sử theo quy tắc PR. |
| **Đơn vị tham gia** | Đơn vị chịu trách nhiệm của chứng từ là đơn vị người dùng đang được phân công. |
| **Đơn vị và cấp dưới** | Đơn vị chịu trách nhiệm là đơn vị người dùng đang được phân công hoặc đơn vị cấp dưới của đơn vị đó. |

Mỗi quyền chỉ hiển thị những phạm vi mà quyền đó hỗ trợ. Ví dụ, `PR.CREATE` không có *Toàn bộ dữ liệu* và *Được giao xử lý*.

**Cách chọn phạm vi theo vị trí công việc:**

| Vị trí | Cần thấy | Phạm vi gợi ý |
|---|---|---|
| Nhân viên thực hiện (Sales, PM) | Chứng từ mình tạo hoặc phụ trách | Do mình tạo + Do mình phụ trách |
| Người duyệt | Chứng từ được giao duyệt | Được giao xử lý |
| Trưởng phòng | Toàn bộ chứng từ của phòng và các nhóm trực thuộc | Đơn vị và cấp dưới (kết hợp *Được giao xử lý* nếu còn duyệt) |
| Bộ phận dịch vụ chung (Mua hàng) | Mọi PR để tiếp nhận | Toàn bộ dữ liệu (xem) + Được giao xử lý (tiếp nhận) |

### 6.4 Thao tác: tạo vai trò

1. Mở **Hệ thống → Vai trò & Phân quyền** và bấm **Thêm vai trò**. Có thể bấm **Sao chép** từ vai trò có sẵn để tạo nhanh vai trò tương tự.
2. Tab **Thông tin chung**: nhập **Mã vai trò** (chữ in hoa, số và `_`, dài 2–50 ký tự, không đổi được sau khi tạo), **Tên vai trò** và **Mô tả**.
3. Tab **Phân quyền**:
   - Tìm theo **Tên hoặc mã quyền**, hoặc mở từng module.
   - Chọn quyền cần cấp.
   - Với quyền có phạm vi, chọn một hoặc nhiều phạm vi trong **Chọn phạm vi dữ liệu**.
   - Dùng bộ lọc **Thiếu phạm vi dữ liệu** hoặc nút **Đến quyền thiếu phạm vi** để rà soát trước khi lưu.
4. Bấm **Lưu vai trò**. Popup **Xác nhận lưu vai trò** tóm tắt các quyền được cấp thêm, quyền bị thu hồi, quyền đổi phạm vi và số thành viên bị ảnh hưởng.

**Ví dụ: vai trò Trưởng phòng Kinh doanh (`R_SALES_HEAD`)**

| Quyền | Phạm vi | Lý do |
|---|---|---|
| `SALES_CONTRACT.VIEW` | Đơn vị và cấp dưới | Xem HĐ của Team Sales 1 và 2 |
| `PR.VIEW` | Được giao xử lý + Đơn vị và cấp dưới | Xem PR được giao duyệt và PR của phòng |
| `PR.APPROVE` | Được giao xử lý | Chỉ duyệt PR được giao cho mình |
| `CUSTOMER.VIEW`, `PRODUCT.VIEW`, `WAREHOUSE.VIEW` | (không yêu cầu) | Tra cứu danh mục |
| `GIR.VIEW`, `GIR.APPROVE` | (không yêu cầu, giới hạn bởi kho) | Duyệt ĐNXK |

**Kết quả mong đợi:**

- Quyền có phạm vi **không lưu được** khi chưa chọn phạm vi.
- Quyền quản trị hiển thị nhãn **Chỉ dành cho vai trò hệ thống ADMIN** và không chọn được.

![Tab Phân quyền của vai trò Trưởng phòng Kinh doanh](../screenshots/vi/06-01-role-permissions.png)
*Hình: Tab Phân quyền của vai trò Trưởng phòng Kinh doanh*

![Quyền vừa chọn nhưng chưa chọn phạm vi dữ liệu (tình huống minh họa, chưa lưu)](../screenshots/vi/06-02-missing-scope.png)
*Hình: Quyền vừa chọn nhưng chưa chọn phạm vi dữ liệu (tình huống minh họa, chưa lưu)*

![Popup Xác nhận lưu vai trò (tình huống minh họa, chưa lưu)](../screenshots/vi/06-03-role-save-confirm.png)
*Hình: Popup Xác nhận lưu vai trò (tình huống minh họa, chưa lưu)*

### 6.5 Gán người dùng vào vai trò

Có hai cách gán, kết quả như nhau:

- Từ vai trò: tab **Người dùng** → **Thêm người dùng** → chọn người → **Thêm vào vai trò**.
- Từ người dùng: tab **Vai trò** (mục 7.2).

Gỡ người dùng khỏi vai trò **không xóa** người dùng.

### 6.6 Ngừng hoạt động và kích hoạt vai trò

- **Ngừng hoạt động**: người dùng của vai trò mất các quyền từ vai trò này kể từ lần thao tác tiếp theo. Quyền từ các vai trò khác của họ vẫn giữ. Phân quyền và danh sách người dùng của vai trò được giữ để kích hoạt lại khi cần.
- **Kích hoạt**: các quyền có hiệu lực trở lại từ lần thao tác tiếp theo.
- Trạng thái đổi bằng nút **Ngừng hoạt động** / **Kích hoạt** ở chế độ xem.

### 6.7 Ảnh hưởng khi thay đổi vai trò

- Thay đổi có hiệu lực **từ thao tác tiếp theo** của thành viên. Người dùng không cần đăng nhập lại.
- Thu hồi quyền xem có thể làm người dùng **không mở được** chứng từ họ đang xử lý.
- Thu hồi quyền khỏi vai trò có thể làm thành viên của nhóm ứng viên trở thành **Chưa đủ điều kiện** (mục 8). Hãy kiểm tra **Cấu hình quy trình** sau khi sửa vai trò dùng trong quy trình.
- Tab **Lịch sử** của vai trò ghi lại mọi thay đổi quyền, phạm vi và thành viên.

---

## 7. Phân bổ nhân sự, vai trò và kho

Mở **Hệ thống → Người dùng**, chọn người dùng và bấm **Chỉnh sửa**. Các thay đổi trên tab **Tổ chức**, **Vai trò** và **Kho** được lưu cùng lúc. Khi lưu, popup **Xác nhận lưu người dùng** tóm tắt các thay đổi.

![Popup Xác nhận lưu người dùng (tình huống minh họa, chưa lưu)](../screenshots/vi/07-01-user-save-confirm.png)
*Hình: Popup Xác nhận lưu người dùng (tình huống minh họa, chưa lưu)*

### 7.1 Phân công tổ chức (tab Tổ chức)

- Một nhân sự có thể thuộc **nhiều đơn vị**. Mỗi phân công gồm đơn vị, chức danh và ngày bắt đầu.
- Nếu đã có phân công, nhân sự phải có đúng **một đơn vị chính**. Đơn vị còn lại hiển thị là **Kiêm nhiệm**. Đơn vị đầu tiên luôn là đơn vị chính.
- **Đơn vị chính là đơn vị chịu trách nhiệm mặc định** của HĐ/PR người đó tạo. Người thuộc nhiều đơn vị có thể chọn đơn vị tham gia khác khi tạo; người không có phân công tạo ra chứng từ *Chưa có đơn vị* (mục 3.1).
- Phạm vi *Đơn vị tham gia* và *Đơn vị và cấp dưới* xét **mọi** đơn vị đang phân công, cả đơn vị chính lẫn kiêm nhiệm.
- **Quản lý trực tiếp** được chọn theo phân công. Quản lý trực tiếp phải đang hoạt động, không tự quản lý mình và không tạo vòng lặp quản lý.

Thao tác:

1. Bấm **Thêm đơn vị**, chọn đơn vị, chức danh và quản lý trực tiếp (nếu có), rồi bấm **Áp dụng**.
2. Muốn đổi đơn vị chính, mở phân công của đơn vị mới và đánh dấu đơn vị chính. Đơn vị chính cũ tự chuyển thành kiêm nhiệm.
3. Muốn rời đơn vị, chọn **Kết thúc phân công**. Lịch sử phân công được giữ.

![Tab Tổ chức của Trưởng phòng Kinh doanh](../screenshots/vi/07-02-user-org-tab.png)
*Hình: Tab Tổ chức của Trưởng phòng Kinh doanh*

Ngoài ra, có thể thêm nhân sự trực tiếp từ đơn vị: **Cơ cấu tổ chức** → chọn đơn vị → tab **Nhân sự** → **Thêm nhân sự**.

### 7.2 Gán vai trò (tab Vai trò)

- Người dùng phải **có tài khoản đăng nhập** trước khi được gán vai trò.
- Quyền của người dùng là hợp quyền của các vai trò đang hoạt động.
- Gán vai trò theo trách nhiệm thực tế (mục 6.1). Ví dụ: một trưởng phòng vừa duyệt PR vừa trực tiếp lập HĐ có thể giữ cả vai trò Trưởng phòng Kinh doanh và Sales. Khi trách nhiệm kết thúc, gỡ vai trò tương ứng.

### 7.3 Cấp kho (tab Kho)

**Kho được cấp** giới hạn dữ liệu kho mà người dùng làm việc:

- chỉ tạo, duyệt hoặc xử lý ĐNNK, PNK, ĐNXK, PXK trong kho được cấp;
- danh sách chứng từ kho và tồn kho chỉ gồm kho được cấp;
- danh sách chọn người duyệt chứng từ kho chỉ gồm người có quyền duyệt **và** được cấp kho của chứng từ.

> ⚠️ Kho được cấp không cấp quyền. Thủ kho được cấp kho HCM nhưng không có `GR.APPROVE` thì vẫn không duyệt được PNK.

**Ví dụ Công ty mẫu:**

| Người dùng | Kho được cấp | Lý do |
|---|---|---|
| Thủ kho A, NV kho A | HCM | Chỉ làm việc tại Kho A |
| Thủ kho B, NV kho B | HN | Chỉ làm việc tại Kho B |
| Sales, PM | HCM, HN | Lập ĐNXK cho cả hai kho |
| TP KD, TP DA | HCM, HN | Duyệt ĐNXK cho cả hai kho |
| COO | HCM, HN | Duyệt PXK, xem tồn kho cả hai kho |
| Admin | (không cấp trong cấu hình mẫu) | Admin không xử lý chứng từ kho trong mẫu. Nếu được cấp kho, admin sẽ có trong danh sách chọn người duyệt chứng từ của kho đó (mục 12, lỗi 8). |

![Tab Kho của Thủ kho A](../screenshots/vi/07-03-user-warehouse-tab.png)
*Hình: Tab Kho của Thủ kho A*

### 7.4 Chỉ định trưởng đơn vị

Thực hiện **sau** khi đã phân công nhân sự:

1. **Hệ thống → Cơ cấu tổ chức** → chọn đơn vị → tab **Thông tin chung** → **Chỉnh sửa**.
2. Chọn **Trưởng đơn vị** trong danh sách nhân sự đang thuộc đơn vị.

Trưởng đơn vị của Công ty mẫu: BGD → coo; KD → tp.kd; DA → tp.da; MH → tp.mh; KHO-A → tk.a; KHO-B → tk.b. Các đơn vị CTY, KD-T1, KD-T2 và KHO để trống. Trưởng đơn vị không bắt buộc; không cần thêm phân công kiêm nhiệm chỉ để chỉ định trưởng đơn vị.

**Kết quả mong đợi:**

- Chọn người không thuộc đơn vị bị từ chối.
- Quyền hiệu lực của người được chọn **không thay đổi**.

---

## 8. Cấu hình quy trình và nhóm ứng viên

### 8.1 Mục đích

**Nhóm ứng viên** xác định **ai được chọn** cho một bước nghiệp vụ của HĐ và PR. Hệ thống có năm nhóm cố định:

| Nhóm | Dùng khi | Quyền nghiệp vụ bắt buộc |
|---|---|---|
| **Sales phụ trách hợp đồng** | Chọn Sales phụ trách trên HĐ | Tạo và cập nhật hợp đồng bán (`SALES_CONTRACT.CREATE`) |
| **PM phụ trách hợp đồng** | Chọn PM phụ trách trên HĐ | Tạo đề nghị mua hàng (`PR.CREATE`) |
| **Duyệt PR luồng Sales** | Chọn người duyệt PR do Sales lập | Phê duyệt đề nghị mua hàng (`PR.APPROVE`) |
| **Duyệt PR luồng PM** | Chọn người duyệt PR do PM lập | Phê duyệt đề nghị mua hàng (`PR.APPROVE`) |
| **Tiếp nhận PR** | Chọn người tiếp nhận PR (chung cho cả hai luồng) | Tiếp nhận đề nghị mua hàng (`PR.RECEIVE`) |

PO, ĐNNK, PNK, ĐNXK và PXK **không** dùng nhóm ứng viên. Với các chứng từ này, người tạo chọn người duyệt trong danh sách người có quyền duyệt (và được cấp kho, với chứng từ kho).

### 8.2 Thành viên và điều kiện

- Thành viên có thể là **Vai trò** (mọi người dùng của vai trò) hoặc từng **Người dùng**. Ứng viên là hợp của hai nguồn.
- Ứng viên **Đủ điều kiện** khi: tài khoản hoạt động, nhân sự đang làm việc, vai trò nguồn đang hoạt động và **có quyền nghiệp vụ bắt buộc**. Quyền này có thể đến từ bất kỳ vai trò nào của người đó.
- Nếu thiếu một điều kiện, ứng viên hiển thị **Chưa đủ điều kiện** kèm lý do: *Vai trò đã ngừng hoạt động*, *Chưa có tài khoản*, *Nhân sự đã ngừng hoạt động*, *Tài khoản đã ngừng hoạt động* hoặc *Thiếu quyền nghiệp vụ*.
- Cấu hình thành viên **không cấp quyền** và **không phân công lại** chứng từ đang xử lý.

**Đủ điều kiện ở cấp nhóm khác với đủ điều kiện trên một chứng từ cụ thể.** Danh sách **Ứng viên đủ điều kiện** tại Cấu hình quy trình chỉ xét các điều kiện chung ở trên. Khi chọn người trên một HĐ hoặc PR, hệ thống kiểm thêm theo chứng từ đó, nên danh sách chọn có thể **ít hơn**:

| Bước | Kiểm thêm trên chứng từ |
|---|---|
| Sales/PM phụ trách HĐ | Người được chọn phải có phạm vi phù hợp với HĐ sau khi phân công (ví dụ PM cần quyền xem HĐ đó và có phạm vi cho `PR.CREATE`, `PR.VIEW`). Sales được kiểm lại khi chốt HĐ. |
| Người phê duyệt, người tiếp nhận PR | Không gồm người lập PR. Quyền duyệt/tiếp nhận được kiểm **lại khi xử lý**: người đã được chọn nhưng sau đó mất điều kiện sẽ không xử lý được. |

Vì vậy, khi người dùng báo "không có tên trong danh sách chọn" dù đủ điều kiện ở cấp nhóm, hãy kiểm tra phạm vi dữ liệu của người đó đối với chứng từ cụ thể (mục 9).

> 💡 Nên thêm thành viên theo **Vai trò**. Khi có Sales mới, bạn chỉ cần gán vai trò Sales; người đó tự trở thành ứng viên mà không phải sửa cấu hình quy trình.

### 8.3 Thao tác

1. Mở **Hệ thống → Cấu hình quy trình** và chọn loại chứng từ **Hợp đồng bán** hoặc **Đề nghị mua hàng**. Danh sách còn có Đơn đặt hàng và các chứng từ kho, nhưng các loại này chỉ có mô tả quy trình, không có nhóm ứng viên.
2. Bên phải có sơ đồ luồng xử lý và bảng **Các bước xử lý** với các cột Bước xử lý, Thành viên đã cấu hình, Ứng viên đủ điều kiện và Thao tác.
3. Bấm **Chỉnh sửa** ở bước cần cấu hình. Trong popup **Cấu hình nhóm ứng viên**, dùng **Thêm vai trò** hoặc **Thêm người dùng**.
4. Bấm **Lưu**. Popup **Xác nhận lưu cấu hình** liệt kê các thành viên được thêm và bị gỡ. Nếu sau khi lưu nhóm không còn ai đủ điều kiện, hệ thống cảnh báo.
5. Bấm link **N người** ở cột Ứng viên đủ điều kiện để kiểm tra danh sách ứng viên.

**Cấu hình Công ty mẫu:**

| Nhóm | Thành viên | Ứng viên đủ điều kiện mong đợi |
|---|---|---|
| Sales phụ trách hợp đồng | Vai trò R_SALES | sales1, sales2, sales3 |
| PM phụ trách hợp đồng | Vai trò R_PM | pm1, pm2 |
| Duyệt PR luồng Sales | Vai trò R_SALES_HEAD | tp.kd |
| Duyệt PR luồng PM | Vai trò R_PM_HEAD | tp.da |
| Tiếp nhận PR | Vai trò R_PURCHASING | nv.mh |

![Cấu hình quy trình Đề nghị mua hàng](../screenshots/vi/08-01-workflow-pr.png)
*Hình: Cấu hình quy trình Đề nghị mua hàng*

![Popup Cấu hình nhóm ứng viên](../screenshots/vi/08-02-candidate-group-editor.png)
*Hình: Popup Cấu hình nhóm ứng viên*

![Popup Ứng viên đủ điều kiện](../screenshots/vi/08-03-eligible-candidates.png)
*Hình: Popup Ứng viên đủ điều kiện*

### 8.4 Ảnh hưởng khi thay đổi

- Thay đổi chỉ áp dụng cho **lần chọn tiếp theo**. Người đã được phân công trên chứng từ giữ nguyên.
- Nếu người đã được phân công mất điều kiện, ví dụ nghỉ việc, chứng từ hiển thị cảnh báo *Người được giao không còn đủ điều kiện xử lý*. Cách xử lý nằm ở mục 11.3.
- Tab **Lịch sử** của từng bước lưu các phiên bản cấu hình.

---

## 9. Kiểm tra quyền hiệu lực

### 9.1 Mục đích

Tab **Quyền hiệu lực** của người dùng tổng hợp quyền **thực sự có tác dụng** từ mọi vai trò đang hoạt động, kèm phạm vi dữ liệu, đơn vị trong phạm vi và kho được cấp. Hãy dùng tab này để kiểm tra cấu hình sau khi thiết lập hoặc thay đổi, và khi người dùng báo "không thấy" hoặc "không làm được".

### 9.2 Cách đọc

1. **Hệ thống → Người dùng** → chọn người dùng → tab **Quyền hiệu lực**.
2. Dòng tổng hợp cho biết **N quyền hiệu lực**, **N vai trò đang áp dụng** và **N quyền có nguồn cấp thiếu phạm vi**.
3. Lọc theo trạng thái:

| Trạng thái | Ý nghĩa | Cần làm |
|---|---|---|
| **Không yêu cầu phạm vi** | Quyền có hiệu lực, không giới hạn theo phạm vi (có thể giới hạn theo kho). | — |
| **Có phạm vi hợp lệ** | Quyền có hiệu lực với phạm vi đã chọn. | Đối chiếu phạm vi với thiết kế. |
| **Có nguồn thiếu phạm vi** | Quyền vẫn có hiệu lực nhờ vai trò khác, nhưng có vai trò cấp quyền này mà chưa chọn phạm vi. | Bổ sung phạm vi cho vai trò đó. |
| **Không có nguồn hợp lệ** | Mọi vai trò cấp quyền này đều thiếu phạm vi, nên quyền **không có hiệu lực**. | Bổ sung phạm vi ngay. |

4. Bấm mũi tên ở đầu dòng quyền để mở chi tiết và xem **Nguồn cấp** (vai trò nào), **Đơn vị trong phạm vi** và **Kho được cấp**.

![Tab Quyền hiệu lực của Trưởng phòng Kinh doanh](../screenshots/vi/09-01-effective-access.png)
*Hình: Tab Quyền hiệu lực của Trưởng phòng Kinh doanh*

![Chi tiết quyền PR.VIEW với các đơn vị trong phạm vi](../screenshots/vi/09-02-permission-detail.png)
*Hình: Chi tiết quyền PR.VIEW với các đơn vị trong phạm vi*

### 9.3 Danh sách kiểm tra sau thiết lập (Công ty mẫu)

| Người dùng | Cần thấy trong Quyền hiệu lực |
|---|---|
| tp.kd | `PR.VIEW` = Được giao xử lý + Đơn vị và cấp dưới; đơn vị trong phạm vi: KD, KD-T1, KD-T2 |
| tp.da | **Không** có `SALES_CONTRACT.VIEW` (xem Phụ lục C) |
| tk.a | Không có `PO.VIEW`; kho được cấp chỉ HCM |
| coo | Có `GI.APPROVE`; kho được cấp HCM, HN |
| sales1 | `SALES_CONTRACT.VIEW` = Do mình tạo + Do mình phụ trách |

### 9.4 Trường hợp không có quyền hiệu lực

Tab Quyền hiệu lực hiển thị thông báo thay vì danh sách quyền khi:

- người dùng chưa có tài khoản đăng nhập;
- tài khoản đang ngừng hoạt động.

---

## 10. Minh họa vận hành hợp đồng bán và đề nghị mua hàng

Mục này cho thấy cấu hình ở mục 3–9 tác động thế nào khi vận hành. Phạm vi minh họa dừng ở bước **tiếp nhận PR**.

### 10.1 Kịch bản Hợp đồng bán

| # | Người dùng | Thao tác | Kết quả | Cấu hình quyết định |
|---|---|---|---|---|
| 1 | sales1 | **Tạo hợp đồng** cho khách hàng KH-001. Chọn **Sales phụ trách** sales1 và **PM phụ trách** pm1, đính kèm file hợp đồng, rồi **Chốt hợp đồng**. | Thành công. Danh sách Sales chỉ có 3 Sales; danh sách PM chỉ có pm1 và pm2. | Nhóm ứng viên Sales/PM phụ trách hợp đồng; đơn vị chịu trách nhiệm = KD-T1 (đơn vị chính của sales1). |
| 2 | sales2 | Mở danh sách HĐ | **Không** thấy HĐ của bước 1 | Phạm vi Do mình tạo + Do mình phụ trách |
| 3 | sales3 | Tạo và chốt HĐ cho KH-002 | Thành công; đơn vị chịu trách nhiệm = KD-T2 | |
| 4 | tp.kd | Mở danh sách HĐ | Thấy cả hai HĐ | Phạm vi Đơn vị và cấp dưới tại KD |
| 5 | pm1 | Mở danh sách HĐ | Thấy HĐ bước 1 (là PM phụ trách); không thấy HĐ bước 3 | Phạm vi Do mình phụ trách |
| 6 | tp.da | Menu **Hợp đồng bán** | Không có quyền xem | Đúng thiết kế hiện tại (Phụ lục C) |

![Danh sách chọn Sales phụ trách trên form hợp đồng](../screenshots/vi/10-01-sc-sales-picker.png)
*Hình: Danh sách chọn Sales phụ trách trên form hợp đồng*

**Lưu ý về HĐ:**

- **Sales phụ trách** và **PM phụ trách** đều bắt buộc khi chốt HĐ (cùng với ít nhất một dòng hàng hóa và file hợp đồng). Khi lưu nháp, hai trường này có thể để trống.
- Sales phụ trách không đổi được sau khi chốt.
- PM có thể **Phân công lại PM** trên HĐ đã chốt. Người thực hiện cần `SALES_CONTRACT.ASSIGN_PM` và phải nhập lý do.
- HĐ đã chốt không sửa được và không quay lại Nháp. PR chỉ tạo được từ HĐ đã chốt.

### 10.2 Kịch bản Đề nghị mua hàng

PR có hai **luồng xử lý**, xác định theo trách nhiệm của người lập trên **HĐ nguồn đã chốt**:

| Người lập PR trên HĐ nguồn | Luồng |
|---|---|
| Là **Sales phụ trách** | Luồng Sales (nhóm Duyệt PR luồng Sales) |
| Là **PM phụ trách** | Luồng PM (nhóm Duyệt PR luồng PM) |
| Vừa là Sales vừa là PM phụ trách | Người lập phải chọn luồng |
| Không phải Sales hoặc PM phụ trách | **Không lập được PR** từ HĐ này, kể cả khi có `PR.CREATE` với phạm vi đơn vị |

HĐ nguồn phải ở trạng thái **Đã chốt**. Sau bước phê duyệt, hai luồng cùng chuyển đến bước **Tiếp nhận** chung.

> ℹ️ Bộ phận Mua hàng tiếp nhận PR, không lập PR thay Sales/PM. Muốn một người lập PR cho HĐ, người đó phải được chỉ định là Sales hoặc PM phụ trách HĐ.

```
Khởi tạo ──► Phê duyệt (Duyệt PR luồng Sales | Duyệt PR luồng PM) ──► Tiếp nhận (Tiếp nhận PR) ──► Hoàn tất
```

| # | Người dùng | Thao tác | Kết quả | Cấu hình quyết định |
|---|---|---|---|---|
| 7 | sales1 | Tạo PR hàng bán từ HĐ bước 1, chọn **Người phê duyệt** và **Người tiếp nhận**, rồi **Gửi duyệt** | PR **Chờ duyệt**. Người phê duyệt chỉ chọn được trong nhóm Duyệt PR luồng Sales (tp.kd). | Nhóm ứng viên; `PR.CREATE` Do mình tạo/Do mình phụ trách |
| 8 | tp.kd | Mở PR, bấm **Duyệt** | PR **Chờ tiếp nhận**, công việc chuyển sang nv.mh | `PR.APPROVE` Được giao xử lý |
| 9 | pm1 | Tạo PR vật tư từ HĐ bước 1, **Gửi duyệt** | Người duyệt là tp.da; tp.da thấy PR | Nhóm Duyệt PR luồng PM; `PR.VIEW` Được giao xử lý |
| 10 | sales2 | Mở danh sách PR | Không thấy PR bước 7 và 9 | Phạm vi Do mình tạo/Do mình phụ trách |
| 11 | nv.mh | Mở danh sách PR, **Tiếp nhận** PR bước 7 | Thấy mọi PR; PR chuyển **Hoàn tất** | `PR.VIEW` Toàn bộ dữ liệu; `PR.RECEIVE` Được giao xử lý |
| 12 | admin | Mở PR đang chờ, chọn **Phân công lại** | Có chức năng | Trong cấu hình mẫu, chỉ ADMIN giữ `PR.REASSIGN` |

![Chi tiết PR đã hoàn tất, có Đơn vị chịu trách nhiệm](../screenshots/vi/10-03-pr-detail.png)
*Hình: Chi tiết PR đã hoàn tất, có Đơn vị chịu trách nhiệm*

![Tab Người phê duyệt của PR: luồng Sales và người xử lý từng bước](../screenshots/vi/10-04-pr-approvers-tab.png)
*Hình: Tab Người phê duyệt của PR: luồng Sales và người xử lý từng bước*

**Phân công lại PR.** **Phân công lại** chuyển công việc **đang chờ** (bước Phê duyệt hoặc Tiếp nhận) cho người khác trong cùng vòng xử lý. Ba trường hợp được phân công lại:

| Người thực hiện | Điều kiện |
|---|---|
| Người lập PR | Có `PR.CREATE` với phạm vi khớp PR |
| Người có `PR.REASSIGN` | Phạm vi của `PR.REASSIGN` khớp PR. `PR.REASSIGN` là quyền nghiệp vụ, không phải quyền quản trị, nên có thể cấp cho vai trò nghiệp vụ (ví dụ điều phối mua hàng). Cấu hình mẫu chỉ cấp cho ADMIN. |
| Người tiếp nhận hiện tại | Chỉ ở bước Tiếp nhận, khi chính người đó đang được giao và còn đủ điều kiện xử lý |

Điều kiện chung: người thực hiện phải **xem được PR** (`PR.VIEW` với phạm vi khớp PR, ví dụ *Do mình tạo*, *Được giao xử lý* hoặc *Toàn bộ dữ liệu*); phải nhập lý do; người mới khác người hiện tại và phải **đủ điều kiện** trong nhóm ứng viên của bước đó. Người cũ nhận thông báo, người mới nhận công việc; lịch sử PR ghi lại thay đổi.

### 10.3 Phối hợp các thành phần: tóm tắt

Để `tp.kd` duyệt được PR do `sales1` lập, cần **đủ** các điều kiện sau:

1. tp.kd có vai trò chứa `PR.APPROVE` và `PR.VIEW` với phạm vi *Được giao xử lý*. Đây là **quyền**.
2. Vai trò của tp.kd là thành viên nhóm **Duyệt PR luồng Sales**. Đây là **nhóm ứng viên**.
3. sales1 chọn tp.kd khi gửi duyệt. Đây là **phân công trên chứng từ**.
4. Tài khoản của tp.kd hoạt động và nhân sự đang làm việc. Đây là **trạng thái**.

Ngoài ra, tp.kd thấy thêm mọi PR của phòng nhờ phạm vi *Đơn vị và cấp dưới*, nhưng **chỉ duyệt được PR được giao** cho mình.

---

## 11. Quản trị thay đổi nhân sự và tổ chức

Nguyên tắc chung: thay đổi tổ chức, vai trò và kho có hiệu lực **từ thao tác tiếp theo** của người dùng. Chứng từ đã tạo giữ nguyên **đơn vị chịu trách nhiệm** và **người đã được phân công**.

### 11.1 Nhân viên mới

1. **Thêm người dùng** kèm tài khoản (mục 5.2).
2. Phân công đơn vị chính và chức danh, gán vai trò và cấp kho (mục 7).
3. Kiểm tra tab **Quyền hiệu lực**.
4. Nếu vai trò của người này là thành viên của nhóm ứng viên, người đó tự trở thành ứng viên. Kiểm tra lại tại **Cấu hình quy trình**.

### 11.2 Điều chuyển nội bộ

Ví dụ: sales3 chuyển từ Team Sales 2 sang Team Sales 1.

1. Tab **Tổ chức**: **Thêm đơn vị** KD-T1 và đánh dấu làm đơn vị chính, rồi **Kết thúc phân công** tại KD-T2.
2. Lưu và xem popup xác nhận. Quyền có phạm vi *Đơn vị tham gia* hoặc *Đơn vị và cấp dưới* có thể thay đổi theo phân công mới.

**Ảnh hưởng:**

- HĐ/PR sales3 đã tạo **vẫn thuộc KD-T2**. sales3 vẫn thấy các chứng từ đó nhờ phạm vi Do mình tạo/Do mình phụ trách.
- Chứng từ sales3 tạo sau khi điều chuyển thuộc KD-T1.
- Nếu người chuyển là trưởng đơn vị, phải đổi trưởng đơn vị trước khi kết thúc phân công.

### 11.3 Nhân viên nghỉ việc

1. Kiểm tra chứng từ đang chờ người này xử lý, như PR chờ duyệt hoặc chờ tiếp nhận. Dùng **Phân công lại** (mục 10.2) để chuyển công việc cho người khác trong cùng bước. Việc phân công lại cần lý do.
   - Nếu popup báo **Không có người xử lý thay thế phù hợp**: xác định ai sẽ **thực sự đảm nhận** trách nhiệm đó (ví dụ trưởng phòng mới hoặc người được giao tạm quyền). Gán cho người đó vai trò tương ứng với trách nhiệm (mục 7.2), kiểm tra người đó **Đủ điều kiện** tại **Cấu hình quy trình**, rồi phân công lại.
   - Nếu chưa có người đảm nhận, người lập PR có thể **Thu hồi** PR kèm lý do (PR quay về Nháp) và gửi duyệt lại khi đã có người phù hợp.
   - Không cấp vai trò cho người không chịu trách nhiệm nghiệp vụ chỉ để họ xuất hiện trong danh sách chọn.
2. Nếu người này là Sales/PM phụ trách HĐ: PM có thể **Phân công lại PM**. Sales phụ trách không đổi được sau khi HĐ đã chốt (xem mục 12).
3. Đổi **Trưởng đơn vị** và **Quản lý trực tiếp** của những người mà người này đang quản lý.
4. Bấm **Ngừng làm việc**. Tài khoản bị vô hiệu hóa và mọi phiên kết thúc.

> ℹ️ Không cần gỡ vai trò hay kho. Nhân sự ngừng làm việc không có quyền hiệu lực, và dữ liệu được giữ để tra cứu lịch sử.

### 11.4 Tạm nghỉ hoặc tạm khóa truy cập

Dùng **Vô hiệu hóa tài khoản**. Cấu hình của người dùng giữ nguyên. Khi người đó quay lại, bấm **Kích hoạt tài khoản**.

### 11.5 Tái cơ cấu tổ chức

- **Tách hoặc gộp phòng:** tạo đơn vị mới, chuyển phân công nhân sự, chuyển đơn vị con bằng **Chuyển đơn vị cha**, rồi **Ngừng hoạt động** đơn vị cũ khi không còn đơn vị con và nhân sự.
- **Chuyển một nhánh sang phòng khác:** đọc kỹ popup **Xác nhận chuyển đơn vị cha**. Trưởng phòng cũ mất và trưởng phòng mới có thêm quyền xem chứng từ của nhánh theo phạm vi *Đơn vị và cấp dưới*.
- Chứng từ cũ giữ đơn vị chịu trách nhiệm ban đầu, nhưng vị trí của đơn vị đó trên cây thay đổi. Vì vậy, ai thấy chứng từ cũ theo phạm vi đơn vị được tính theo **cây hiện tại**.

### 11.6 Thay đổi chính sách phân quyền

1. Sửa vai trò. Đọc kỹ popup **Xác nhận lưu vai trò** để biết bao nhiêu thành viên bị ảnh hưởng.
2. Kiểm tra **Quyền hiệu lực** của một người đại diện.
3. Nếu quyền thay đổi là quyền nghiệp vụ bắt buộc của một nhóm ứng viên, kiểm tra **Cấu hình quy trình**.

---

## 12. Các lỗi cấu hình thường gặp và cách xử lý

| # | Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|---|
| 1 | Người dùng thấy trang **Không có quyền truy cập** (403) | Thiếu quyền chức năng của trang | Kiểm tra Quyền hiệu lực, gán vai trò có quyền `VIEW` tương ứng |
| 2 | Mở chứng từ thấy **Không tìm thấy trang** (404) dù chứng từ tồn tại | Chứng từ nằm ngoài phạm vi dữ liệu. Hệ thống không tiết lộ chứng từ người dùng không được xem. | Kiểm tra phạm vi `X.VIEW` và đơn vị chịu trách nhiệm của chứng từ |
| 3 | Trưởng phòng không thấy chứng từ của nhóm | Vai trò chưa có *Đơn vị và cấp dưới*; nhóm không phải đơn vị con của phòng; hoặc trưởng phòng chưa được phân công vào phòng | Sửa phạm vi, cây hoặc phân công. Việc chỉ định Trưởng đơn vị không giải quyết được lỗi này. |
| 4 | Quyền có trên vai trò nhưng không có hiệu lực | Quyền có phạm vi chưa chọn phạm vi (*Không có nguồn hợp lệ*); vai trò ngừng hoạt động; tài khoản vô hiệu hóa | Bổ sung phạm vi, kích hoạt vai trò hoặc tài khoản |
| 5 | Danh sách chọn Sales/PM, người duyệt hoặc người tiếp nhận PR trống | Nhóm ứng viên chưa có thành viên; mọi thành viên **Chưa đủ điều kiện**; hoặc ứng viên không có phạm vi phù hợp với chứng từ này (mục 8.2) | Kiểm tra Cấu hình quy trình → link ứng viên → cột lý do, rồi Quyền hiệu lực của người cần chọn |
| 6 | Thêm vai trò vào nhóm ứng viên nhưng không ai đủ điều kiện | Vai trò thiếu quyền nghiệp vụ bắt buộc | Xác định lại vai trò nào thực sự chịu trách nhiệm bước này. Nếu vai trò đúng trách nhiệm nhưng cấu hình thiếu quyền, bổ sung quyền theo ma trận đã duyệt. Nếu không, gỡ vai trò khỏi nhóm và thêm vai trò đúng. **Không** cấp thêm quyền chỉ để người dùng xuất hiện trong nhóm. |
| 7 | Không chọn được người duyệt chứng từ kho | Người duyệt chưa được cấp kho của chứng từ, hoặc thiếu `<chứng từ>.APPROVE` | Cấp kho hoặc vai trò phù hợp |
| 8 | Admin xuất hiện trong danh sách chọn người duyệt PO/chứng từ kho | ADMIN có toàn bộ quyền. Với PO, admin luôn có trong danh sách (PO không giới hạn theo kho); với chứng từ kho, chỉ khi admin được cấp kho. | Không chọn admin làm người duyệt nghiệp vụ. Chỉ cấp kho cho admin khi admin thực sự cần làm việc với chứng từ kho; khi đó admin sẽ xuất hiện trong danh sách chọn người duyệt của kho đó. |
| 9 | Nhân viên kho tạo được PNK nhưng không thấy nút Duyệt | Đúng thiết kế: duyệt PNK là quyền của Thủ kho (`GR.APPROVE`) | — |
| 10 | Không ngừng hoạt động được đơn vị hoặc chức danh | Còn đơn vị con hoặc nhân sự đang phân công; chức danh đang được sử dụng | Kết thúc phân công hoặc ngừng đơn vị con trước |
| 11 | Không **Ngừng làm việc** được nhân sự | Nhân sự đang là trưởng đơn vị hoặc quản lý trực tiếp | Đổi các quan hệ đó trước |
| 12 | Không gán được vai trò cho người dùng | Người dùng chưa có tài khoản đăng nhập | **Cấp tài khoản** trước |
| 13 | Không gán được quyền quản trị cho vai trò nghiệp vụ | Đúng thiết kế: quyền quản trị chỉ dành cho ADMIN | — |
| 14 | Chứng từ báo *Người được giao không còn đủ điều kiện xử lý* | Người được giao nghỉ việc, mất quyền hoặc vai trò ngừng hoạt động | Khôi phục điều kiện; **Phân công lại** bởi người đủ quyền và điều kiện (mục 10.2); hoặc người lập thu hồi chứng từ |
| 15 | Không tự đổi được vai trò hoặc tài khoản của chính Admin | Đúng thiết kế, để bảo vệ quản trị viên (mục 1.4) | Nếu doanh nghiệp có quản trị viên khác đủ quyền, nhờ người đó thực hiện |
| 16 | Popup **Dữ liệu đã thay đổi** khi lưu | Người khác vừa cập nhật cùng dữ liệu | Ghi lại phần đã nhập, **Tải lại dữ liệu**, rồi thực hiện lại |
| 17 | Đăng nhập báo tài khoản bị khóa | Sai mật khẩu 5 lần | Chờ 15 phút, hoặc Admin **Mở khóa** / **Đặt lại mật khẩu** |


**Quy trình chẩn đoán chung khi người dùng báo "không thấy" hoặc "không làm được":**

1. Tài khoản có hoạt động và nhân sự có đang làm việc không?
2. Tab **Quyền hiệu lực** có quyền cần thiết không, và quyền có hiệu lực không?
3. Phạm vi dữ liệu có khớp chứng từ không? Kiểm tra người tạo, người phụ trách, người được giao và đơn vị chịu trách nhiệm.
4. Với chứng từ kho: người dùng có được cấp kho của chứng từ không?
5. Với HĐ/PR: người dùng có trong nhóm ứng viên và có được phân công trên chứng từ không?
6. Trạng thái chứng từ có cho phép thao tác không? Ví dụ HĐ đã chốt, PR không ở bước của người dùng.

---

## Phụ lục A. Bảng tra phạm vi dữ liệu

Bảng liệt kê đầy đủ phạm vi mà từng quyền HĐ/PR hỗ trợ. Màn hình Phân quyền chỉ hiển thị các phạm vi này cho quyền tương ứng. Ký hiệu: ● hỗ trợ; — không hỗ trợ.

| Quyền | Toàn bộ dữ liệu | Do mình tạo | Do mình phụ trách | Được giao xử lý | Đơn vị tham gia | Đơn vị và cấp dưới |
|---|---|---|---|---|---|---|
| `SALES_CONTRACT.VIEW` | ● | ● | ● | — | ● | ● |
| `SALES_CONTRACT.CREATE` | ● | ● | ● | — | ● | ● |
| `SALES_CONTRACT.ASSIGN_PM` | ● | ● | ● | — | ● | ● |
| `PR.VIEW` | ● | ● | ● | ● | ● | ● |
| `PR.CREATE` | — | ● | ● | — | ● | ● |
| `PR.APPROVE` | ● | — | — | ● | ● | ● |
| `PR.RECEIVE` | ● | — | — | ● | ● | ● |
| `PR.REASSIGN` | ● | ● | ● | ● | ● | ● |
| `PR.DOSSIER_MANAGE` | ● | ● | ● | ● | ● | ● |

- `SALES_CONTRACT.CONFIGURE` và `PR.CONFIGURE` là quyền cấu hình, không có phạm vi. `SALES_CONTRACT.CONFIGURE` chỉ dành cho ADMIN.
- Mọi quyền khác hiển thị *Không yêu cầu phạm vi dữ liệu*. Phạm vi *Kho được cấp* không áp dụng cho quyền nào trên màn hình Phân quyền; chứng từ kho được giới hạn trực tiếp bằng tab **Kho** của người dùng.
- Với HĐ và PR, phạm vi được kiểm cả khi **tạo**: ví dụ `SALES_CONTRACT.CREATE` *Do mình tạo* cho phép tạo HĐ vì người tạo chính là mình.

## Phụ lục B. Cấu hình mẫu Công ty mẫu

> ℹ️ Đây là **cấu hình mẫu khuyến nghị** dùng cho ví dụ trong tài liệu, không phải bản mô tả đầy đủ trạng thái hiện tại của một môi trường cụ thể. Môi trường thực tế có thể có thêm vai trò, nhân sự hoặc dữ liệu khác; hãy đối chiếu bằng tab **Quyền hiệu lực** (mục 9).

### B.1 Nhân sự

| Tên đăng nhập | Đơn vị chính | Chức danh | Vai trò | Kho được cấp |
|---|---|---|---|---|
| admin | CTY | Quản trị hệ thống | ADMIN | — |
| coo | BGD | Giám đốc vận hành | R_COO · Giám đốc vận hành | HCM, HN |
| tp.kd | KD | Trưởng phòng | R_SALES_HEAD · Trưởng phòng Kinh doanh | HCM, HN |
| sales1, sales2 | KD-T1 | Nhân viên kinh doanh | R_SALES · Nhân viên kinh doanh | HCM, HN |
| sales3 | KD-T2 | Nhân viên kinh doanh | R_SALES · Nhân viên kinh doanh | HCM, HN |
| tp.da | DA | Trưởng phòng | R_PM_HEAD · Trưởng phòng Dự án | HCM, HN |
| pm1, pm2 | DA | Quản lý dự án | R_PM · Quản lý dự án | HCM, HN |
| tp.mh | MH | Trưởng phòng | R_PURCHASING_HEAD · Trưởng phòng Mua hàng | HCM, HN |
| nv.mh | MH | Nhân viên mua hàng | R_PURCHASING · Nhân viên mua hàng | HCM, HN |
| tk.a / tk.b | KHO-A / KHO-B | Thủ kho | R_WH_KEEPER · Thủ kho | HCM / HN |
| nvk.a / nvk.b | KHO-A / KHO-B | Nhân viên kho | R_WH_STAFF · Nhân viên kho | HCM / HN |

Đặt phân công tổ chức cho admin (ví dụ CTY) để chứng từ admin tạo, nếu có, không rơi vào trường hợp *Chưa có đơn vị* (mục 3.1). Trưởng đơn vị: xem mục 7.4. CTY, KD-T1, KD-T2 và KHO không có trưởng đơn vị.

### B.2 Ma trận quyền HĐ và PR

Đủ để tái lập cấu hình HĐ/PR mẫu. "—" là không cấp.

| Quyền | R_SALES | R_PM | R_SALES_HEAD | R_PM_HEAD | R_PURCHASING | R_PURCHASING_HEAD, R_COO, R_WH_KEEPER, R_WH_STAFF |
|---|---|---|---|---|---|---|
| `SALES_CONTRACT.VIEW` | Do mình tạo, Do mình phụ trách | Do mình phụ trách | Đơn vị và cấp dưới | — | — | — |
| `SALES_CONTRACT.CREATE` | Do mình tạo, Do mình phụ trách | — | — | — | — | — |
| `SALES_CONTRACT.ASSIGN_PM` | Do mình tạo, Do mình phụ trách | — | — | — | — | — |
| `PR.VIEW` | Do mình tạo, Do mình phụ trách, Được giao xử lý | Do mình tạo, Do mình phụ trách, Được giao xử lý | Được giao xử lý, Đơn vị và cấp dưới | Được giao xử lý, Đơn vị và cấp dưới | Toàn bộ dữ liệu | — |
| `PR.CREATE` | Do mình tạo, Do mình phụ trách | Do mình tạo, Do mình phụ trách | — | — | — | — |
| `PR.APPROVE` | — | — | Được giao xử lý | Được giao xử lý | — | — |
| `PR.RECEIVE` | — | — | — | — | Được giao xử lý | — |
| `PR.DOSSIER_MANAGE` | Do mình tạo, Do mình phụ trách | Do mình tạo, Do mình phụ trách | — | — | Được giao xử lý | — |
| `PR.REASSIGN` | — | — | — | — | — | — |

- **ADMIN** là vai trò hệ thống, tự có mọi quyền với phạm vi rộng nhất mà quyền hỗ trợ; không cấu hình. Trong Công ty mẫu, chỉ ADMIN giữ `PR.REASSIGN`.
- Danh mục liên quan HĐ: R_SALES có `CUSTOMER.VIEW`, `CUSTOMER.CREATE`, `CUSTOMER.UPDATE`; R_PM và R_SALES_HEAD có `CUSTOMER.VIEW`. Mọi vai trò nghiệp vụ có `PRODUCT.VIEW` và `WAREHOUSE.VIEW`.
- Quyền mua hàng (PO) và kho (ĐNNK, PNK, ĐNXK, PXK, tồn kho) của các vai trò theo ma trận phân quyền đã được BA duyệt, ngoài phạm vi phụ lục này. Các quyền này không có phạm vi dữ liệu. **Chứng từ kho và tồn kho** còn được giới hạn bằng Kho được cấp; **PO không giới hạn theo kho**.

## Phụ lục C. Giới hạn hiện tại

Các điểm sau là **thiết kế hiện hành**, không phải lỗi cấu hình. Quản trị viên nên thông báo trước cho người dùng:

1. **Chứng từ kho chưa có phạm vi dữ liệu.** Người được cấp kho thấy **mọi** ĐNXK/PXK trong kho đó, không chỉ chứng từ của mình.
2. **Người duyệt ĐNXK** được chọn trong số mọi người có quyền duyệt và được cấp kho. Hệ thống chưa ràng buộc người duyệt theo bộ phận, nên người lập cần chọn đúng trưởng phòng của mình.
3. **Trưởng phòng Dự án chưa xem được HĐ** do Sales tạo. Hệ thống chưa có phạm vi HĐ riêng cho phòng Dự án.
4. **Đơn đặt hàng (PO) không có phạm vi dữ liệu và không giới hạn theo kho.** Mọi người có `PO.VIEW` thấy mọi PO.
5. **Phân bổ hàng hóa** là việc khai báo chi tiết và số serial trên PNK. Hệ thống không quản lý vị trí trong kho.
6. **Trưởng đơn vị** và **Quản lý trực tiếp** chỉ để tra cứu, không tự cấp quyền xem hay duyệt.
