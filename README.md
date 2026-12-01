# HtoG · 관리자 푸시 + 답장 이메일

기존 HtoG_App_v1 웹앱에 추가하는 업데이트입니다. 앱스토어용 프로젝트는 사용하지 않습니다.
실제 발송은 아래 Resend·Supabase 설정을 마친 뒤 시작됩니다. 이 ZIP만 업로드하면 메일까지 발송되지는 않습니다.

## 1. 깃허브에 올릴 파일 · 5개

기존 사이트의 app 폴더 안에서 아래 파일을 교체하거나 추가합니다.

- app/index.html — 교체
- app/app.js — 교체
- app/sw.js — 교체
- app/notification-privacy.html — 새로 추가
- comments-api.js — 저장소 최상위의 기존 파일 교체

기존 app/config.js는 그대로 보관합니다. 이미 입력한 VAPID 공개 키를 지우지 않습니다.
기존 홈페이지 HTML이나 members.js의 주소는 이번에 변경하지 않아도 됩니다.
최상위 comments-api.js는 사진 페이지에서 댓글을 보낼 때 기존 로그인 세션을 사용하도록 연결합니다.
로그인하지 않은 방문자는 계속 익명 댓글을 남길 수 있지만 개인 이메일 알림은 받을 수 없습니다.
배포 뒤 사진 페이지도 새로고침해서 새 API 파일을 불러오세요.
이 ZIP의 app 폴더는 변경 파일만 포함합니다. 기존 app 폴더의 나머지 파일을 삭제하면 안 됩니다.
사진·시리즈·슬라이드·이스터에그와 기존 회원 정보는 유지합니다.
배포 후 앱을 완전히 닫았다 다시 열어주세요.

## 2. Supabase SQL · 한 개 추가

기존 앱 setup/01-app-setup.sql → 02-seed-gallery.sql → 03-photo-storage.sql까지 실행한 프로젝트에서:

`setup/04-notification-channels.sql` 내용을 SQL Editor에 붙여넣고 Run 합니다.
기존 앱 테이블을 아직 만들지 않았다면 원래 ZIP의 01~03부터 실행해주세요.
기존 테이블은 삭제하지 않으며 새 이메일 수신 설정·발송 기록을 추가합니다.
프로젝트 데이터 백업 후 적용해주세요.

이메일과 새 작업 푸시는 새 사용자에게 기본으로 꺼져 있습니다.
이전 버전에서 사용자가 저장한 새 작업 구독 설정은 유지합니다.
관리자 확인 요청 푸시는 관리자 계정의 기기에서 허용해야 합니다.
예전 answers 설정은 호환용으로 남지만 개인 답장 푸시는 발송하지 않습니다.

사용자는 /app/#me → 알림 설정에서 이메일이나 새 작업 푸시를 선택하고 ‘알림 종류 저장’을 누릅니다.
이메일은 가입한 인증 이메일로만 보내며, 켜기 전에 생긴 답장 알림을 소급 발송하지 않습니다.
이메일 수신은 앱을 설치하지 않고 Safari에서 설정해도 됩니다.
로그인한 회원이 남긴 댓글부터 개인 답장 알림을 받을 수 있습니다. 예전 익명 댓글의 작성자를 추측해서 연결하지 않습니다.

## 3. Resend 연결 · 처음 한 번

1. https://resend.com 에서 계정을 만듭니다.
2. Domains에서 htog.art를 추가합니다.
3. Resend가 표시하는 DNS 레코드를 도메인 DNS 관리 화면에 그대로 추가하고 Verified 상태가 되는지 확인합니다.
   기존 홈페이지용 A/CNAME이나 메일용 레코드는 임의로 지우지 않습니다.
4. API Keys에서 발송용 키를 만듭니다. 키는 아래 Supabase 서버 설정에만 넣습니다.

보내는 주소 예시: `HtoG <notifications@htog.art>`
실제 발송 주소의 도메인은 Resend에서 인증한 도메인과 맞아야 합니다.
다른 서브도메인을 인증했다면 해당 서브도메인의 발신 주소로 바꿉니다.
인증 전 테스트용 주소에는 수신 대상 제한이 있을 수 있으므로 실제 회원 발송 전에 도메인을 인증해주세요.
무료/유료 한도와 현재 사용량은 Resend의 Billing 화면에서 확인합니다.

## 4. Supabase 알림 함수

이번 함수 하나가 이벤트 종류에 따라 이메일 또는 푸시를 선택합니다.
이미 htog-push 함수를 만든 경우 같은 이름으로 업데이트하면 됩니다.

### 브라우저에서 배포

Supabase → Edge Functions → htog-push → 편집 화면에서
`supabase/functions/htog-push/index.ts` 전체 내용을 붙여넣고 배포합니다.
처음이라면 새 함수를 htog-push라는 이름으로 만듭니다.
이 index.ts는 필요한 코드를 한 파일에 모두 담았습니다. 별도 helper 파일을 만들 필요가 없습니다.
함수의 JWT verification은 끕니다. 대신 코드가 32자 이상의 x-htog-secret 헤더를 확인합니다.

### CLI를 사용하는 경우

```sh
supabase login
supabase link --project-ref iixlkjeidlokmlyoarhp
supabase functions deploy htog-push --no-verify-jwt
```

### 서버 비밀값

Supabase → Edge Functions → Secrets에 넣습니다.

| 이름 | 넣을 값 |
|---|---|
| RESEND_API_KEY | Resend의 발송용 API 키 |
| HTOG_MAIL_FROM | HtoG <notifications@htog.art> 또는 인증한 주소 |
| HTOG_SITE_URL | https://htog.art |
| HTOG_WEBHOOK_SECRET | 아래에서 만든 비밀 문자열 |
| VAPID_PUBLIC_KEY | 푸시 공개 키 |
| VAPID_PRIVATE_KEY | 푸시 비밀 키 |
| VAPID_SUBJECT | mailto:hoon.to.graphy.4@gmail.com |

메일 발송은 RESEND_API_KEY·HTOG_MAIL_FROM·웹훅 비밀값이 있으면 사용할 수 있습니다.
푸시 키를 아직 설정하지 않아도 이메일은 동작합니다. 푸시만 설정되어 있어도 관리자 푸시는 동작합니다.
SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY는 호스팅된 함수에 기본 제공되는 서버 환경값을 사용합니다.

푸시 키와 웹훅 비밀값을 아직 만들지 않았다면 Node.js가 설치된 컴퓨터에서:

```sh
node setup/generate-push-keys.mjs
```

이미 키를 만들어 사용 중이라면 다시 생성해서 바꾸지 않습니다.
PUBLIC KEY만 기존 app/config.js의 vapidPublicKey에도 입력하고 사이트에 올립니다.
PRIVATE KEY·RESEND_API_KEY·WEBHOOK SECRET·service_role은 깃허브나 공개 JS에 넣으면 안 됩니다.
키를 채팅으로 보낼 필요도 없습니다.

### 웹훅

Supabase → Database → Webhooks에 아래 연결을 한 개만 만듭니다.
이미 같은 테이블의 htog-push 웹훅이 있다면 새로 추가하지 않고 확인합니다.

- 테이블: public.htog_app_events
- 이벤트: INSERT만
- 방식: HTTP POST
- URL: https://iixlkjeidlokmlyoarhp.supabase.co/functions/v1/htog-push
- 헤더 Content-Type: application/json
- 헤더 x-htog-secret: 서버 HTOG_WEBHOOK_SECRET과 같은 값

## 5. 관리자 아이폰 푸시 켜기

1. Safari에서 https://htog.art/app/ 열기 → 공유 → 홈 화면에 추가.
2. 홈 화면의 HtoG 아이콘으로 실행하고 관리자 계정으로 로그인.
3. 내 공간에서 ‘새 질문·댓글 확인 요청을 푸시로 받기’를 켜고 설정 저장.
4. ‘이 기기 알림 켜기’ → 알림 허용.

이후 새 질문·댓글이 들어오면 관리자에게 일반적인 도착 안내를 보냅니다.
새 사진·시리즈는 구독을 켠 사람에게만 푸시하며 이메일로는 보내지 않습니다.
사진을 여러 장 공개할 때 기존 Studio의 묶음 공개 버튼을 쓰면 소식 한 건으로 처리합니다.
일반 방문자에게 설치나 푸시 허용을 강요할 필요는 없습니다.

## 6. 답장 이메일 자동 재시도 · 권장

이벤트가 생길 때는 웹훅으로 즉시 발송을 시도합니다.
일시적인 오류로 실패한 메일도 다시 확인하려면 Supabase Cron을 한 번 설정합니다.

Dashboard → Integrations → Cron(또는 Jobs) → Create job:

- 이름: htog-reply-email-retry
- 주기: `*/5 * * * *` (5분마다)
- 유형: HTTP request / POST
- URL: 위와 같은 htog-push URL
- 헤더 Content-Type: application/json
- 헤더 x-htog-secret: 같은 HTOG_WEBHOOK_SECRET
- 본문: `{"retry_pending":true}`
- 요청 시간 제한을 지정할 수 있다면 120초로 설정

한 번에 최대 15건을 확인하고 성공한 메일은 다시 보내지 않습니다.
Cron 호출은 Supabase의 함수·DB 사용량에 포함됩니다.
Cron을 연결하지 않으면 최초 웹훅 발송과 수동 재시도만 동작합니다.
이 재시도 작업은 답장 이메일용입니다. 푸시 실패 이벤트는 아래 방법으로 다시 시도할 수 있습니다.

## 7. 실제 확인 순서

실제 회원 계정 두 개(관리자·일반 사용자)로 확인합니다.

1. 일반 사용자: 알림 설정에서 답장 이메일을 켜고 저장.
2. 일반 사용자: 비밀 질문 또는 로그인한 상태의 댓글 작성.
3. 관리자: 새 질문·댓글의 OS 푸시와 앱 알림함 확인.
4. 관리자: 기존 관리 페이지에서 답장 작성.
5. 작성자: 자기 이메일에 도착 안내가 오는지, 제목·본문·답변 내용이 담기지 않는지 확인.
6. 메일 링크: 로그인한 뒤 자신의 내 공간과 답장 확인. 앱 설치 없이도 열립니다.
7. 이메일 수신 해제 후 새 답장을 달았을 때 메일이 발송되지 않는지 확인.
8. 새 시리즈 공개 시 새 작업 푸시 구독을 켠 사람에게만 알림이 오는지 확인.

회원가입 인증 메일이 아직 준비되지 않았다면 아래 SMTP 연결도 해주세요.
공개 회원 가입에서는 이메일 확인을 임의로 끄는 대신 발송 서비스를 연결하는 방향으로 진행합니다.

## 8. 같은 Resend를 회원가입 인증 메일에도 쓰기

답장 이메일 함수와 Supabase Auth의 인증 메일은 별도 경로입니다.
Resend 계정과 인증 도메인은 함께 사용할 수 있습니다.

Supabase → Authentication → Email(또는 Notifications) → SMTP Settings에서 Custom SMTP를 설정합니다.

- Host: smtp.resend.com
- Port: 465
- Username: resend
- Password: Resend API 키
- Sender email: notifications@htog.art 또는 인증한 도메인의 주소
- Sender name: HtoG

기존 사이트의 인증 콜백 주소·메일 템플릿은 그대로 유지합니다.
가입 메일·재설정 메일을 실제 주소로 확인해주세요.
이메일 본문 템플릿을 바꾸지 않아도 발송 서비스만 연결할 수 있습니다.

## 오류 확인

Edge Functions → htog-push → Invocations에서 HTTP 상태와 결과를 봅니다.

- email_not_configured: Resend API 키·발신 주소 미설정.
- push_not_configured: VAPID 공개/비밀 키·연락처 미설정.
- not_queued: 수신 동의 전에 생성됐거나 이메일 대상이 아닌 이벤트.
- email_sent: 발송 서비스가 요청을 접수함. 실제 배달 여부는 Resend 로그에서 확인.
- email_failed: htog_reply_email_jobs의 last_error와 Resend 로그 확인.
- opted_out / email_cancelled: 수신 해제·이메일 미인증·이메일 변경 등으로 발송하지 않음.
- reply_changed: 해당 답장이 수정되거나 삭제되어 이전 알림은 취소.
- busy: 다른 요청이 처리 중. 5분 임대가 지난 뒤 다시 시도.
- uncertain: 최초 발송 시도 후 23시간이 지나 재발송을 멈춤. Resend 로그를 먼저 확인.

수동 재시도 본문:

```json
{"event_id":"htog_app_events 행의 UUID"}
```

위 웹훅 URL과 같은 비밀 헤더를 사용합니다.
Resend는 같은 키를 24시간 동안 중복 처리하지 않으며, DB에도 성공 기록을 남깁니다.
발송 중 장애가 난 오래된 작업은 중복을 피하려고 23시간 이후 자동 전송을 멈춥니다.
uncertain/sent 기록을 무조건 지우고 재전송하면 중복 메일이 생길 수 있습니다.

메일과 잠금 화면에는 비밀글 제목·본문·답변을 담지 않습니다.
이메일 주소와 일반 안내문이 중복 방지용 서버 기록에 저장되며 일반 회원에게 공개되지 않습니다.
이메일 알림을 켜는 UI 옆에 개인정보 안내 링크를 추가했습니다.
기존 회원 개인정보 안내 페이지도 실제 Resend 이용·보관 정책과 일치하도록 검토해주세요.

## 검증과 한계

로컬 PostgreSQL에서 SQL 적용·재실행, 수신 동의, RLS, 중복 방지·처리 임대, 수정/삭제된 답장 취소를 테스트했습니다.
모의 발송 테스트로 인증된 가입 주소만 사용, 다른 사람의 주소 주입 차단, 메일/푸시 분리와 새 작업 옵트인을 확인했습니다.
실제 사이트 배포·Supabase 프로젝트 설정·DNS 인증·메일 배달·아이폰 푸시 수신은 이 작업에서 대신 완료하지 않았습니다.
관리자 계정이나 발송 키에 접근하지 않았고 테스트 메일도 실제로 보내지 않았습니다.

## 공식 문서

- https://resend.com/docs/send-with-supabase-smtp
- https://resend.com/docs/dashboard/emails/idempotency-keys
- https://supabase.com/docs/guides/cron/quickstart
- https://supabase.com/docs/guides/functions/examples/send-emails
