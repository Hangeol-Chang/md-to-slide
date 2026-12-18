# md-to-slide

마크다운 폴더를 열어 슬라이드로 보고 발표하는 웹페이지. 데스크톱 Chrome/Edge 전용.

## 실행

```sh
npm install
npm run dev     # 터미널에 나온 주소를 Chrome/Edge에서 연다
npm test
npm run build
```

## 사용

- "폴더 열기"로 폴더를 고르면 그 폴더의 `.md` 파일(하위 폴더 제외)을 편집합니다. 입력하면 자동 저장되고, `Ctrl+S`로 바로 저장합니다. 파일은 UTF-8이어야 합니다.
- 이미지를 붙여넣거나 끌어놓으면 `images/`에 저장되고 링크가 들어갑니다.
- 미리보기의 ▶로 그 슬라이드부터 발표합니다. `Space`, `→`, 클릭은 다음, `←`는 이전, `Esc`는 종료.
- "PDF 내보내기"는 인쇄 창을 엽니다. 대상을 "PDF로 저장"으로 고르세요.

## 슬라이드 나누기

`---`만 있는 줄에서 나뉩니다 (코드 블록 안은 제외).

## frontmatter

파일 맨 위에 씁니다. frontmatter 값은 화면의 선택보다 우선합니다.

| 키 | 값 | 기본값 |
| --- | --- | --- |
| `title` | 탭 제목 | 파일 이름 |
| `theme` | `dark`, `light` | 화면의 선택 |
| `align` | `left`, `center`, `right` | `center` |
| `animation` | `none`, `float` (리스트 항목, 표의 행) | `none` |
| `color` | 메인 색. `"#ff8a1f"`처럼 따옴표로 | 주황 |

## 줄 스타일

줄 끝에 `{width: 30%, color: #FFFFFF}`처럼 씁니다. 문단, 제목, 리스트 항목, 표의 행, 바로 앞의 이미지에 적용됩니다.

| 키 | 값 |
| --- | --- |
| `width`, `font-size` | `30%`, `24px`, `1.5em` 등 |
| `color`, `background` | `#hex`, 색 이름, `rgb()`, `hsl()` |
| `font-weight` | `100`~`900`, `normal`, `bold` |
| `align` | `left`, `center`, `right` |
| `animation` | `float`, `none` |
