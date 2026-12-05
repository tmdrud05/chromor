# chromor — 프로젝트 가이드 (Claude Code용)

로고(SVG/PNG/텍스트)를 올리면 크롬·홀로그램 등 금속 질감으로 렌더하는 **단일 HTML WebGL2 도구**. 사용자는 한국어로 답변받길 원함.

## 빌드
```
cd src && python3 build.py   # vector,engine,presets,presets_gen,presets_gen_names,presets_gen_ok,export,tools,app.js 를 shell.html의 /*ENGINE*/ 에 합쳐 index.html 생성
```
결과물 index.html 한 파일이 최종 배포물(빌드 시 저장소 루트에도 복사됨 — GitHub Pages 용)(외부 의존: Google Fonts 링크뿐).
배포: GitHub Pages — https://tmdrud05.github.io/chromor/ (main 브랜치 루트 index.html). 예전 claude.ai 아티팩트는 삭제됨.
**작업 방식(사용자 지시)**: 수정 후 빌드(`cd src && python3 build.py`)하고, 루트 index.html 까지 포함해 바로 main 에 반영해 웹을 최신화한다. 별도 확인 PR 없이 진행.

## 테스트 (tests/, playwright chromium + swiftshader)
h.py(open_page 하네스), ui2.py(UI 회귀), sweep.py(전 프리셋 렌더/컨트롤), resp.py(반응형), qa.py(프리셋 후보 QA 렌더).
h.py 는 저장소 기준 상대경로(src/index.html)로 페이지를 엶. 설치된 Playwright 와 브라우저 빌드가 안 맞으면 `CHROMIUM_PATH=/opt/pw-browsers/chromium-*/chrome-linux64/chrome` 처럼 크롬 실행파일 경로를 환경변수로 지정.
필요 패키지: `pip install playwright pillow`. ui2.py 는 tests/jpg.jpg(래스터 샘플)가 필요한데 핸드오프에 포함되지 않았고, `PRESETS.length==103` 기대값은 현재 수치와 다를 수 있음.

## 샘플 로고
app.js SAMPLES: Spark, Tide, Arch, Link (직접 만든 SVG 4개). 주의: tests/qa.py 는 useSample(2) 로 QA 렌더하는데, 예전엔 Monogram 이었고 지금은 Arch — QA 를 다시 돌릴 때 기준이 달라짐.

## 색 이름 점검
tests/colorname.py 가 생성 프리셋의 색 단어(Ruby, Cobalt…)를 실제 렌더 색과 비교(약 5분). 어긋난 198개는 presets_gen_names.js(GEN_RENAME: 후보번호→색 단어)로 교정, 여러 색이 섞인 75개는 'Prismatic'. 생성기/프리셋을 바꾸면 colorname.py 로 다시 측정해 이 표를 갱신.

## 구조 핵심
- presets.js: 손수 만든 프리셋 `[name,cat,{params}]`, `cols()` 헬퍼, DEF 기본값, TUNE/TUNE2, DROP, RECAT, CATEGORIES.
- presets_gen.js: 결정적 생성기 genOne(i) (카테고리 가중 선택 → 부모 프리셋 → 팔레트 교체 → 지터). GEN_PARENTS 는 생성 전의 PRESETS 스냅샷.
- presets_gen_ok.js: QA 통과 인덱스 1280개(GEN_OK). **큐레이티드 프리셋/생성기를 바꾸면 결과가 달라지므로 tests/qa.py 로 gen_ok.json 재생성 필요.**
- app.js: UI·상태·라이브러리(지연 썸네일: IntersectionObserver root=null, `.tb` 고정 비율 래퍼), 자동저장(chromor-session/logo/sample), 비교 핀, 내보내기(타일 렌더, 8K 재시도).
- tools.js: Tools 탭(프로젝트 저장/열기, Share code CS1 — 옛 CHR1 코드도 읽음, 폰트, 배치).
- engine.js/vector.js: WebGL2 렌더 파이프라인, 벡터 분석.

## 사용자 결정 사항 (지킬 것)
- 비엠보스 프리셋은 전부 기본 배경(검정). 엠보스만 판 색 유지, 엠보스는 5종(재질/광택 구분).
- 왜곡(warp) 기능은 렉 때문에 제거됨 — 다시 넣지 말 것.
- 컨트롤 전부 노출(더보기 접기 없음). Satin/Dispersion/Lens fringe 노출.
- 파츠 선택(조각별 프리셋)은 원치 않음.
- 프리셋 이름은 2줄 클램프, 그리드 정렬 깨지지 않게.
- 텍스트 로고 팝업은 터치에서 키보드 자동 열림 금지.
- Look code는 제거하고 Share code 하나로 통합.

## 현재 상태 / 남은 일
- 프리셋 1,339개(수작업 59 + 생성 1,280), 13개 카테고리 + Custom.
- PWA 적용됨(manifest.webmanifest, sw.js 네트워크 우선, icon-*.png 는 루트의 정적 파일). 미완: 실기기 확인(핀치줌, 인스타 길게눌러 저장), 홈 화면 추가 확인. 수작업 59개의 이름은 색 점검 대상이 아님.
