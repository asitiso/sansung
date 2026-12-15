# 청솔 고을 프로토타입 이미지 에셋

`public/art/`에 적용용 이미지 159개를 두었다. 생성 도구로 각 시트를 제작할 때 청솔 고을 콘셉트의 색, 재질, 투영을 참고했다. 게임 규칙과 한글·수치는 화면 코드에서 그린다. [청솔 고을 콘셉트](./cheongsol-dusk-v01.png)

| 용도 | 파일 | 규격 |
| --- | --- | --- |
| 주 화면 배경 | `landscape.webp` | 1536×864, WebP |
| 건축과 월드 소품 | `gate`, `house`, `farm`, `well`, `sawmill`, `barracks`, `tower`, `palisade`, `pine`, `boulder`, `lantern`, `bridge-sprite` | 가로 17~132 px, 투명 PNG |
| 캐릭터와 적 | `spearman`, `bandit`, `wolf`마다 `idle`, `move`, `attack`, `fall` | 96×64, 지면 정렬 기준점 `(48, 62)`, 투명 PNG |
| 지형 | `grass`, `grass-warm`, `grass-herbs`, `path`, `rock`, `water`, `forest`, `field` | 2:1 다이아몬드, 64×32, 투명 PNG |
| 버튼·패널·자원판 | `btn-wood`, `btn-jade`, `panel`, `plaque` | 버튼 192×72, 패널 144×144, 자원판 160×66, 투명 PNG |
| HUD 아이콘 | `grain`, `wood`, `coin`, `moon`, `build`, `troops`, `wall`, `danger` | 가로 44~64 px, 투명 PNG |
| 특성·결과 | `harvest`, `volley`, `stronghold`, `medal` | 특성 168×133, 메달 128×133, 투명 PNG |
| 망루 강화 외형 | `tower-flame`, `tower-marksman`, `tower-exorcist` | 75×91, 56×109, 66×100, 투명 PNG |
| 4~6밤 적 | `goblin`, `specter`마다 `idle`, `move`, `attack`, `fall` | 96×64, 지면 정렬 기준점 `(48, 62)`, 투명 PNG |
| 4밤 방어 보상 특성 | `resupply`, `rampart`, `sentries` | 168×133, PNG |
| 7일차 건물과 석성 | `market`, `shrine`, `temple`, `workshop`, `stonewall` | 77~86 px 가로, 투명 PNG |
| 도움말 풍선 | `help-frame`, `help-tail` | 빈 한지·목재 프레임 192×100, 삼각 꼬리 32×21, 투명 PNG |
| 영물 UI와 보스 UI | `spirit-gauge`, `boss-paw`, `final-medal` | 44×45, 58×61, 128×140, 투명 PNG |
| 영물 계약과 소환 | `guardian-white-tiger`, `guardian-black-tortoise`, `spirit-white-tiger`, `spirit-black-tortoise` | 계약 삽화 168×133, 백호 128×105, 현무 121×105, 투명 PNG |
| 7~12밤 적과 흑호 | `spider`, `effigy`, `black-tiger`마다 `idle`, `move`, `attack`, `fall` | 96×64, 지면 정렬 기준점 `(48, 62)`, 투명 PNG |
| 7·9·11일차 특성 | `granary-reserve`, `mason-aid`, `spirit-bond`, `gate-ward`, `route-supply`, `arrow-stock` | 168×133, 투명 PNG |
| 2막 건물 | `archery`, `smithy` | 90×61, 90×66, 투명 PNG |
| 2막 병종과 적 | `archer`, `armored`, `standard-bearer`, `goblin-king`마다 `idle`, `move`, `attack`, `fall` | 96×64, 지면 정렬 기준점 `(48, 62)`, 투명 PNG |
| 2막 특성 | `mountain-provisions`, `mason-mastery`, `flame-spread`, `eagle-eye`, `temple-rite`, `guardian-breath` | 168×133, 투명 PNG |
| 2막 정찰과 보스 UI | `scout`, `boss-banner`, `boss-smash`, `campaign-medal` | 48×41, 38×77, 54×42, 128×133, 투명 PNG |
| 공성 목각 요괴와 후속 보스 6종 | `siege-effigy`, `jangseung-warden`, `imugi`, `frost-demon`, `wraith-general`, `cursed-warden`, `black-dragon`마다 `idle`, `move`, `attack`, `fall` | 96×64, 지면 정렬 기준점 `(48, 62)`, 투명 PNG |
| 25~96밤 지형 | `tile-valley`, `tile-ferry`, `tile-snow`, `tile-spirits`, `tile-citadel` | 2:1 다이아몬드, 64×32, 투명 PNG |
| 봉혼석·봉수·최종 휘장 | `soul-stone`, `beacon`, `expedition-medal` | 48×52, 40×48, 132×132, 투명 PNG |

생성 시트를 셀별로 분리하고 주변의 반투명 프린지와 작은 고립 점을 정리했다. 건축·유닛·HUD 이미지는 최근접 방식으로 축소했고, 지형은 격자 접합에 맞게 64×32 픽셀의 공통 실루엣으로 정렬했다. 이 프로젝트의 시안과 제작 지시에 따라 이미지 생성 도구에서 만든 소스만 사용했다.
