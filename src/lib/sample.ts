export const SAMPLE = `---
title: md-to-slide 예제
animation: float
transition: float
---

<!-- background: linear-gradient(135deg, var(--bg) 45%, color-mix(in srgb, var(--accent) 35%, var(--bg))) -->

# md-to-slide

마크다운으로 만드는 **슬라이드**

미리보기의 ▶로 발표를 시작합니다 {font-size: 24px}

---

## 기본 문법

- \`---\`만 있는 줄에서 슬라이드가 나뉩니다
- **굵게**는 메인 색, *기울임*과 \`코드\`도 됩니다
- [링크](https://commonmark.org/help/)는 새 탭에서 열립니다
- 리스트 항목과 표의 행은 발표할 때 **하나씩** 떠오릅니다

---

## 줄 스타일

줄 끝에 \`{키: 값}\`을 붙이면 그 줄만 바뀝니다

- 글자 색 {color: #3b82f6}
- 글자 크기 {font-size: 40px}
- 굵기 {font-weight: 800}
- 배경 {background: rgb(255 138 31 / 0.25)}
- 떠오르지 않는 줄 {animation: none}

오른쪽 정렬 {align: right}

---

<!-- align: left, color: #2f9e8f -->

## 페이지 스타일

이 슬라이드만 **왼쪽 정렬**, **청록색**입니다

\`\`\`md
<!-- align: left, color: #2f9e8f -->
\`\`\`

| 키 | 값 |
| --- | --- |
| \`align\` | left, center, right |
| \`color\` | 그 슬라이드의 메인 색 |
| \`animation\` | float, none |
| \`transition\` | float, none |
| \`font\` | docs/fonts/의 파일 이름 |

---

<!-- background: linear-gradient(160deg, color-mix(in srgb, #3b82f6 30%, var(--bg)), var(--bg) 70%) -->

## 배경

슬라이드 첫 줄의 주석에 색이나 그라데이션을 씁니다

\`\`\`md
<!-- background: #1a1a2e -->
<!-- background: linear-gradient(135deg, #111, #335) -->
\`\`\`

배경 이미지는 지원하지 않습니다 {font-size: 22px}

---

<!-- columns: 6:4 -->

## 2단 나누기

<!-- column -->

- \`<!-- column -->\` 두 줄로 나눕니다
- 첫 줄 앞은 전체 폭입니다
- 비율은 \`columns\`로 정합니다

<!-- column -->

\`\`\`md
<!-- columns: 6:4 -->
## 제목

<!-- column -->
왼쪽

<!-- column -->
오른쪽
\`\`\`

---

## 이미지

편집기에 **붙여넣거나 끌어놓으면** \`docs/images/\`에 저장되고 링크가 들어갑니다

\`\`\`md
![설명](images/photo.png)
![설명](images/photo.png){width: 60%, align: center}
\`\`\`

먼저 문서를 열거나 새 파일을 만드세요

---

## 표와 인용

| 키 | 동작 |
| --- | --- |
| Space, →, 클릭 | 다음 |
| ← | 이전 |
| Esc | 종료 |

> 미리보기와 PDF에는 모든 항목이 보입니다

---

## frontmatter

파일 맨 위에 쓰면 모든 슬라이드에 적용됩니다

\`\`\`yaml
---
title: 발표 제목
theme: dark        # dark, light
align: center      # left, center, right
animation: float   # none, float
transition: float  # none, float
color: "#ff8a1f"   # 메인 색
font: MyFont.ttf   # docs/fonts/의 파일
---
\`\`\`

---

<!-- animation: none -->

### 코드

\`\`\`js
const hello = { color: 'literal' }
\`\`\`

"열기"나 "새 파일"로 내 문서를 편집합니다

"PDF 내보내기"로 저장합니다 {font-size: 24px}
`
