# ⚾ 픽셀 베이스볼

2D 도트(픽셀아트) 스타일의 간단한 3이닝 야구 게임입니다.

- **나의 팀 선택**: 8개 팀 중 고르거나 팀 이름을 직접 입력 (색상은 선택한 팀 기준)
- **상대 팀**: 나의 팀을 제외한 팀 중 랜덤
- **응원석**: 1루 쪽은 나의 팀 팬, 3루 쪽은 상대 팀 팬. 현수막·응원단장·깃발·응원봉·말풍선·파도타기!
- **초(수비)**: 1·2·3으로 구종(직구/커브/체인지업) 선택 → 조준점이 존 안에 있을 때 클릭
- **말(공격)**: 공이 존에 들어올 때 스페이스/클릭으로 스윙 (타이밍이 좋을수록 장타)
- 경기 결과는 Supabase `games` 테이블에 저장되고 타이틀 화면에 최근 기록이 표시됩니다.

## 실행

빌드 없는 정적 사이트입니다. 아무 정적 서버로 열면 됩니다.

```bash
npx serve .
```

## 구성

| 파일 | 역할 |
| --- | --- |
| `index.html`, `style.css` | 화면 / 메뉴 |
| `src/game.js` | 게임 로직 + 픽셀 렌더링 (Canvas 400×240) |
| `src/sound.js` | WebAudio 효과음·관중 함성 |
| `src/db.js`, `src/config.js` | Supabase REST 연동 (공개 publishable 키, RLS로 select/insert만 허용) |
| `supabase/migrations/` | `games` 테이블 스키마 |

폰트: [Galmuri](https://github.com/quiple/galmuri) (SIL OFL)
