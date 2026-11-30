HtoG — 회원 기능과 About Q&A

이 ZIP은 기존 HtoG 사이트에 합쳐서 사용하는 업데이트입니다.
사진·gallery.js·기존 댓글 파일은 포함하거나 덮어쓰지 않습니다.
Project URL과 공개용 키는 사용자가 제공한 값으로 이미 연결했습니다.

들어 있는 기능
• 이메일/비밀번호 회원가입과 이메일 인증
• 로그인 유지, 이 기기에서 로그아웃, 인증 메일 재발송
• 비밀번호 재설정 메일, 새 비밀번호 저장, 로그인 후 비밀번호 변경
• 별명 저장 및 변경
• About의 Q&A: 로그인 후 질문, 공개/비밀 선택
• 공개 질문: 관리자 확인 후 공개, 이메일은 공개하지 않음
• 비밀 질문: 제목·별명·내용·답변 모두 작성자와 관리자만 조회
• 내 계정에서 본인 질문·답변 확인, 공개/비밀 변경, 질문 삭제
• 비밀→공개 변경 시 재승인, 기존 답변도 함께 공개될 수 있음을 확인
• Q&A 관리자 화면: 확인 대기/전체/비밀/공개 필터, 답변·승인·보류·삭제
• 회원 탈퇴: 계정·프로필·본인 Q&A/답변 삭제. 관리자 계정 탈퇴는 제외
• 기본 개인정보 안내 및 가입 동의 칸

1. SQL 실행
기존 댓글 기능의 comments-setup.sql을 실행한 프로젝트에서 진행하세요.
이미 댓글 기능을 설정했다면 그대로 다음 단계로 진행합니다.
Supabase > SQL Editor > New query에서 members-setup.sql 전체를 실행하세요.
Success. No rows returned가 나오면 정상입니다.
htog_profiles / htog_questions와 전용 함수·권한을 만듭니다.
기존 htog_comments의 내용과 공개 상태는 변경하지 않습니다.
기존 htog_comment_admins에 등록된 관리자가 Q&A도 관리합니다.

2. 인증 설정
Supabase의 Authentication 설정에서 이메일 가입과 신규 가입을 허용하세요.
이메일 인증(Confirm email)은 켠 상태로 운영하세요.
비밀번호 최소 길이를 10자 이상으로 설정하는 것을 권장합니다.
Authentication > URL Configuration에서 설정하세요.
Site URL: https://htog.art
Redirect URLs에는 다음 세 주소를 등록하세요.
https://htog.art/auth-callback.html
https://htog.art/auth-callback.html?purpose=confirm
https://htog.art/auth-callback.html?purpose=recovery
www나 Netlify의 임시 주소를 별도로 사용할 때에는 실제 사용할 주소도 등록해야 합니다.
운영 테스트는 htog.art 한 주소로 통일하는 것이 편합니다.

3. 인증 메일 연결 — 일반 방문자 가입 전에 필요
Supabase 기본 메일은 테스트용으로 팀원 이메일만 허용하며 현재 시간당 2통 제한이 있습니다.
Authentication의 이메일/SMTP 설정에서 별도 SMTP 발송 서비스를 연결하세요.
메일 서비스의 호스트·포트·사용자명·SMTP 비밀번호·발신 주소는 해당 서비스 설정을 사용합니다.
SMTP 비밀번호와 secret/service_role 키를 이 ZIP의 브라우저 파일에 넣지 마세요.
메일 서비스에서 발신 도메인 확인을 요구하면 안내된 DNS 레코드를 설정해야 합니다.
메일 발송 서비스의 무료 한도 및 Supabase Auth의 발송 제한은 별개입니다.
인증 메일과 비밀번호 재설정 메일이 모두 도착하는지 확인하세요.
메일 설정 전에는 일반 방문자용 회원가입을 공개하지 마세요.

4. 파일 넣고 배포
기존 사이트 폴더에 이 ZIP의 .html / .js / .css 파일을 복사하고, 기존 방식으로 Netlify에 배포하세요.
supabase-client.js도 반드시 함께 넣어주세요. 브라우저용 SDK를 동봉해 외부 CDN에 의존하지 않습니다.
about.html과 about-ko.html은 현재 htog.art에서 가져온 페이지에 Q&A 연결만 추가한 파일입니다.
이후 About을 더 수정했다면 덮어쓰는 대신 아래 연결을 직접 추가하세요.

각 About </head> 위:
<link rel="stylesheet" href="members.css?v=20261130-1" />
<script src="members-config.js?v=20261130-1" defer></script>
<script src="supabase-client.js?v=20261130-1" defer></script>
<script src="members.js?v=20261130-1" defer></script>
<script src="qna.js?v=20261130-1" defer></script>

각 About </main> 위:
<section class="qna-section" id="qna" data-qna></section>

회원 로그인 상태를 다른 페이지의 헤더에도 표시하려면 위 다섯 줄 중 qna.js를 제외한 네 줄을 그 페이지 </head> 위에 추가하세요.
이번 ZIP은 About과 새 회원 관련 페이지에만 계정 링크를 추가합니다.
기존 사진 감상 댓글/관리 페이지의 로그인 방식은 그대로 유지됩니다.
SQL·README·THIRD_PARTY_NOTICES는 서버에 공개하지 않아도 기능이 동작합니다.

5. 사용 주소
회원가입/로그인/내 질문: https://htog.art/account.html
회원가입 탭 바로 열기: https://htog.art/account.html?mode=signup
질문 남기기: https://htog.art/about-ko.html#qna
Q&A 관리: https://htog.art/qna-admin.html
기존 사진 감상 댓글 관리: https://htog.art/comments-admin.html
관리자는 기존 Supabase 관리자 이메일/비밀번호로 account.html에서 로그인하세요.
관리자로 확인되면 내 계정에 Q&A 관리 링크가 표시됩니다.
About 영문/한국어 소개는 유지하며 Q&A와 회원 화면은 한국어로 제공됩니다.

6. 권한과 사용 방식
공개 목록은 is_private=false AND approved=true인 질문만 조회합니다.
화면에서만 숨기는 것이 아니라 DB RLS로 작성자/관리자 외 비밀 글 접근을 막습니다.
방문자/일반 회원은 테이블에 직접 질문을 추가·수정·삭제할 수 없고 허용된 함수만 호출합니다.
작성자는 본인 질문의 공개/비밀 변경과 삭제만 할 수 있고, 답변/승인/작성자 지정은 할 수 없습니다.
관리자는 답변과 승인 상태를 바꿀 수 있지만 비밀 글을 공개 글로 바꿀 수 없습니다.
비밀 질문에 '확인 완료'를 눌러도 공개되지 않습니다.
공개 질문의 답변도 승인 전에는 작성자와 관리자에게만 보입니다.
별명을 바꾸면 새 질문부터 반영됩니다. 이전 글의 별명은 그대로입니다.
질문 편집·이미지 첨부·소셜 로그인·답변 알림 메일은 이번 버전에 포함하지 않습니다.

7. 가입/재설정 링크
PKCE 방식을 사용합니다. 가입 또는 재설정을 요청한 같은 브라우저에서 메일 링크를 열어주세요.
다른 기기나 다른 브라우저에서 열면 확인되지 않을 수 있습니다. 원래 브라우저에서 새 메일을 요청하면 됩니다.
비밀번호 재설정 링크는 auth-callback.html에서 새 비밀번호 입력으로 연결됩니다.
이메일 링크 오류나 만료 때는 입력 화면 대신 재요청 안내를 보여줍니다.
로그인 유지 정보는 브라우저 저장소에 저장되므로 공용 기기에서는 로그아웃하세요.

8. 삭제 안내
회원 탈퇴 시 해당 auth.users 계정과 연결된 프로필 및 Q&A/답변을 삭제합니다.
탈퇴 기능은 기존 회원 이메일/비밀번호를 확인한 뒤 실행하고 최종 확인창을 표시합니다.
관리자는 실수로 관리 권한을 없애지 않도록 이 화면에서 탈퇴할 수 없습니다.
기존 사진 감상 댓글은 익명 별명으로 저장되어 계정과 연결되지 않으므로 탈퇴 시 자동 삭제되지 않습니다.
SQL을 직접 호출하는 경우에도 자기 계정만 삭제할 수 있고 다른 계정의 ID는 입력받지 않습니다.
공개 글을 다른 사람이 저장한 복사본까지 삭제할 수는 없습니다.

9. 공개 전 직접 확인
본인과 다른 이메일 두 계정, 로그아웃 창을 사용하세요.
• 가입 → 인증 → 로그인 → 별명 변경 → 재로그인
• 공개 질문: 작성자는 즉시 확인, 다른 사람에게는 승인 전 미노출
• 비밀 질문: 다른 계정/로그아웃 창에서 제목·내용·답변 미노출
• 관리자 비밀 질문 답변과 확인 완료 후에도 공개 목록 미노출
• 비밀→공개 변경은 관리자 재승인 전 미노출
• 공개→비밀 변경 후 새로 조회한 공개 목록에서 미노출
• 질문 삭제와 탈퇴 시 본인 데이터 삭제
• 비밀번호 재설정 메일 → 링크 → 새 비밀번호 로그인
• 기존 사진 슬라이드/사진 감상 댓글은 기존처럼 동작
이미 방문자 브라우저에 표시되었거나 복사된 공개 글은 공개 범위 변경 후에도 그 복사본이 남을 수 있습니다.

검증 범위
임시 PostgreSQL 환경에서 익명/작성자/타 회원/관리자의 접근, 직접 ID 조회,
권한 상승 방지, 공개 전환 재승인, 관리자 비밀 답변, 질문/계정 삭제를 검사했습니다.
DOM 기반 화면 검사로 가입/로그인/인증/재설정 연결, 비밀 제출, 실패 원문 유지,
별명·비밀번호 변경, 관리자 답변, 로그아웃 시 비밀 데이터 제거를 확인했습니다.
실제 프로젝트의 SQL 실행과 SMTP 설정, 실제 이메일 송수신 및 Safari 화면 검증은 별도로 필요합니다.

개인정보 안내
member-privacy.html은 이 기능에서 실제 처리하는 정보와 삭제 범위를 설명합니다.
공개 운영 전에 본인이 선택한 Supabase 처리 지역, SMTP 발송 사업자와 연락 방법을 실제 설정에 맞춰 보완하세요.
현재 페이지는 데이터 처리 지역이나 메일 사업자를 임의로 단정하지 않습니다.

사용 라이브러리
Supabase JS 2.119.2 (동봉된 supabase-client.js). 수정용 앱 코드는 별도 .js 파일에 줄바꿈해 두었습니다.
공식 문서:
https://supabase.com/docs/guides/auth/passwords
https://supabase.com/docs/guides/auth/sessions/pkce-flow
https://supabase.com/docs/guides/auth/auth-smtp
https://supabase.com/docs/guides/database/postgres/row-level-security
