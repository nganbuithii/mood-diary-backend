# Mood Diary — Kiến trúc

Tài liệu này là bản rút gọn của kế hoạch kiến trúc đã thống nhất trước khi
khởi tạo project (tham khảo cách tổ chức từ một backend NestJS/Fastify DDD
nội bộ, không copy business logic — chỉ lấy pattern).

## 1. Nguyên tắc

Modular Monolith (NestJS), áp Clean/Hexagonal **theo độ phức tạp thật của
từng module**, không áp máy móc cho mọi module.

| Module | Layering | Lý do |
|---|---|---|
| `auth` | Đầy đủ 4 layer (`domain/application/infrastructure/presentation`) + Command/Handler thủ công cho Register/Login/RefreshToken/Logout/ForgotPassword/ResetPassword/ChangePassword | Có business rule thật (refresh rotation, reuse detection, hashing) — đáng test độc lập |
| `users` | Đủ 4 layer, nhưng `application` chỉ là 1 Service class | CRUD profile/settings đơn giản, chưa có logic đáng cô lập |
| `diaries` | Đầy đủ 4 layer + Command/Handler cho Create/Update/Delete, Query Service riêng cho đọc (timeline, get-by-id) | Module nghiệp vụ chính — transaction boundary (diary+tags), search/pagination |
| `tags` | Như `users` | CRUD phẳng, không rule phức tạp |
| `analytics` | Chỉ `application(query service)/infrastructure/presentation`, không có domain entity riêng | Thuần đọc/tổng hợp từ `diaries`, không sở hữu invariant riêng |

`Mood` không tách module — là field (`moodType` enum + `moodIntensity`) trên
`DiaryEntry`, vì chưa có use case nào cần mood tồn tại độc lập khỏi diary.

## 2. CQRS — khi nào dùng, khi nào không

- **Command + Handler thủ công** (không dùng thư viện `@nestjs/cqrs`) khi:
  (a) ghi xuyên nhiều bảng cần transaction boundary rõ (`CreateDiaryEntry` =
  diary + tags), (b) đủ business rule để đáng unit-test độc lập
  (`RegisterUser` = hash password + check email trùng + tạo refresh token
  family).
- **Service method đơn giản** khi thao tác chỉ là 1 write đơn bảng không có
  invariant phức tạp (`UpdateUserProfile`, `CreateTag`, `DeleteTag`).
- **Query Service + Query Repository riêng** khỏi write repository cho
  `GetDiaryTimeline`, `GetMoodStatistics` — không phải vì "CQRS chuẩn" mà vì
  lợi ích thật: query cần tối ưu riêng (index, raw aggregate), không nên
  trộn với logic ghi.
- Không dùng `@nestjs/cqrs` CommandBus/QueryBus — thêm 1 lớp dispatch
  in-process không mang lại lợi ích gì cho monolith gọi trực tiếp.

## 3. Dependency direction

```
Presentation (Controller, DTO, Guard)
        ↓ gọi
Application (Use-case Service / Command Handler / Query Service)
        ↓ gọi qua interface
Domain (Entity, Value Object, Repository PORT interface, Domain Error)
        ↑ implement interface
Infrastructure (Prisma Repository IMPL, adapter)
```

Domain và Application không import `@prisma/client` hay NestJS decorator
trực tiếp — NestJS DI wire Infrastructure vào Application qua token. Nhờ vậy
unit test Application/Domain dùng in-memory fake repository, không cần DB
thật.

## 4. Request lifecycle ví dụ: `POST /diaries`

1. `DiariesController.create()` — qua `JwtAuthGuard`, validate DTO.
2. Controller map DTO → `CreateDiaryCommand`, gọi `CreateDiaryHandler.execute()`.
3. Handler: validate invariant qua entity, mở transaction qua
   `TransactionManager` port, gọi `DiaryRepository.create()` +
   `TagRepository.attachMany()` trong cùng transaction, commit.
4. Repository (infrastructure) thực thi Prisma call, map Prisma model ↔
   domain entity qua Mapper.
5. Handler trả entity, Controller map sang response DTO, HTTP 201.
6. Cross-cutting: global exception filter map domain error → HTTP status;
   interceptor gắn correlation id; global `ValidationPipe` chặn DTO sai.

## 5. Database schema

Nguồn chuẩn là `prisma/schema.prisma`. Bảng dưới là bản tóm tắt, cập nhật
2026-10-01.

```
User               (id, email UNIQUE, passwordHash, displayName, avatarUrl?, createdAt, updatedAt,
                    reminderEnabled, reminderHour, timeZone, reminderSentOn DATE?)
RefreshToken       (id, userId FK, tokenHash UNIQUE, familyId, revokedAt?, replacedByTokenId?, expiresAt, createdAt)
PasswordResetToken (id, userId FK, tokenHash UNIQUE, usedAt?, expiresAt, createdAt)
MoodEntry          (id, userId FK, entryDate DATE, mood enum, note?, photoUrls text[],
                    songExternalId?, songTitle?, songArtist?, songArtworkUrl?, songPreviewUrl?,
                    isFavorite, returnOn DATE?, returnOnHardDay, returnedAt?, reply?, repliedAt?,
                    deletedAt?, createdAt, updatedAt)
FutureLetter       (id, userId FK, body, moodAtWriting?, postedFrom?, songExternalId?, songTitle?, songArtist?,
                    songArtworkUrl?, songPreviewUrl?, deliverAt, openedAt?,
                    emailSentAt?, emailAttempts, createdAt)
UserAchievement    (userId FK, achievementId, level, seenLevel, updatedAt) PK (userId, achievementId)

enum Mood: VERY_SAD | SAD | NEUTRAL | HAPPY | VERY_HAPPY
```

Mọi bảng con đều `onDelete: Cascade` theo `User`: xoá user là xoá hết token
và entry của user đó.

| Constraint/Index | Lý do |
|---|---|
| `User.email` UNIQUE | Chặn trùng tài khoản ở DB (race khi 2 request đăng ký cùng lúc) |
| `RefreshToken.tokenHash` UNIQUE | Chỉ lưu hash của refresh token; tra token khi refresh/logout |
| `RefreshToken(userId)`, `RefreshToken(familyId)` index | Revoke toàn bộ token của user (đổi mật khẩu) hoặc của một family (reuse detection) |
| `PasswordResetToken.tokenHash` UNIQUE | Chỉ lưu hash (SHA-256) của reset token, không lưu raw |
| `MoodEntry(userId, entryDate)` UNIQUE | Quy tắc "một ngày một trang"; cũng là khoá định danh entry trong API (ADR-001) và khoá cho upsert |
| `MoodEntry(userId, mood, entryDate)` index | Feed lọc theo mood, mới nhất trước |
| `MoodEntry(userId, isFavorite, entryDate)` index | Feed favorites, mới nhất trước |
| `MoodEntry(userId, returnOn)` index | Trang tới ngày quay về của một user (ADR-008) |
| `MoodEntry(deletedAt)` index | Job purge tìm entry đã soft delete quá hạn. Thiếu index này, truy vấn phải quét gần hết bảng khi có ít entry bị xoá (đo 2026-10-01, 200k dòng: ~500–1200 ms → 0.4 ms) |
| `FutureLetter(userId, deliverAt)` index | Hộp thư của một user, sắp theo ngày mở |
| `FutureLetter(emailSentAt, deliverAt)` index | Cron tìm thư đã tới hạn mà chưa gửi email |
| `UserAchievement(userId, achievementId)` PK | Một dòng cho mỗi thành tích của user; là khoá cho ghi "chỉ tăng" (ADR-005) |

Kết quả đo `EXPLAIN ANALYZE` (2026-10-01, PGlite, 500 user × 400 ngày = 200k
entry, ~5% đã soft delete):

- Mọi truy vấn theo một user (lịch tháng, feed, feed lọc mood, favorites,
  streak, stats `groupBy`) đều dùng index có `userId` đứng đầu, dưới 1 ms
  (streak khoảng 6 ms vì đọc mọi ngày của user). Điều kiện `deletedAt IS NULL`
  chỉ lọc bỏ vài dòng sau khi đã đi qua index, nên **không cần partial index**
  cho các truy vấn này.
- Prisma 6 không khai báo được partial index trong schema (thêm bằng SQL tay
  thì `migrate dev` sẽ coi là lệch schema). Index thường trên `deletedAt` cho
  kết quả tương đương với job purge, nên dùng cách đó.

Ghi chú về `MoodEntry`:

- `entryDate` là ngày theo lịch địa phương của user (`DATE`, không có giờ).
- Các cột `song*` là bản chụp bài hát lúc chọn, nên entry vẫn hiển thị được
  khi bài hát bị gỡ khỏi catalog.
- `photoUrls` là URL Cloudinary trong thư mục `mood-diary/diary-photos/`,
  tối đa 3 ảnh.
- `deletedAt` khác null nghĩa là entry đã bị soft delete (ADR-002).

Chưa có `Tag`/`DiaryTag`, `Streak`. Streak được tính lại từ các entry ở mỗi
request, không lưu. Thành tích cũng tính lại như vậy, chỉ lưu cấp cao nhất
từng đạt (`UserAchievement`, ADR-005).

## 6. Roadmap

- **Phase 0 — Init** (đã xong): skeleton monorepo, `GET /health`, Next.js
  home, Docker Compose, Prisma schema, env validation, lint/test wiring.
- **Phase 1** — Auth & Users (refresh rotation + reuse detection, ownership,
  forgot/reset password qua email — nodemailer SMTP, rate limit riêng cho 2
  endpoint này qua `@nestjs/throttler`, change-password cho user đã login —
  cả 2 luồng đổi mật khẩu đều revoke toàn bộ refresh token sau khi đổi).
- **Phase 2** — Diary CRUD + Tags (cursor pagination, transaction boundary).
- **Phase 3** — Database depth (composite index, `EXPLAIN ANALYZE`, N+1).
- **Phase 4** — Security hardening (rate limit, helmet, CORS, brute-force).
- **Phase 5** — Testing pass (unit + integration cho transaction boundary).
- **Phase 6** — Docker/CI hoàn thiện, deploy.
- **Phase 7** (Junior+) — Redis cache, structured logging + correlation id.
- **Phase 8** (stretch) — FE polish, queue/notification nếu còn động lực.

## 7. Quyết định version cụ thể (chốt khi init, 2026-09-14)

Hệ sinh thái đã tiến khá xa so với các bản "quen thuộc" — một số gói mới
nhất phá vỡ tương thích, nên đã chốt lại như sau thay vì dùng `latest` mù
quáng:

- **NestJS 11.x** (không dùng 12.x): `@nestjs/testing` và `@nestjs/config`
  bản 12 phát hành dưới dạng ESM thuần, không chạy được với Jest ở chế độ
  CommonJS mặc định → gây lỗi `Must use import to load ES Module`. 11.x vẫn
  là CJS, ổn định, tài liệu/cộng đồng vẫn dùng phổ biến.
- **Prisma 6.x** (không dùng 7.x): Prisma 7 bỏ `datasource.url` trong
  `schema.prisma`, chuyển sang bắt buộc `prisma.config.ts` + driver adapter
  — một thay đổi kiến trúc lớn, còn quá mới để xây nền tảng học tập lên đó.
  6.x vẫn dùng pattern `url = env("DATABASE_URL")` quen thuộc.
- **`@nestjs/schedule` 6.x** (không dùng 12.x, thêm 2026-10-01): bản 12
  phát hành dạng ESM thuần (`"type": "module"`), cùng vấn đề với Jest như
  `@nestjs/testing` 12. Bản 6.x vẫn là CJS và hỗ trợ Nest 11.
- **ESLint 10 (flat config)**: dự án dùng `eslint.config.js` (không phải
  `.eslintrc.js`) vì ESLint 9+ đã bỏ format cũ.

Đây cũng là một bài học thực tế đáng ghi nhớ: trước khi lock version cho một
dependency quan trọng, luôn kiểm tra release notes/breaking changes thay vì
mặc định cài `latest`.

## 8. Quyết định thiết kế (ADR)

Mỗi mục ghi lại một quyết định đã chốt, lý do, và điều kiện để xem xét lại.
Muốn đổi quyết định thì sửa mục tương ứng (ghi ngày đổi), không xoá.

### ADR-001 — Định danh diary entry theo ngày, không theo `id` (2026-10-01)

**Quyết định:** các API thao tác trên một entry của chính user định danh entry
bằng ngày, không bằng `id`:
`POST /diaries` (upsert theo `date` trong body), `PATCH /diaries/:date/favorite`,
`DELETE /diaries/:date`. Response vẫn trả `id`.

**Bối cảnh:** sản phẩm theo quy tắc "một ngày một trang", đã khoá ở DB bằng
`@@unique([userId, entryDate])` trên `MoodEntry`. Vì vậy cặp
(user, ngày) xác định duy nhất một entry, tương đương `id`.

**Lý do:**

- Bám theo domain: API nói đúng ngôn ngữ sản phẩm ("xoá ngày 20/9"), lịch,
  deep link `/diary?date=` và cache phía FE cũng tra theo ngày.
- Nhất quán: mọi thao tác trên entry dùng cùng một kiểu định danh. Trộn hai kiểu
  (tạo theo ngày, xoá theo id) dễ gây nhầm.
- Ownership đúng ngay từ cấu trúc: `userId` lấy từ access token, query luôn là
  `WHERE userId = ? AND entryDate = ?`, nên không thể chạm vào entry của
  người khác. Định danh theo `id` thì mỗi query phải tự nhớ thêm điều kiện
  `userId`; quên một chỗ là thành lỗ hổng IDOR.
- YAGNI: chưa có use case cần định danh bằng `id`.

**Lưu ý khi dùng:** `date` là **ngày theo lịch địa phương của user**
(`YYYY-MM-DD`, do client gửi), không phải timestamp. Server lưu dạng `DATE`
và parse chặt bằng `parseCalendarDate` (từ chối ngày không tồn tại như
`2026-02-30`).

**Xem xét lại khi:**

- Cho phép **nhiều entry trong một ngày**. Khi đó ngày không còn duy nhất:
  chuyển sang `id`, bỏ upsert theo ngày.
- Làm tính năng **chia sẻ hoặc xem entry của người khác** (Friends). Entry
  của người khác dùng `id` (UUID) qua route riêng, ví dụ `/entries/:id`,
  có kiểm tra quyền riêng. Route `/diaries/:date` vẫn là "nhật ký của tôi".

Chuyển sang `id` là thay đổi **chỉ thêm**: thêm route mới song song, không
phá client cũ, nên không cần làm trước.

### ADR-002 — Xoá entry là soft delete (2026-10-01)

**Quyết định:** `DELETE /diaries/:date` chỉ ghi `MoodEntry.deletedAt`, không
xoá dòng và không xoá ảnh trên Cloudinary. Chưa có API khôi phục.

**Hệ quả:**

- Mọi truy vấn đọc trong `PrismaDiaryEntryRepository` lọc
  `deletedAt: null`: lịch tháng, feed, favorites, streak, little memory.
  Streak được tính lại mỗi request nên tự đúng sau khi xoá.
- Mỗi user mỗi ngày vẫn chỉ có một dòng (giữ unique `(userId, entryDate)`,
  không cần partial unique index). Viết lại vào ngày đã xoá sẽ dùng lại dòng
  đó với nội dung mới hoàn toàn: ảnh, bài hát và favorite của entry cũ bị reset
  (`DiariesService.upsertEntry`). Từ lúc đó dữ liệu cũ không còn.
- Xoá entry đã xoá, hoặc favorite entry đã xoá, trả 404 như entry không tồn tại.

**Dọn dữ liệu (2026-10-01):**

- `PurgeDeletedEntriesUseCase` xoá hẳn các entry đã soft delete quá
  `DELETED_ENTRY_RETENTION_DAYS` (30 ngày): xoá ảnh trên Cloudinary trước,
  rồi mới xoá dòng. Nếu một ảnh xoá lỗi thì giữ dòng lại cho lần chạy sau,
  vì dòng là nơi duy nhất còn ghi ảnh nào cần xoá.
- Lệnh xoá dòng có điều kiện `deletedAt < cutoff`, nên entry mà user vừa
  viết lại trong lúc job đang chạy sẽ không bị xoá nhầm.
- Job chạy lúc 03:00 UTC hằng ngày (`PurgeDeletedEntriesScheduler`, dùng
  `@nestjs/schedule`). App chạy một instance nên cron trong process là đủ.
  Trên host ngủ khi không có người dùng (Render free), lần chạy có thể bị bỏ
  lỡ; lần sau sẽ dọn bù. Nếu sau này chạy nhiều instance, phải chuyển sang
  job ngoài hoặc thêm lock để không chạy trùng.
- Ảnh bị thay khi lưu entry (chọn ảnh mới khi sửa, hoặc viết lại vào ngày
  đã xoá) được `DiariesService.upsertEntry` xoá ngay sau khi lưu thành công.
  Lỗi xoá ảnh chỉ ghi log, không làm hỏng việc lưu.
- `CloudinaryDiaryPhotoStorage.delete` chỉ xoá ảnh trong thư mục
  `mood-diary/diary-photos/`, từ chối mọi URL khác.

**Còn mở:**

- Ảnh bị thay mà xoá lỗi lúc lưu sẽ nằm lại trên Cloudinary vì không còn
  dòng nào tham chiếu. Nếu cần dọn triệt để, làm job đối chiếu danh sách ảnh
  trên Cloudinary với `photoUrls` trong DB.
- Nếu cần Undo hoặc thùng rác, thêm route restore (đặt `deletedAt = null`)
  trong khoảng 30 ngày trước khi bị purge.

### ADR-003 — Thư gửi tương lai (2026-10-01)

**Quyết định:** module `letters` (`/letters`), thư niêm phong tới một thời điểm
`deliverAt`. Trước thời điểm đó, nội dung thư không bao giờ rời backend.

**Luật:**

- Niêm phong rồi thì không đọc, không sửa; được xoá bất cứ lúc nào (xoá hẳn,
  không soft delete). Tối đa 5.000 ký tự.
- Tối đa 50 thư đang niêm phong mỗi user là **giới hạn mềm** chống lạm dụng:
  đếm rồi mới ghi, không có ràng buộc ở DB, nên request song song có thể vượt
  vài thư. Đã có `@Throttle` (10 lần/phút) chặn mức vượt; không đáng dùng
  transaction `Serializable` cho việc này.
- `GET /letters` trả `status` (`sealed | ready | opened`) và chỉ trả `preview`
  cho thư đã mở. Nội dung đầy đủ chỉ có qua `POST /letters/:id/open`, là POST
  vì nó ghi `openedAt` (GET không được có tác dụng phụ).
- Thư (cả thư gửi người khác) có thể kèm một bài hát (`songId`). Backend tra catalog rồi
  lưu bản chụp `song*` như `MoodEntry`. Bài hát cũng là nội dung thư: chỉ có trong response
  mở thư, không có trong danh sách, trong link còn niêm phong hay trong email.
- Thư (cả thư gửi người khác) có thể có nơi gửi (`postedFrom`), do người viết tự chọn trong 63
  tỉnh thành trước sáp nhập 2025 (`domain/provinces.ts`), không dò vị trí. Tên nằm trên con dấu
  ngoài bìa nên, giống tâm trạng, trả về cả khi thư còn niêm phong. Lưu dạng text, không dùng enum DB.
- Thư gửi người khác có thể ẩn danh (`isAnonymous`). Người nhận chỉ nhận `senderName: null`, cả trên
  link lẫn trong email; mọi nơi đưa tên ra ngoài phải đi qua `visibleSenderName()`. DB vẫn giữ
  `senderId` để xử lý khi thư bị lạm dụng. Giới hạn 3 thư mỗi ngày và link ngừng nhận thư áp dụng như thư có tên.
- Thư định danh bằng `id` (không có khoá tự nhiên theo ngày như entry), nên mọi
  truy vấn đều lọc `userId` lấy từ token cộng với `id`.

**Múi giờ:** client tự tính `deliverAt` = 8:00 sáng ngày đã chọn theo giờ của
trình duyệt, gửi lên dạng ISO. Server không cần thư viện múi giờ và giờ mùa hè
được xử lý đúng. Server chỉ kiểm tra khoảng: ít nhất 6 giờ nữa (viết lúc gần
nửa đêm thì 8:00 sáng mai chỉ cách khoảng 8 giờ), nhiều nhất 10 năm. Người viết
đổi múi giờ sau đó thì thư vẫn mở đúng thời điểm UTC đã chốt.

**Mở khoá không phụ thuộc cron:** `status` được tính khi đọc (`deliverAt <= now`),
nên Render ngủ cũng không làm thư mở trễ trong app.

**Email báo thư tới (cron mỗi giờ, phút 05):**

- Không chứa nội dung thư, chỉ có link và thời gian tương đối ("a year ago"),
  vì email kém an toàn hơn app. Không ghi ngày cụ thể vì server không biết múi
  giờ của người nhận; lỗi 403 khi mở sớm cũng trả `deliverAt` dạng ISO để client
  tự format thay vì ghi ngày trong message.
- Bỏ qua thư người dùng đã tự mở trong app.
- "Giành" thư trước khi gửi (`emailSentAt` qua `updateMany ... WHERE emailSentAt
  IS NULL`), nên hai lần chạy không gửi trùng. Gửi lỗi thì trả lại và tăng
  `emailAttempts`, tối đa 5 lần. Trả lại cũng dùng `updateMany` có điều kiện,
  nên thư bị xoá giữa chừng không làm dừng cả lượt gửi. Nếu process chết đúng giữa lúc đã giành và
  lúc gửi, email đó bị mất; chấp nhận được vì thư vẫn mở được trong app.
- Link dùng `FRONTEND_LETTERS_URL`. Với `NODE_ENV=production`, env schema từ chối
  khởi động nếu biến này (hoặc `FRONTEND_RESET_PASSWORD_URL`) còn trỏ về
  `localhost`, để email gửi người dùng thật không chứa link hỏng.

**Phần dùng chung:**

- `MailSender` chuyển từ `auth` sang `src/modules/mail` (`MailModule`), vì `auth`
  và `letters` đều gửi mail.
- `Mood` chuyển sang `src/shared/mood.ts`, để `letters` không phụ thuộc domain
  của `diaries`. `diaries` vẫn export lại dưới tên `DIARY_MOODS` / `DiaryMood`.
- `ThrottlerModule.forRoot` chuyển từ `AuthModule` lên `AppModule`, vì giờ cả
  `auth` và `letters` dùng `ThrottlerGuard`.

**Kiểm tra trên Postgres thật (2026-10-01):** chạy `prisma migrate deploy` toàn bộ
migration lên PGlite (giao thức Postgres), rồi gọi trực tiếp
`PrismaFutureLetterRepository` và `PrismaDiaryEntryRepository`: 14 kịch bản
(ownership, mở một lần, giành email độc quyền, cascade khi xoá user, soft delete,
favorite trên entry đã xoá, `groupBy` stats, viết lại ngày đã xoá, purge) đều đúng.
Nên đưa các kịch bản này vào integration test chạy trên Postgres của CI.

### ADR-004 — Email nhắc check-in hằng ngày (2026-10-08)

**Bối cảnh:** streak và thói quen viết mỗi ngày là cốt lõi của app, nhưng app chưa có
cách nào kéo người dùng quay lại.

**Quyết định:**

- Cài đặt nằm trên `User`: `reminderEnabled` (mặc định tắt), `reminderHour` (0–23,
  mặc định 20), `timeZone` (tên IANA, client gửi lên từ
  `Intl.DateTimeFormat().resolvedOptions().timeZone` mỗi lần lưu), `reminderSentOn`
  (ngày địa phương đã gửi). API: `GET/PUT /users/me/reminder`, nằm ở module mới
  `reminders` (cùng kiểu với `letters`: use case + repository + scheduler).
- Cron mỗi giờ (phút 00, UTC). Gửi khi giờ địa phương **≥** `reminderHour`, hôm nay
  chưa gửi, và hôm nay chưa có entry (chưa xoá mềm). Dùng "≥" thay vì "đúng giờ" để
  lần chạy bị lỡ khi Render ngủ vẫn gửi bù trong cùng ngày.
- Chống gửi trùng giống email báo thư: "giành" ngày bằng `updateMany ... WHERE
  reminderSentOn IS DISTINCT FROM <ngày>`, gửi lỗi thì trả lại giá trị cũ để lần sau
  thử lại. Không giới hạn số lần thử vì mỗi ngày là một lượt mới.
- Múi giờ được kiểm tra bằng `Intl.DateTimeFormat` (không thêm thư viện). Tên không hợp
  lệ trả 400.
- Link trong email dùng `FRONTEND_APP_URL` (`/home` để viết, `/profile` để tắt nhắc).
  Biến này cũng bị env schema chặn trỏ về `localhost` khi `NODE_ENV=production`.

**Hệ quả / giới hạn:**

- Cron chạy trong process: Render free ngủ thì không có lượt chạy nào; người dùng chỉ
  nhận email khi server thức trong khoảng từ giờ hẹn tới hết ngày. Muốn chắc chắn hơn
  thì gọi một endpoint/cron từ bên ngoài (ví dụ cron-job.org) để đánh thức server.
- `findEnabled` quét toàn bộ user bật nhắc mỗi giờ rồi tính giờ địa phương trong app.
  Đủ cho quy mô hiện tại; khi nhiều user hơn có thể lọc sẵn theo UTC offset.

### ADR-005 — Thành tích và huy hiệu tháng

**Bối cảnh:** frontend có trang thành tích (`/achievements`): huy hiệu nhiều cấp
(số trang, kỷ lục streak, trang có ảnh/bài hát, favorite, thư, số mood khác nhau, số lần quay
lại sau khi nghỉ) và huy hiệu tháng (đủ 10 trang trong tháng). Nguyên tắc sản phẩm: không gây
áp lực, huy hiệu đã có thì không mất.

**Quyết định:**

- Module mới `achievements` (domain/application/infrastructure/presentation, cùng kiểu
  `letters`). API: `GET /achievements?date=YYYY-MM-DD` (ngày địa phương hôm nay, kiểm tra như
  `/diaries/streak`) và `POST /achievements/:id/seen` (204, id lạ trả 404).
- Giá trị tính lại từ entry ở mỗi request, giống streak: 1 query lấy mọi entry còn sống (chỉ
  các cột cần) + 1 query đếm thư; luật đếm nằm trong use case. Mốc cấp nằm trong code
  (`achievement-catalog.ts`), không lưu DB.
- Chỉ lưu `UserAchievement(level, seenLevel)`: `level` là mức cao nhất từng đạt để xoá trang
  không làm tụt cấp; `seenLevel` để tag "New" đồng bộ giữa các thiết bị. Ghi "chỉ tăng":
  `createMany skipDuplicates` rồi `updateMany WHERE level < x`, nên 2 request chạy song song
  không thể hạ cấp, không cần transaction.
- `GET` có ghi (nâng `level`) — chấp nhận vì việc ghi là idempotent và chỉ ghi lại điều đã
  suy ra được từ dữ liệu; tách thành bước ghi riêng khi lưu entry sẽ phải nối `diaries` →
  `achievements`, phức tạp hơn mà không lợi gì.
- Huy hiệu tháng **không lưu**: tính từ entry, trả tháng hiện tại + các tháng đạt mục tiêu
  (tháng bị lỡ không trả về).
- Dùng lại `computeStreak` và `parseLocalToday` của `diaries` (hàm thuần), không viết lại.

**Hệ quả / giới hạn:**

- Xoá trang của một tháng cũ có thể làm mất huy hiệu tháng đó. Chấp nhận vì hiếm; nếu cần giữ
  vĩnh viễn thì thêm bảng `UserMonthlyBadge(userId, month)` theo cùng kiểu "chỉ thêm".
- Mỗi lần mở trang đọc mọi entry của user (như streak). Đủ cho quy mô hiện tại; khi lớn hơn có
  thể chuyển phần đếm sang `count`/`groupBy`.
- Chưa đưa thành tích vào file export của tài khoản.

### ADR-006 — Chạy trên AWS serverless, giữ Postgres (2026-12-03)

**Bối cảnh:** backend đang chạy trên Render free. Server ngủ khi không có người dùng (FE phải chờ tới
90 giây để đánh thức), cron trong process bị lỡ lượt (ADR-002, ADR-004). Mục tiêu phụ: thực hành
AWS (DVA-C02, SAA) trên app thật với chi phí gần $0.

**Đã cân nhắc:**

| Phương án | Chi phí/tháng | Sửa code | Lý do không chọn / chọn |
|---|---|---|---|
| 3-tier: ALB + ASG EC2 + RDS | khoảng $60+ (ALB, NAT, RDS chạy theo giờ) | Gần như không | Quá đắt cho project cá nhân. Giữ làm lab SAA, dựng rồi xoá (`infra/lab-3tier/`) |
| Serverless hoàn toàn: Lambda theo từng route + DynamoDB | khoảng $0 | Viết lại tầng dữ liệu | Mất unique constraint, `groupBy`, CAS trên token mà schema đang dựa vào |
| **Lambda chạy cả NestJS + Postgres bên ngoài** | khoảng $0 | Ít | **Chọn** |

**Quyết định:**

- Cả app NestJS chạy trong **một** Lambda (container image) qua **AWS Lambda Web Adapter**:
  `node dist/main.js` chạy nguyên như cũ, không thêm dependency, không cần handler riêng. Tách thành
  nhiều Lambda theo route không mang lại gì cho monolith (ADR §2).
- **HTTP API** (rẻ hơn REST API, đủ tính năng) có throttling ở stage để chặn chi phí khi bị spam.
- **Postgres giữ nguyên** (Neon free, endpoint public), nên Lambda **không vào VPC**: không cần NAT
  Gateway (khoảng $32/tháng), gọi được iTunes/Cloudinary/SMTP trực tiếp.
- Container image thay vì file zip: build Prisma engine và argon2 (native) trên cùng Debian với lúc
  chạy, không phụ thuộc pnpm hay hệ điều hành của máy build, và dùng lại được cho lab 3-tier.
- Secret nằm trong **SSM Parameter Store** (`/mood-diary/*`, gói standard miễn phí), template
  resolve lúc deploy. Không dùng Secrets Manager ($0.40/secret/tháng) vì chưa cần xoay vòng secret tự động.
- Cron trong process tắt trên Lambda (`SCHEDULER_ENABLED=false`), vì Lambda bị đóng băng giữa các
  request. EventBridge Scheduler gọi **chính function API** với `{"job": ...}`; Lambda Web Adapter
  chuyển sự kiện thành `POST /internal/jobs`, `JobsController` chạy đúng scheduler class có sẵn.
  Không tách Lambda riêng cho job vì phải đổi base image và viết handler mới mà không được thêm gì.
  Route được chặn 2 lớp: API Gateway yêu cầu IAM, controller từ chối request có context của API Gateway.
  Retry 2 lần, giao lỗi vào SQS DLQ. Job vốn idempotent nên chạy trùng với cron Render lúc chuyển giao vẫn an toàn.

**Hệ quả / còn mở** (theo thứ tự sẽ làm):

1. Job lỗi bên trong app chỉ được ghi log (lần chạy kế tiếp sẽ thử lại); DLQ chỉ bắt lỗi giao
   sự kiện. Cần alarm trên log lỗi (bước 8).
2. Throttler lưu đếm trong bộ nhớ, mỗi Lambda instance một bộ đếm riêng → chuyển storage sang
   DynamoDB (TTL).
3. Payload Lambda tối đa khoảng 6MB → trình duyệt upload ảnh thẳng lên Cloudinary bằng chữ ký từ backend.
4. Kết nối DB: mỗi Lambda instance giữ một connection. Nếu Neon báo hết connection, đặt
   `connection_limit=1` trong `DATABASE_URL` hoặc dùng pooled endpoint của Neon.
5. Secret resolve lúc deploy nằm trong env của Lambda; nâng lên `SecureString` + đọc lúc runtime khi cần.

**Xem xét lại khi:** lưu lượng đủ lớn để Lambda đắt hơn một instance chạy liên tục, hoặc cần kết
nối DB lâu dài (WebSocket, transaction dài).

### ADR-008 — Trang nhật ký quay về (2026-12-24)

**Bối cảnh:** khi đóng trang, người viết chọn khi nào trang đó quay về: một ngày cụ thể, "một ngày
khó", hoặc chỉ giữ lại. Khi trang quay về, họ viết trả lời cho mình ngày đó.

**Quyết định:** lưu ngay trên `MoodEntry`, không tạo `FutureLetter`. Trang quay về là chính trang đó
(có ảnh, bài hát, mọi lần sửa), không phải bản sao; trang không có chữ cũng quay về được.

- `returnOn` là ngày lịch (DATE), so với hôm nay theo giờ địa phương mà client gửi lên, giống streak.
- `PUT /diaries/:date/return` thay lựa chọn cũ và xoá `returnedAt`. `returnOn` và `onHardDay` loại trừ nhau.
- `GET /diaries/returns?date=` chỉ trả ngày và mood (phong bì). "Ngày khó" trả trang chờ lâu nhất,
  không tính trang của hôm nay. Client tự quyết định khi nào hỏi; server không tự mở trang.
- `POST /diaries/:date/return/open` đánh dấu đã mở. `PUT /diaries/:date/reply` lưu một lời trả lời mỗi trang.
- Viết lại ngày đã xoá thì reset các cột này, cùng quy tắc với favorite (ADR-002).

**Còn mở:** chưa có email báo khi trang quay về; người dùng thấy nó khi mở Today.
