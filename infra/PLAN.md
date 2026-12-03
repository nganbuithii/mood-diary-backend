# Kế hoạch chuyển Mood Diary lên AWS

Quyết định kiến trúc: `docs/architecture.md`, ADR-006. Hướng dẫn deploy: `infra/README.md`.
Sơ đồ: `infra/architecture.drawio.png`. Nhãn `[Bx]` trong sơ đồ ứng với bước x dưới đây.

## Nguyên tắc

- **Đơn giản:** 1 Lambda chạy cả app, 1 stack SAM, Postgres giữ nguyên. Chỉ thêm dịch vụ khi giải quyết một vấn đề thật.
- **Chi phí:** dưới $5/tháng. Bản chạy thật nằm trong phần miễn phí vĩnh viễn (khoảng $0); credit của Free plan để dành cho lab.
- **An toàn:** Render chạy song song tới khi xong bước 5. Mỗi bước làm trên một nhánh riêng, có tiêu chí "xong khi" và đường quay lại.

Ký hiệu: `[x]` xong · `[~]` đã có code, chưa deploy · `[ ]` chưa làm.

## Lộ trình chính

| # | Việc | Học được (DVA/SAA) | Trạng thái | Xong khi |
|---|---|---|---|---|
| 1 | Tài khoản AWS: MFA root, user IAM Identity Center, Budgets (thực tế > $1, dự báo > $4); cài AWS CLI + SAM CLI + Docker | IAM, Billing | [ ] | `aws sts get-caller-identity` chạy bằng user không phải root |
| 2 | Chuyển DB sang Neon (Singapore), `prisma migrate deploy`, đổi `DATABASE_URL` trên Render | — | [ ] | Web chạy bình thường trên Render với DB Neon |
| 3 | Build image + `sam deploy` (code đã có: `Dockerfile.lambda`, `infra/app/`) | Lambda, ECR, API Gateway, SAM/CloudFormation, SSM | [~] | `<ApiUrl>/health` trả 200 |
| 4 | Cutover: đổi `NEXT_PUBLIC_API_URL` trên Vercel sang ApiUrl | — | [ ] | Chạy hết các luồng chính trên web thật; quay lại được bằng cách trả URL về Render |
| 5 | Cron sang **EventBridge Scheduler** (3 lịch) gọi chính Lambda API qua `POST /internal/jobs`, có retry và **DLQ là SQS** | EventBridge, SQS/DLQ, IAM role, Lambda chạy bất đồng bộ | [~] | Nhận được mail nhắc viết dù không ai mở web → **tắt Render** |
| 6 | Bộ đếm rate limit lưu trên **DynamoDB** (TTL, atomic counter, on-demand) | DynamoDB | [ ] | Bị 429 đúng ngưỡng dù request rơi vào các Lambda instance khác nhau |
| 7 | CI/CD: GitHub Actions + **OIDC** (stack nhỏ `infra/github-oidc.yaml`); merge vào `main` → test → migrate → deploy → kiểm tra `/health` | IAM role, OIDC, CloudFormation service role, CI/CD | [~] | Merge một PR là tự deploy, GitHub không lưu access key nào |
| 8 | Giám sát + hồ sơ CV: `Tracing: Active`, 2 alarm (lỗi 5xx, Lambda error), README có sơ đồ PNG, ảnh chụp Cost Explorer | CloudWatch, X-Ray | [ ] | Có alarm gửi mail; chi phí tháng đầu khoảng $0 |

**Tuỳ chọn, chỉ làm khi cần:**

| # | Việc | Làm khi |
|---|---|---|
| 9 | Trình duyệt upload ảnh thẳng lên Cloudinary bằng chữ ký từ backend (sửa BE + FE) | Gặp lỗi 413, vì Lambda nhận payload tối đa khoảng 6MB |

## Giai đoạn sau — Domain riêng + Frontend (`nganlab.xyz`)

**Chỉ bắt đầu khi** backend đã chạy ổn trên AWS ít nhất 1 tuần (xong bước 5) và đã tắt Render. Không đổi backend và
frontend cùng lúc, để có lỗi thì biết ngay lỗi nằm ở phía nào.

| Tên | Trỏ tới |
|---|---|
| `moodiary.nganlab.xyz` | Frontend |
| `api.moodiary.nganlab.xyz` | API Gateway (custom domain) |
| `noreply@moodiary.nganlab.xyz` | Địa chỉ gửi email |

| # | Việc | Học được | Trạng thái | Xong khi |
|---|---|---|---|---|
| D1 | Route 53 hosted zone `moodiary.nganlab.xyz` (trong SAM); thêm 4 bản ghi NS ở nhà cung cấp DNS hiện tại để giao riêng subdomain này cho Route 53. Domain gốc không đổi | Route 53, DNS delegation | [ ] | `dig NS moodiary.nganlab.xyz` trả về nameserver của AWS |
| D2 | Chứng chỉ ACM (kiểm tra qua DNS) + API Gateway custom domain `api.moodiary.nganlab.xyz` + Alias record | ACM, API Gateway custom domain, Alias | [ ] | `curl https://api.moodiary.nganlab.xyz/health` trả 200 |
| D3 | Frontend dùng `moodiary.nganlab.xyz` (custom domain trên Vercel, Alias/CNAME trong Route 53); đổi `NEXT_PUBLIC_API_URL` sang domain API; đổi `FrontendAppUrl` trong `samconfig.toml` (CORS, link trong email) | Route 53 | [ ] | Đăng nhập và chạy hết các luồng trên domain mới; link trong email trỏ đúng domain |
| D4 | Email: xác thực domain trên **SES** (bản ghi DKIM trong Route 53), xin production access, đổi SMTP sang endpoint SES port 587 (không sửa code). Phương án dự phòng: Resend | SES, DKIM/SPF | [ ] | Mail reset password vào Inbox, không vào Spam |
| D5 | (Tuỳ chọn) Chuyển frontend từ Vercel sang **Amplify Hosting** | Amplify | [ ] | Frontend chạy trên Amplify với cùng domain; Vercel giữ làm phương án quay lại |

**Chi phí thêm:** Route 53 hosted zone $0.50/tháng · ACM miễn phí · SES khoảng $0.10 cho 1.000 mail. Tổng ngân sách vẫn dưới $5.

**Cần trả lời trước khi làm:** DNS của `nganlab.xyz` đang quản lý ở đâu? Domain gốc có đang dùng cho việc gì khác không?

## Lab SAA (dựng rồi xoá trong buổi, chi phí trừ vào credit)

| # | Việc | Học được | Trạng thái | Xong khi |
|---|---|---|---|---|
| L1 | `infra/lab-3tier/` dựa trên lab cmp-guestbook: VPC 2 AZ, ALB + ASG chạy cùng image, RDS Multi-AZ | VPC, HA, scaling, RDS | [ ] | Chạy end-to-end, ghi lại chi phí theo giờ, **xoá stack** (khoảng $0.15–0.2/giờ; quên xoá 1 tháng là khoảng $60+) |
| L2 | Viết so sánh 3-tier vs serverless (chi phí, độ sẵn sàng, vận hành) vào ADR-006 | Well-Architected, cost optimization | [ ] | Có bảng số liệu thật từ L1 |

## Đã cân nhắc và bỏ (để đơn giản)

- **SQS + Lambda gửi mail riêng:** logic giành quyền gửi và retry đã có trong code; DLQ của Scheduler đủ để học SQS.
- **SecureString đọc lúc runtime:** thêm code và extension, lợi ích nhỏ với project cá nhân. Ghi trong ADR-006 để làm sau.
- **RDS cho bản chạy thật:** khoảng $15–20/tháng sau free tier, thêm NAT (khoảng $32/tháng) nếu Lambda vào VPC. Chỉ dùng trong lab.
- **DynamoDB làm DB chính:** phải viết lại tầng dữ liệu. Chỉ dùng cho bộ đếm rate limit (bước 6).
- **WAF:** từ $5/tháng, vượt ngân sách. API Gateway throttling + rate limit trong app là đủ.

## Tài khoản Free plan

Chi phí trừ vào credit (tối đa $200; làm bước 1, 3, L1 còn được nhận thêm credit). Hết credit hoặc hết hạn plan
(ngày: `____`, xem trong Billing → Free Tier) thì tài khoản bị đóng → **nâng lên Paid plan trước ngày đó** nếu muốn web
chạy tiếp. Bản chạy thật chỉ dùng phần miễn phí vĩnh viễn, nên sau khi nâng cấp vẫn khoảng $0.

## Nhật ký

- 2026-12-03: viết bước 7: `infra/github-oidc.yaml` (OIDC provider, role deploy, role thực thi CloudFormation) và job `deploy` trong `ci.yml`. Job chỉ chạy khi có biến `AWS_DEPLOY_ROLE_ARN`.
- 2026-12-03: thêm giai đoạn "Domain riêng + Frontend" (D1–D5), làm sau khi backend ổn định.
- 2026-12-03: viết ADR-006, `Dockerfile.lambda`, `infra/app/`, `infra/README.md`, sơ đồ. Rút gọn lộ trình từ 14 xuống
  8 bước + lab. Chưa build image (Docker trên máy công ty không chạy) và chưa deploy.
- 2026-12-03: viết bước 5: `JobsModule` (`POST /internal/jobs`), 3 `AWS::Scheduler::Schedule`, SQS DLQ, IAM role.
  Khi deploy, kiểm tra log có dòng "Daily reminders" sau mốc giờ chẵn và DLQ trống.
