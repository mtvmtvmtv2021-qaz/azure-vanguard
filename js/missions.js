// ミッションと難易度の定義。数字を変えるだけで調整できる。

// dmg:受けるダメージ hp:敵の体力 atk:同時に襲ってくる数 aim:照準の補助 spread:敵弾のばらつき msl:敵ミサイルの間隔 time:制限時間の倍率 sp:自機の速さ foe:敵の速さ
export const DIFF = {
  easy: { name: 'かんたん', note: '敵が弱く、狙いも合いやすい', dmg: .45, hp: .65, atk: 1, aim: .17, spread: 2.6, msl: 2.2, time: 1.5, sp: 165, foe: .8, ring: 80, miss: 5 },
  normal: { name: 'ふつう', note: '標準の手ごたえ', dmg: 1, hp: 1, atk: 2, aim: .09, spread: 1.2, msl: 1.2, time: 1.1, sp: 190, foe: .95, ring: 60, miss: 3 },
  hard: { name: 'むずかしい', note: '敵が硬く、数で攻めてくる', dmg: 1.5, hp: 1.4, atk: 4, aim: .055, spread: .7, msl: .7, time: .9, sp: 205, foe: 1.08, ring: 45, miss: 1 }
};

// 決まった数を倒すまで、敵を少しずつ補充する
const hunt = (type, total, keep, escort) => ({
  init(g, m) { m.sent = 0; if (escort) g.form(escort[0], escort[1], -250); },
  tick(g, m) {
    const n = g.count(type);
    if (m.sent < total && n < keep && (m.wait = (m.wait ?? 0) - g.dt) <= 0) { const k = Math.min(keep - n, total - m.sent); g.form(type, k); m.sent += k; m.wait = 2.5; }
    return (m.kill[type] || 0) >= total;
  },
  left: m => `${Math.min(total, m.kill[type] || 0)} / ${total}`
});

export const MISSIONS = [
  { id: 'drones', name: '初陣', goal: 'ドローンを12機撃墜', tip: '機首を敵に向けると機関砲が当たる', ...hunt('drone', 12, 4) },
  { id: 'rings', name: '島めぐり飛行', goal: 'リングを12個くぐり抜ける', tip: '敵は出ない。操縦の練習に最適', init(g, m) { g.makeRings(12); }, tick(g, m) { if (m.missed > g.D.miss) return g.fail('リングを逃しすぎた'); return m.ring >= 12; }, left: (m, g) => `${m.ring} / 12　ミス ${m.missed}（${g.D.miss}回まで）` },
  { id: 'bombers', name: '爆撃機を止めろ', goal: '時間内に爆撃機を4機撃墜', tip: 'ミサイルが効く。護衛は後回しでよい', time: 130, ...hunt('bomber', 4, 2, ['drone', 3]) },
  { id: 'survive', name: '包囲網', goal: '90秒間生き残る', tip: '加速とロールで弾をかわせ', init(g, m) { g.form('drone', 4); g.form('fighter', 1, 300); }, tick(g, m) { if (g.count() < 5 && (m.wait = (m.wait ?? 3) - g.dt) <= 0) { g.form(m.t > 35 && Math.random() < .5 ? 'fighter' : 'drone', 2); m.wait = 5; } return m.t >= 90; }, left: m => `あと ${Math.max(0, Math.ceil(90 - m.t))} 秒` },
  { id: 'aces', name: 'エース部隊', goal: '敵戦闘機を10機撃墜', tip: '敵ミサイルはロールで振り切れる', ...hunt('fighter', 10, 3) },
  { id: 'fort', name: '空中要塞', goal: '空中要塞を撃沈', tip: 'エンジン4基を壊すと動力炉が現れる', init(g) { g.spawnFort(); g.form('drone', 3, -300); }, tick(g, m) { return !!m.kill.core; }, left: (m, g) => g.count('engine') ? `エンジン残り ${g.count('engine')} 基` : '動力炉を破壊せよ' },
  { id: 'endless', name: '無限空戦', goal: '倒されるまで戦い続ける', tip: '最高得点に挑戦', endless: true }
];
