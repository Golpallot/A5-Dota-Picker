// OpenDota-Anbindung mit localStorage-Cache. Es zählen nur Spiele ab dem aktuellen Patch (window.PATCH).
// Fällt die API aus, bleiben die Snapshots aus data/heroes.js und data/pro.js aktiv.
(function () {
  const API = "https://api.opendota.com/api";
  const DAY = 24 * 60 * 60 * 1000;
  const PATCH = window.PATCH || { name: "?", start: 0 };

  function cacheGet(key, maxAge) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const v = JSON.parse(raw);
      return Date.now() - v.t < maxAge ? v.d : null;
    } catch (e) { return null; }
  }
  function cacheSet(key, data) {
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d: data })); } catch (e) { /* voll/blockiert */ }
  }

  // Explorer-Abfrage mit eingesetztem Patch-Zeitpunkt
  async function explorer(sql) {
    const res = await fetch(API + "/explorer?sql=" + encodeURIComponent(sql.replace(/\{PATCH\}/g, PATCH.start)));
    if (!res.ok) throw new Error(res.status);
    const json = await res.json();
    if (json.err) throw new Error(json.err);
    return json.rows || [];
  }

  // Snapshot-Winrates: { heroId: { bracket: wr } }
  function snapshotWinrates() {
    const out = {};
    for (const h of window.DOTA_HEROES) out[h.id] = h.wr;
    return out;
  }

  const state = {
    winrates: snapshotWinrates(), source: "snapshot", matchups: {},
    pub: window.DOTA_PUB || null,                       // { spiele, date }
    pro: window.DOTA_PRO || null, proSource: "snapshot",
    patch: PATCH.name
  };

  // Pub-Winrates Divine+ seit Patchbeginn
  async function loadHeroStats() {
    const key = "od:pub:" + PATCH.name;
    let data = cacheGet(key, DAY);
    if (!data) {
      try {
        const rows = await explorer(window.PUB_QUERY);
        const wr = {};
        let spiele = 0;
        for (const r of rows) {
          const n = Number(r.spiele);
          if (!n) continue;
          spiele += n;
          wr[r.hero_id] = { 7: Math.round((Number(r.siege) / n) * 1000) / 10 };
        }
        if (!Object.keys(wr).length) throw new Error("keine Zeilen");
        data = { wr, spiele: Math.round(spiele / 10), date: new Date().toISOString().slice(0, 10) };
        cacheSet(key, data);
      } catch (e) {
        console.warn("OpenDota Pub-Daten nicht erreichbar, nutze Snapshot", e);
        return false;
      }
    }
    state.winrates = data.wr;
    state.pub = { spiele: data.spiele, date: data.date };
    state.source = "live";
    return true;
  }

  // Profi-Turniere (Tier 1 + 2) seit Patchbeginn
  async function loadProStats() {
    const key = "od:pro:" + PATCH.name;
    let data = cacheGet(key, DAY);
    if (!data) {
      try {
        const [heroesRows, gamesRows] = await Promise.all([explorer(window.PRO_QUERY), explorer(window.PRO_GAMES_QUERY)]);
        const games = { 1: 0, 2: 0 };
        for (const g of gamesRows) games[g.tier === "premium" ? 1 : 2] = Number(g.n);
        const heroes = {};
        for (const r of heroesRows) heroes[r.hero_id] = [r.p1, r.w1, r.b1, r.p2, r.w2, r.b2].map(Number);
        if (!games[1] && !games[2]) throw new Error("keine Profi-Spiele");
        data = { date: new Date().toISOString().slice(0, 10), patch: PATCH.name, games, heroes };
        cacheSet(key, data);
      } catch (e) {
        console.warn("OpenDota Profi-Daten nicht erreichbar, nutze Snapshot", e);
        return false;
      }
    }
    state.pro = data;
    state.proSource = "live";
    return true;
  }

  // Matchups für einen Gegnerhelden: { heroId: {games, wins} } (wins = Siege des Gegners)
  // Hinweis: OpenDota liefert diese Werte nur patchübergreifend – sie dienen nur als grober Counter-Hinweis.
  async function loadMatchups(enemyId) {
    if (state.matchups[enemyId]) return state.matchups[enemyId];
    let data = cacheGet("od:mu:" + enemyId, 3 * DAY);
    if (!data) {
      try {
        const res = await fetch(API + "/heroes/" + enemyId + "/matchups");
        if (!res.ok) throw new Error(res.status);
        const raw = await res.json();
        data = {};
        for (const m of raw) data[m.hero_id] = { games: m.games_played, wins: m.wins };
        cacheSet("od:mu:" + enemyId, data);
      } catch (e) {
        console.warn("OpenDota Matchups nicht erreichbar", e);
        return null;
      }
    }
    state.matchups[enemyId] = data;
    return data;
  }

  window.OpenDota = { state, loadHeroStats, loadProStats, loadMatchups };
})();
