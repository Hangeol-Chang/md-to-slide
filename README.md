# md-to-slide

마크다운 문서를 슬라이드로 보고 발표하는 웹페이지. 데스크톱 Chrome/Edge 전용.

## 실행

```sh
npm install
npm run dev     # 터미널에 나온 주소를 Chrome/Edge에서 연다
npm test
npm run build
npm run preview # 빌드 결과를 연다
```

파일 읽기·쓰기는 `npm run dev`나 `npm run preview`의 서버가 합니다. 빌드된 파일만 열어서는 동작하지 않고, `localhost` 주소로만 접근할 수 있습니다.

### 리버스 프록시 뒤에서 실행

| 환경 변수 | 설명 |
| --- | --- |
| `BASE_PATH` | 하위 경로로 서비스할 때 `/slides/`처럼. 빌드와 실행에 모두 필요합니다. 기본값 `/` |
| `PROXY_SECRET` | 설정하면 `x-proxy-secret` 헤더가 같은 요청은 `localhost`가 아니어도 문서에 접근합니다. 프록시에서 사용자를 인증해야 합니다. |

## 사용

- 문서와 이미지는 이 저장소의 `docs/`에 저장됩니다(git 제외). 다른 곳의 문서는 `docs/`에 직접 복사해 넣습니다.
- "열기"를 누르면 `docs/`의 `.md` 파일(하위 폴더 제외) 목록이 나옵니다. "새 파일"로 새 문서를 만듭니다. 입력하면 자동 저장되고, `Ctrl+S`로 바로 저장합니다. 파일은 UTF-8이어야 합니다.
- "예시 문서 보기"는 기능을 보여 주는 예시를 엽니다. 예시에 쓴 내용은 저장되지 않습니다.
- 목록의 휴지통 버튼은 확인 후 문서를 영구 삭제합니다(휴지통 없음). 그 문서가 쓰던 이미지는 남습니다.
- 이미지를 붙여넣거나 끌어놓으면 `docs/images/`에 저장되고 링크가 들어갑니다.
- 미리보기의 ▶로 그 슬라이드부터 발표합니다. `Space`, `→`, 클릭은 다음, `←`는 이전, `Esc`는 종료.
- "PDF 내보내기"는 인쇄 창을 엽니다. 대상을 "PDF로 저장"으로 고르세요.

## 글꼴

ttf, otf, woff, woff2 파일을 `docs/fonts/`에 복사하거나, 화면에 끌어놓거나, "글꼴 추가"로 넣습니다. `font: 파일이름.ttf`를 frontmatter(전체) 또는 페이지 스타일 주석(그 슬라이드)에 씁니다. 불러올 수 없으면 Pretendard로 보입니다. 코드는 항상 Pretendard입니다.

## 슬라이드 나누기

`---`만 있는 줄에서 나뉩니다 (코드 블록 안은 제외).

## 2단 나누기

`<!-- column -->` 줄을 두 번 쓰면 첫 번째 뒤는 왼쪽 단, 두 번째 뒤는 오른쪽 단이 됩니다. 그 앞의 내용은 전체 폭입니다.

```md
<!-- columns: 6:4 -->
## 제목

<!-- column -->
- 왼쪽

<!-- column -->
![](images/a.png)
```

비율은 페이지 스타일의 `columns`로 정하고, 없으면 1:1입니다. 단 안의 글은 왼쪽 정렬입니다. 이미지는 원래 크기로 보이고, 단보다 크면 줄어듭니다.

## 편집

미리보기에서 슬라이드를 누르면 커서가 그 페이지의 첫 내용 줄 끝으로 갑니다. 지금 편집 중인 슬라이드를 누르면 커서는 그대로입니다.

| 단축키 (macOS는 Cmd) | 서식 |
| --- | --- |
| `Ctrl+B` | 굵게 |
| `Ctrl+I` | 기울임 |
| `Ctrl+Shift+X` | 취소선 |
| `Ctrl+E` | 인라인 코드 |
| `Ctrl+K` | 링크 |

이미 서식이 있으면 지웁니다.

## frontmatter

파일 맨 위에 씁니다. frontmatter 값은 화면의 선택보다 우선합니다. 툴바에서 슬라이드 디자인을 바꾸면 이미 있는 `theme`과 `color`를 새 디자인의 값으로 고쳐 씁니다 (없는 키는 더하지 않음).

| 키 | 값 | 기본값 |
| --- | --- | --- |
| `title` | 탭 제목 | 파일 이름 |
| `theme` | `dark`, `light` | 화면의 선택 |
| `align` | `left`, `center`, `right` | `center` |
| `animation` | `none`, `float` (리스트 항목, 표의 행, 하위 제목) | `float` |
| `color` | 메인 색. `"#ff8a1f"`처럼 따옴표로 | 주황 |
| `font` | `docs/fonts/`의 파일 이름 (`MyFont.ttf`) | Pretendard |

## 페이지 스타일

슬라이드의 첫 줄(빈 줄 제외)에 `<!-- background: #1a1a2e, align: left -->`처럼 쓰면 그 슬라이드에만 적용되고 frontmatter보다 우선합니다. 줄 스타일은 그 줄에서 더 우선합니다. HTML 주석은 슬라이드에 보이지 않습니다.

| 키 | 값 |
| --- | --- |
| `background` | 색, `linear-gradient()` 등의 그라데이션 (이미지는 안 됨) |
| `color` | 그 슬라이드의 메인 색 |
| `align` | `left`, `center`, `right` |
| `animation` | `float`, `none` |
| `font` | `docs/fonts/`의 파일 이름 |
| `columns` | 2단의 비율, `6:4`처럼 |

## 줄 스타일

줄 끝에 `{width: 30%, color: #FFFFFF}`처럼 씁니다. 문단, 제목, 리스트 항목, 표의 행, 바로 앞의 이미지에 적용됩니다.

| 키 | 값 |
| --- | --- |
| `width`, `font-size` | `30%`, `24px`, `1.5em` 등 |
| `color`, `background` | `#hex`, 색 이름, `rgb()`, `hsl()` |
| `font-weight` | `100`~`900`, `normal`, `bold` |
| `align` | `left`, `center`, `right` |
| `animation` | `float`, `none` |
