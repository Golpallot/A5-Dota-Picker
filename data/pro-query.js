// SQL-Abfragen für die Meta-Zahlen (OpenDota Explorer). Genutzt von js/opendota.js und scripts/update-heroes.ps1.
// {PATCH} wird durch den Startzeitpunkt des aktuellen Patches ersetzt (siehe window.PATCH in data/config.js).
// Dadurch zählen ausschließlich Spiele ab 7.42 – alles davor ist für den Draft wertlos.

// Pub-Winrates Divine+ (avg_rank_tier >= 70), nur Ranked All Pick ab 15 Minuten
window.PUB_QUERY = `
WITH m AS (
  SELECT radiant_win, radiant_team, dire_team FROM public_matches
  WHERE start_time >= {PATCH} AND avg_rank_tier >= 70 AND duration > 900 AND lobby_type = 7 AND game_mode = 22
)
SELECT hero_id, count(*) spiele, sum(CASE WHEN gewonnen THEN 1 ELSE 0 END) siege FROM (
  SELECT unnest(radiant_team) hero_id, radiant_win gewonnen FROM m
  UNION ALL
  SELECT unnest(dire_team) hero_id, NOT radiant_win gewonnen FROM m
) t
WHERE hero_id > 0
GROUP BY hero_id
`;

// Profi-Turniere: premium = Tier 1, professional = Tier 2
window.PRO_QUERY = `
SELECT pb.hero_id,
  sum(CASE WHEN pb.is_pick AND l.tier='premium' THEN 1 ELSE 0 END) p1,
  sum(CASE WHEN pb.is_pick AND l.tier='premium' AND (pb.team=0) = m.radiant_win THEN 1 ELSE 0 END) w1,
  sum(CASE WHEN NOT pb.is_pick AND l.tier='premium' THEN 1 ELSE 0 END) b1,
  sum(CASE WHEN pb.is_pick AND l.tier='professional' THEN 1 ELSE 0 END) p2,
  sum(CASE WHEN pb.is_pick AND l.tier='professional' AND (pb.team=0) = m.radiant_win THEN 1 ELSE 0 END) w2,
  sum(CASE WHEN NOT pb.is_pick AND l.tier='professional' THEN 1 ELSE 0 END) b2
FROM picks_bans pb JOIN matches m USING(match_id) JOIN leagues l USING(leagueid)
WHERE l.tier IN ('premium','professional') AND m.start_time >= {PATCH}
GROUP BY pb.hero_id ORDER BY count(*) DESC
`;

window.PRO_GAMES_QUERY = `
SELECT l.tier, count(DISTINCT m.match_id) n FROM matches m JOIN leagues l USING(leagueid)
WHERE l.tier IN ('premium','professional') AND m.start_time >= {PATCH}
GROUP BY l.tier
`;
