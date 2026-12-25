// 退去費用だれが払う？の問題を作る（ブラウザと node の両方で使う）。
// 中身（だれが払うか・なぜか）は、下の SRC の国土交通省のガイドラインで確かめたものだけ。部屋・人・会社はすべて架空。
// 問題は2つの形：
//   bill … 架空の退去の精算書の4行（どれも「借りた人が払う」と書いてある）のうち、本当は貸した人が払う行（1行）を選ぶ
//   act  … 場面を読んで、正しいことを4つから選ぶ
// 乱数 R は呼ぶ回数が毎回同じになるように使う（sort の比較の中では引かない）。同じ tag なら、どの端末でも同じ問題になる。
// KINDS・ROOMS・NEUTRAL は最後に足すだけにする（並べ替え・削除をすると過去の日の問題が変わる）。
(function (root) {
  "use strict";
  const LV = ["やさしい", "ふつう", "むずかしい"];

  // 出典（画面の「なぜ」に出す）。2026-11-12 に読んで確かめた（要点は共有フォルダ games/taikyo-research.md）
  const SRC = {
    gl: ["国土交通省「原状回復をめぐるトラブルとガイドライン（再改訂版）」", "https://www.mlit.go.jp/common/001016469.pdf"],
    press: ["国土交通省「『原状回復をめぐるトラブルとガイドライン』の再改訂について」", "https://www.mlit.go.jp/report/press/house03_hh_000059.html"],
    c188: ["消費者庁「消費者ホットライン 188」", "https://www.caa.go.jp/about_us/about/contact/"],
  };

  // 架空の部屋。n 名前・r 間取り・y 住んだ年数・f 床
  const ROOMS = [
    { n: "ひだまり荘 102号室", r: "1K", y: 2, f: "フローリング" },
    { n: "さくら坂ハイツ 203号室", r: "1DK", y: 4, f: "カーペット" },
    { n: "みずべコーポ 305号室", r: "2DK", y: 7, f: "畳" },
    { n: "あおぞらメゾン 101号室", r: "1LDK", y: 3, f: "クッションフロア" },
    { n: "こもれび館 201号室", r: "1R", y: 1, f: "フローリング" },
    { n: "ほしの台レジデンス 402号室", r: "2LDK", y: 9, f: "カーペット" },
    { n: "つばめ通りアパート 202号室", r: "1K", y: 5, f: "畳" },
    { n: "かざみ坂テラス 103号室", r: "2K", y: 6, f: "フローリング" },
  ];
  // 借りた人が払う行（ガイドライン別表1の B・A(+B)）。x は一緒に出さない種類（まぎらわしいもの）
  const NEUTRAL = [
    { t: () => "たばこのヤニで変わった居間のクロスの張替え" },
    { t: () => "飼っていた犬がひっかいた柱の補修" },
    { t: (r) => `ジュースをこぼして放っておいた${r.f === "畳" ? "畳" : "床"}のシミ取り` },
    { t: () => "結露を放っておいて広がった窓まわりのカビ取り" },
    { t: () => "引っ越しの荷物を運ぶときについた床のひっかき傷の補修" },
    { t: () => "掃除をしないで固まった換気扇の油汚れ落とし", x: ["clean"] },
    { t: () => "なくした鍵のシリンダー交換", x: ["kagi"] },
    { t: () => "子どもがペンで壁に描いた落書きの補修" },
    { t: () => "重い棚をかけるために開けたネジ穴（下地ボードの張替え）", x: ["gabyo", "aircon"] },
    { t: () => "天井に直接つけた照明器具の跡の補修" },
    { t: () => "冷蔵庫の下のサビを放っておいてできた床の跡", x: ["hekomi"] },
    { t: () => "掃除をしないでたまった浴室の水あか・カビ落とし", x: ["clean"] },
  ];

  // part:ri:begin（shared-workflows の template/parts/data/ri.js の写し。ここでは直さない。node scripts/sync-template.mjs で写す）
  const ri = (R, a, b) => a + Math.floor(R() * (b - a + 1));
  // part:ri:end
  const pick = (R, arr) => arr[Math.floor(R() * arr.length)];
  const pickN = (R, arr, n) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };
  const shuffle = (R, arr) => pickN(R, arr, arr.length);

  // 答えだけがいちばん長い選び肢だと、読まずに長いものを選ぶだけで当たる（2026-12-22 おもしろさの見直し）。
  // 答えが厳密に最長のときだけ、選んだまちがいのいちばん短い1つを、選ばなかったまちがいのうち最長のものに入れかえる。R は引かない（呼ぶ回数は変えない）。
  const strLen = (t) => [...t].length;
  function longGuard(ans, picked, pool) {
    const n = strLen(ans);
    if (picked.some((t) => strLen(t) >= n)) return picked;
    const rest = pool.filter((t) => !picked.includes(t)).sort((a, b) => strLen(b) - strLen(a));
    if (!rest.length || strLen(rest[0]) < n) return picked;
    const out = picked.slice(), at = out.reduce((m, t, i) => (strLen(t) < strLen(out[m]) ? i : m), 0);
    out[at] = rest[0];
    return out;
  }

  // 精算書の問題：本当は貸した人が払う行の候補 say から1つ＋借りた人が払う行3つ
  function bill(id, say) {
    return (R) => {
      const r = pick(R, ROOMS), si = ri(R, 0, say.length - 1), flag = say[si](r);
      const ok = NEUTRAL.filter((x) => !(x.x || []).includes(id)), lines = longGuard(flag, pickN(R, ok, 3).map((x) => x.t(r)), ok.map((x) => x.t(r)));
      return { type: "bill", media: "退去の精算書", room: `${r.n}（${r.r}・${r.y}年住んだ）`, q: "借りた人が払わなくてよいのは、どの行？", opts: shuffle(R, [flag, ...lines]), ans: flag, v: `${ROOMS.indexOf(r)}:${si}` };
    };
  }
  // 場面の問題：場面 sit から1つ、正しいもの good から1つ、まちがい bad から3つ
  function act(sit, good, bad) {
    return (R) => {
      const r = pick(R, ROOMS), si = ri(R, 0, sit.length - 1), gi = ri(R, 0, good.length - 1);
      return { type: "act", media: "こんなとき", room: r.n, q: sit[si](r), opts: shuffle(R, [good[gi](r), ...longGuard(good[gi](r), pickN(R, bad, 3).map((f) => f(r)), bad.map((f) => f(r)))]), ans: good[gi](r), v: `${ROOMS.indexOf(r)}:${si}:${gi}` };
    };
  }
  // 年数で減る問題（6年で価値が1円になる物）。住んだ年数ごとに正しい答えが変わる
  const DEP = [
    { y: 2, good: "新品の代金の、およそ3分の2", bad: ["新品の代金の、およそ3分の1", "新品の代金の全部"] },
    { y: 3, good: "新品の代金の、およそ半分", bad: ["新品の代金の全部", "新品の代金の、およそ6分の1"] },
    { y: 7, good: "ほとんど残っていない", bad: ["新品の代金の全部", "新品の代金の、およそ半分"] },
  ];
  // 借りた人のせいの傷（別表1の B・A(+B)）と、6年で価値が1円になる物の組
  const DAMAGE = [
    ["カーペット", "こぼしたシミを放置"], ["カーペット", "ペットのひっかき傷"], ["カーペット", "引っ越しの荷物でつけた傷"],
    ["壁のクロス", "こぼしたシミを放置"], ["壁のクロス", "ペットのひっかき傷"], ["壁のクロス", "結露を放置して広げたカビ"], ["壁のクロス", "引っ越しの荷物でつけた傷"],
    ["クッションフロア", "こぼしたシミを放置"], ["クッションフロア", "ペットのひっかき傷"], ["クッションフロア", "引っ越しの荷物でつけた傷"],
  ];
  // 年数で減る問題を逆から問う（上級を7種類にして前の日の上級と重ならないようにする。2026-12-25）。6年で1円までまっすぐ減る：2年で3分の2・3年で半分（DEP と同じ表）
  const DEPY = [{ y: 3, f: "およそ半分" }, { y: 2, f: "およそ3分の2" }];
  function depY() {
    return (R) => {
      const r = pick(R, ROOMS), di = ri(R, 0, DEPY.length - 1), d = DEPY[di], what = pick(R, ["カーペット", "壁のクロス", "クッションフロア"]);
      const ys = [1, 2, 3, 4, 5, 6, 7].filter((y) => y !== d.y), opts = shuffle(R, [`${d.y}年`, ...pickN(R, ys, 3).map((y) => `${y}年`)]);
      return { type: "act", media: "こんなとき", room: r.n, q: `借りた人がつけた傷。${what}の張替えの負担が${d.f}になるのは、住んで何年？`, opts, ans: `${d.y}年`, v: `${ROOMS.indexOf(r)}:${di}:${what}` };
    };
  }
  function dep() {
    return (R) => {
      const r = pick(R, ROOMS), di = ri(R, 0, DEP.length - 1), d = DEP[di], [what, how] = pick(R, DAMAGE);
      const sit = `新品で入居した${what}に${how}。住んで${d.y}年。張替え代の負担は？`;
      const opts = shuffle(R, [d.good, ...d.bad, "年数に関係なく、0円"]);
      return { type: "act", media: "こんなとき", room: r.n, q: sit, opts, ans: d.good, v: `${ROOMS.indexOf(r)}:${di}:${what}:${how}` };
    };
  }

  // 種類：id・難しさ・帳に出す名前・見るところ（ヒント1）・なぜ（正解のあと）・出典・作り方
  const KINDS = [
    // ---- やさしい ----
    { id: "hekomi", lv: 0, name: "家具のへこみ", src: ["gl"],
      look: "家具を置くのは、ふつうの暮らし方ではありませんか。",
      why: "家具を置いてできた床やカーペットのへこみ・置いた跡は、ふつうに住めばできる「通常の損耗」です。家賃にふくまれていると考え、貸した人が直します。",
      make: bill("hekomi", [(r) => `ベッドを置いてできた${r.f}のへこみの補修`, () => "たんすを置いていた床の跡の補修", () => "本棚の重みでできたカーペットのへこみの張替え"]) },
    { id: "hiyake", lv: 0, name: "日焼け", src: ["gl"],
      look: "だれが住んでいても、日が当たればどうなるでしょう。",
      why: "日の光でクロスや畳の色が変わるのは、年月がたてば起きる「経年変化」です。借りた人の使い方のせいではないので、貸した人が直します。",
      make: bill("hiyake", [() => "窓の近くの、日焼けで色が変わったクロスの張替え", () => "日が当たって黄色くなった畳の表替え", () => "日の光で色があせたフローリングの補修"]) },
    { id: "denki", lv: 0, name: "家電の後ろの黒ずみ", src: ["gl"],
      look: "テレビや冷蔵庫を置くと、後ろの壁はどうなるでしょう。",
      why: "テレビや冷蔵庫の後ろの壁の黒ずみ（電気ヤケ）は、家電を置けばできる「通常の損耗」です。貸した人が直します。",
      make: bill("denki", [() => "冷蔵庫の後ろの壁の黒ずみの張替え", () => "テレビの後ろの壁が黒くなった所のクロス張替え", () => "電気ヤケで黒ずんだ壁の張替え"]) },
    { id: "gabyo", lv: 0, name: "画びょうの穴", src: ["gl"],
      look: "その穴は、壁の中まで直す大きさですか。",
      why: "カレンダーやポスターをとめた画びょう・ピンの小さな穴（下地ボードの張替えが要らない程度）は「通常の損耗」です。貸した人が直します。",
      make: bill("gabyo", [() => "カレンダーをとめた画びょうの穴の補修", () => "写真をとめたピンの小さな穴の補修", () => "壁に残った画びょうの穴の張替え"]) },
    // ---- ふつう ----
    { id: "poster", lv: 1, name: "ポスターの跡", src: ["gl"],
      look: "はっていた物をはがした跡は、ふつうの暮らしでできませんか。",
      why: "壁にはったポスターや絵の跡（日焼けで残った四角い跡など）は「通常の損耗」です。貸した人が直します。",
      make: bill("poster", [() => "ポスターをはがしたあとに残った四角い跡の張替え", () => "絵を飾っていた所の、色のちがう跡の補修", () => "カレンダーの形に残った壁の跡の張替え"]) },
    { id: "aircon", lv: 1, name: "エアコンのネジ穴", src: ["gl"],
      look: "エアコンをつけるのは、今の暮らしでふつうのことでしょうか。",
      why: "借りた人が自分のエアコンをつけたときの壁のネジ穴や跡は、ガイドラインで貸した人が直すもの（通常の損耗）とされています。",
      make: bill("aircon", [() => "自分で買ったエアコンを取りつけたネジ穴の補修", () => "持ちこんだエアコンを外したあとの壁の跡の補修", () => "エアコンの取りつけ金具の穴の補修"]) },
    { id: "kagi", lv: 1, name: "鍵の取替え", src: ["gl"],
      look: "その鍵は、なくしたり、こわしたりしましたか。",
      why: "鍵をなくしてもこわしてもいないときの鍵の取替えは、次に住む人のための用意です。貸した人が払います（なくした・こわしたときは借りた人）。",
      make: bill("kagi", [() => "次の人のための玄関の鍵の取替え（なくしていない）", () => "防犯のための鍵の交換（こわしていない）", () => "入れ替えのための鍵のシリンダー交換（2本とも返した）"]) },
    { id: "clean", lv: 1, name: "業者のそうじ", src: ["gl"],
      look: "借りた人は、ふだんのそうじをしていましたか。",
      why: "借りた人がふつうにそうじをしていれば、専門の業者による部屋全体のクリーニングは、次の人のための用意です。貸した人が払います（たばこの臭いなどがあるときを除く）。",
      make: bill("clean", [() => "部屋全体の業者クリーニング（ふだんからそうじしていた）", () => "ハウスクリーニング一式（たばこは吸っていない）", () => "台所とトイレの消毒"]) },
    { id: "tatami", lv: 1, name: "次の人のための入れ替え", src: ["gl"],
      look: "こわれていない物を、だれのために新しくするのでしょう。",
      why: "傷んでいない畳の表替えや、床のワックスがけなど、次に住む人を見つけるための入れ替え・化粧直しは、貸した人が払います。",
      make: bill("tatami", [() => "傷んでいない畳の、次の人のための表替え", () => "フローリングのワックスがけ", () => "破れていない畳の裏返し"]) },
    { id: "koshou", lv: 1, name: "寿命の故障", src: ["gl"],
      look: "その機械は、使い方が悪くてこわれたのでしょうか。",
      why: "設備の機械が古くなって動かなくなった（寿命の）ときは「経年変化」です。貸した人が直します。",
      make: bill("koshou", [() => "15年使った給湯器が寿命で動かなくなった分の交換", () => "古くなって回らなくなった換気扇のモーターの交換", () => "寿命で冷えなくなった備えつけのエアコンの修理"]) },
    { id: "photo", lv: 1, name: "入るときの記録", src: ["gl"],
      look: "あとで「前からあった傷」と分かるようにするには？",
      why: "入居するときと出るときに、部屋の傷や汚れを貸した人といっしょに確かめ、写真やチェックリストで残しておくと、もめごとを防げます。",
      make: act([(r) => `${r.n}に入居する日。退去のときにもめないために、まずすることは？`, () => "新しい部屋のかぎを受け取った。荷物を入れる前にしておくとよいことは？"],
        [() => "傷を写真にとり、貸した人と確かめる", () => "傷をリストに書き、控えを持っておく"],
        [() => "何もせず、すぐに荷物を入れる", () => "見つけた傷は、だまって自分で直しておく", () => "傷のことは、退去の日にまとめて話す", () => "口で伝えるだけにして、記録は残さない"]) },
    // ---- むずかしい ----
    { id: "glass", lv: 2, name: "地震・自然のひび", src: ["gl"],
      look: "そのひびは、だれかの使い方でできたのでしょうか。",
      why: "地震で割れたガラスや、網入りガラスに自然にできたひびは、借りた人のせいではありません。貸した人が直します。",
      make: bill("glass", [() => "地震で割れた窓ガラスの交換", () => "網入りガラスに自然にできたひびの交換", () => "大きな地震のあとの、ひびの入った窓の交換"]) },
    { id: "amido", lv: 2, name: "こわれていない物の交換", src: ["gl"],
      look: "破れても、こわれてもいない物の交換です。",
      why: "破れていない網戸の張替えや、こわれていない浴槽の取替えなど、次の人のための交換は、貸した人が払います。",
      make: bill("amido", [() => "破れていない網戸の、次の人のための張替え", () => "こわれていない浴槽の取替え", () => "たばこの臭いの無いエアコンの内部の洗浄"]) },
    { id: "nensu", lv: 2, name: "年数で減る", src: ["gl"],
      look: "クロスやカーペットは、6年で価値が1円まで下がるとします。",
      why: "借りた人が払う傷でも、クロスやカーペットは6年で価値が1円になるとして、住んだ年数の分だけ負担が減ります。",
      make: dep() },
    { id: "men", lv: 2, name: "張替えはどこまで", src: ["gl"],
      look: "傷をつけたのは、部屋の壁のどこでしたか。",
      why: "壁のクロスは㎡単位が望ましく、傷をふくむ壁1面分までなら、借りた人の負担もやむをえないとされます。",
      make: act([() => "家具をぶつけて、壁の一か所に穴をあけた。クロスの張替え代は、どこまで払う？", () => "壁にうっかり物をぶつけ、張替えが要る傷をつけた。払うのはどこまで？"],
        [() => "傷をふくむ壁1面分まで", () => "㎡単位か、傷のある壁1面分まで"],
        [() => "部屋じゅうの壁と天井、全部", () => "家じゅうの、全部の部屋の壁", () => "色を合わせるため、となりの部屋の壁も", () => "1円も払わなくてよい", () => "となりの部屋の分も、まとめて全部"]) },
    { id: "tokuyaku", lv: 2, name: "契約の特約", src: ["gl"],
      look: "特約は、どんな条件のときに認められるでしょう。",
      why: "特約は、①必要で高すぎない理由がある ②借りた人が分かっている ③払うと合意している、の3つがそろうと認められます。",
      make: act([() => "「退去のクリーニング代は借りた人」という特約。認められる条件は？", () => "貸した人の分を借りた人が払う特約。認められる条件は？"],
        [() => "理由があり高すぎず、分かって合意している", () => "必要で暴利でなく、説明を受けて合意している"],
        [() => "契約書のどこかに書いてあれば、それだけでよい", () => "貸した人が、契約のあとから自由に決めてよい", () => "退去の日に口で言われれば、それでよい", () => "金額がいくらでも、書いてあればよい", () => "説明が無くても、はんこを押せばよい"]) },
    { id: "c188", lv: 2, name: "困ったときの相談", src: ["c188", "gl"],
      look: "消費生活の相談窓口を教えてくれる番号があります。",
      why: "退去費用で話がまとまらないときは、消費者ホットライン「188（いやや）」に電話すると、近くの消費生活センターなどの相談窓口を教えてもらえます。",
      make: act([() => "家具のへこみまで、高い修理代を請求された。話し合ってもまとまらない。どこに相談できる？", () => "退去費用の明細に、納得できない行がたくさんある。だれに相談できる？"],
        [() => "消費者ホットライン 188 に電話", () => "188 に電話して、窓口を教えてもらう"],
        [() => "あきらめて、言われた金額をそのまま払う", () => "SNSで、貸した人の名前を出して怒る", () => "敷金はもどらないものと思って忘れる", () => "だまって、払わずに何もせず放っておく", () => "請求書の中身を見ずに、すぐ全部払う"]) },
    // ---- むずかしい（2026-12-25 に足した7つ目。上のむずかしい6つの並びは変えない）----
    { id: "nensuY", lv: 2, name: "何年で半分", src: ["gl"],
      look: "クロスやカーペットは、6年で価値が1円まで下がるとします。",
      why: "6年で1円までまっすぐ下がるので、住んで2年なら新品の代金のおよそ3分の2、3年ならおよそ半分が借りた人の負担です。",
      make: depY() },
  ];
  const BY = Object.fromEntries(KINDS.map((k) => [k.id, k]));
  // 2段目「なぜ貸した人？」の3つの分け方（精算書の問題だけ）。中身は各種類の why と同じ資料による（game-dev.md「1問を深くする」）
  // 種類を足したら GRP にも足す（QA が精算書の種類全部にあるかを見る）。KINDS の並び・中身は変えないので、過去の日の問題は変わらない
  const GROUPS = {
    age: { name: "古くなっただけ", sub: "日焼け・寿命・地震など、年月や自然のせい" },
    use: { name: "ふつうに住んだ跡", sub: "家具や家電を置く・壁に物をはる" },
    next: { name: "次の人のための用意", sub: "こわれていない物の交換・そうじ・鍵" },
  };
  const GRP = { hekomi: "use", hiyake: "age", denki: "use", gabyo: "use", poster: "use", aircon: "use", kagi: "next", clean: "next", tatami: "next", koshou: "age", glass: "age", amido: "next" };
  const kindsOf = (lv) => KINDS.filter((k) => k.lv === lv).map((k) => k.id);

  // part:seedOf:begin（shared-workflows の template/parts/data/seedOf.js の写し。ここでは直さない。node scripts/sync-template.mjs で写す）
  function seedOf(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  // part:seedOf:end
  // part:rng:begin（shared-workflows の template/parts/data/rng.js の写し。ここでは直さない。node scripts/sync-template.mjs で写す）
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // part:rng:end

  // 1問を作る。tag は「種類|種」（例 "hekomi|2026-11-12:d0"）。同じ tag ならいつも同じ問題
  function make(tag) {
    const [kind] = String(tag).split("|"), k = BY[kind];
    if (!k) return null;
    const p = k.make(rng(seedOf(tag)));
    return { tag, kind, lv: k.lv, name: k.name, look: k.look, why: k.why, src: k.src.map((s) => SRC[s]), grp: GRP[kind] || null, ...p };
  }
  // 同じ問題かを見分ける鍵（画面に出る中身：種類・精算書の部屋・問い・選び肢の組。場面の問題は部屋を出さないので入れない。PR #1 の CodeRabbit）
  const keyOf = (P) => `${P.kind}:${P.type === "bill" ? P.room : ""}:${P.q}:${P.opts.slice().sort().join("/")}`;

  // 上級の種類を7つに足した日（2026-12-28）より前の日は、足す前の6つで今日のむずかしい1問・上級を決める（過去の日の問題を変えない）
  const HARD7 = "2026-12-28";
  const hardKindsAt = (date) => (String(date) < HARD7 ? kindsOf(2).filter((x) => x !== "nensuY") : kindsOf(2));
  // 今日の5問（やさしい2・ふつう2・むずかしい1）。種類は重ねない
  function dailyTags(date) {
    const R = rng(seedOf("day:" + date)), e = pickN(R, kindsOf(0), 2), n = pickN(R, kindsOf(1), 2), h = pickN(R, hardKindsAt(date), 1);
    return [...e, ...n, ...h].map((id, i) => `${id}|${date}:d${i}`);
  }
  // 上級の3問（むずかしいだけ・今日の5問のむずかしいとは別の種類）
  // 上級は前の日の上級と同じ種類を避ける。種類を毎週決める順でならべ、半分ずつ1日おきに交代する（前の日と同じ半分は使わない）。
  // 前のやり方（日付だけで3つ引く）では上級の約半分が前の日と同じ種類だった（2026-12-22 おもしろさの見直し）。2026-12-24 より前の日は前のやり方のまま（過去の日は変えない）。
  const NEW_HARD = "2026-12-24";
  function hardOld(date) {
    const dh = dailyTags(date)[4].split("|")[0], R = rng(seedOf("hard:" + date)), h = pickN(R, hardKindsAt(date).filter((x) => x !== dh), 3);
    return h.map((id, i) => `${id}|${date}:h${i}`);
  }
  // HARD7 の日から：7種類あるので「前の日の上級」と「今日のむずかしい」を除いても3つ残る（7−3−1）。前の日から順に決めるので、前の日と同じ種類は出ない。
  const hardMemo = new Map();
  const dayStr = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
  function hardNew(date) {
    const target = Math.floor(Date.parse(date + "T00:00:00Z") / 864e5);
    let n = Math.floor(Date.parse(HARD7 + "T00:00:00Z") / 864e5);
    if (!hardMemo.size) hardMemo.set(n - 1, hardTags(dayStr(n - 1)).map((t) => t.split("|")[0]));
    for (let m = n; m <= target; m++) {
      if (hardMemo.has(m)) continue;
      const d = dayStr(m), dh = dailyTags(d)[4].split("|")[0], prev = hardMemo.get(m - 1) || [];
      const R = rng(seedOf("hard7:" + d)), pool = kindsOf(2).filter((x) => x !== dh && !prev.includes(x));
      const h = pickN(R, pool, 3);
      if (h.length < 3) h.push(...pickN(R, kindsOf(2).filter((x) => x !== dh && !h.includes(x)), 3 - h.length));
      hardMemo.set(m, h);
    }
    return hardMemo.get(target).map((id, i) => `${id}|${date}:h${i}`);
  }
  function hardTags(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || isNaN(Date.parse(date)) || date < NEW_HARD) return hardOld(date);
    if (date >= HARD7) return hardNew(date);
    const dh = dailyTags(date)[4].split("|")[0], n = Math.floor(Date.parse(date + "T00:00:00Z") / 864e5);
    const all = pickN(rng(seedOf("hardhalf:" + Math.floor(n / 14))), hardKindsAt(date).slice(), 99), cut = Math.ceil(all.length / 2);
    const mine = (n % 2 ? all.slice(cut) : all.slice(0, cut)).filter((x) => x !== dh), other = all.filter((x) => x !== dh && !mine.includes(x));
    const R = rng(seedOf("hard:" + date)), h = pickN(R, mine, 3);
    if (h.length < 3) h.push(...pickN(R, other, 3 - h.length));
    return h.map((id, i) => `${id}|${date}:h${i}`);
  }

  const TAIKYO = { KINDS, BY, GROUPS, GRP, LV, SRC, ROOMS, NEUTRAL, DEP, kindsOf, seedOf, rng, make, keyOf, dailyTags, hardTags, pickN };
  if (typeof module !== "undefined" && module.exports) module.exports = TAIKYO; else root.TAIKYO = TAIKYO;
})(typeof self !== "undefined" ? self : this);
