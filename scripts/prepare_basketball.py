#!/usr/bin/env python3
"""Kaggle 'NBA Stats (1947-present)' verisini oyun tablolarina cevirir (YEREL DENEME icin).
Kullanim: python3 hazirla.py <kaggle_klasoru> <cikti_klasoru>
Gerekli dosyalar: Advanced.csv, Player Career Info.csv, Team Abbrev.csv
Cikti: teams.csv, players.csv, player_teams.csv, player_transfers.csv
"""
import csv, os, sys
from collections import Counter, defaultdict

ILK_SEZON = 1977
# Tasinan / adi degisen takimlar -> bugunku kod
TASINAN = {'SEA':'OKC','NJN':'BRK','NYN':'BRK','VAN':'MEM','NOH':'NOP','NOK':'NOP','CHH':'CHO','CHA':'CHO',
           'WSB':'WAS','KCK':'SAC','SDC':'LAC','BUF':'LAC','NOJ':'UTA'}
DOGU = set('ATL BOS BRK CHI CHO CLE DET IND MIA MIL NYK ORL PHI TOR WAS'.split())

def oku(klasor, ad):
    with open(os.path.join(klasor, ad), encoding='utf-8-sig', newline='') as f:
        yield from csv.DictReader(f)

def sayi(x):
    try: return float(x)
    except (TypeError, ValueError): return 0.0

def hazirla(girdi):
    satirlar = list(oku(girdi, 'Team Abbrev.csv'))
    son = max(int(r['season']) for r in satirlar)
    teams = {r['abbreviation']: r['team'] for r in satirlar if int(r['season']) == son and r['lg'] == 'NBA'
             and r['abbreviation'] not in ('NA', '')}
    bilgi = {r['player_id']: r for r in oku(girdi, 'Player Career Info.csv')}
    oynadi, ws, ad, bilinmeyen = defaultdict(lambda: defaultdict(lambda: [0, 9999, 0])), defaultdict(float), {}, set()
    sezonlar = defaultdict(lambda: defaultdict(list))   # oyuncu -> sezon -> takimlar (dosyadaki sira kronolojik)
    for r in oku(girdi, 'Advanced.csv'):
        s = int(r['season'])
        if r['lg'] != 'NBA' or s < ILK_SEZON: continue
        t, pid = r['team'], r['player_id']
        if t == 'TOT' or t.endswith('TM'):      # sezon toplami satiri
            continue
        ad[pid] = r['player']; ws[pid] += sayi(r['ws'])
        kod = TASINAN.get(t, t)
        if kod not in teams: bilinmeyen.add(t); continue
        k = oynadi[pid][kod]
        sezonlar[pid][s].append(kod)
        k[0] += int(sayi(r['g'])); k[1] = min(k[1], s); k[2] = max(k[2], s)
    sirali = sorted(oynadi, key=lambda p: (-ws[p], p))
    sira = {p: i + 1 for i, p in enumerate(sirali)}
    # Ayni adli oyuncular: "Patrick Ewing (1962)" / "Patrick Ewing (1984)"
    tekrar = Counter(ad.values())
    for p in ad:
        if tekrar[ad[p]] > 1:
            ad[p] = f"{ad[p]} ({bilgi[p]['birth_date'][:4]})"
    # Kariyer yolu: art arda ayni takim tek adim sayilir, takima geri donus ayri adimdir
    yol = {}
    for p, y in sezonlar.items():
        adimlar = []
        for s in sorted(y):
            for t in y[s]:
                if not adimlar or adimlar[-1][0] != t: adimlar.append((t, s))
        yol[p] = adimlar
    return teams, bilgi, oynadi, ad, sira, yol, bilinmeyen, son

if __name__ == '__main__':
    girdi, cikti = sys.argv[1:3]
    teams, bilgi, oynadi, ad, sira, yol, bilinmeyen, son = hazirla(girdi)
    os.makedirs(cikti, exist_ok=True)
    def yaz(isim, basliklar, satirlar):
        with open(os.path.join(cikti, isim), 'w', encoding='utf-8', newline='') as f:
            w = csv.writer(f); w.writerow(basliklar); w.writerows(satirlar)
    yaz('teams.csv', ['sport','external_id','name','league'],
        [('basketball', k, v, 'Eastern Conference' if k in DOGU else 'Western Conference') for k, v in sorted(teams.items())])
    yaz('players.csv', ['sport','external_id','name','position','birth_date','fame_rank','popularity_score','team_count'],
        [('basketball', p, ad[p], bilgi.get(p, {}).get('pos', ''), bilgi.get(p, {}).get('birth_date', ''), sira[p],
          max(0, 10000 - sira[p]), len(oynadi[p]))
         for p in sorted(oynadi, key=sira.get)])
    yaz('player_teams.csv', ['player_external_id','team_external_id','games','first_season','last_season'],
        [(p, t, *v) for p in sorted(oynadi) for t, v in sorted(oynadi[p].items())])
    yaz('player_transfers.csv', ['player_external_id','step','from_team_external_id','to_team_external_id','season'],
        [(p, i, '' if i == 0 else yol[p][i-1][0], t, s) for p in sorted(yol) for i, (t, s) in enumerate(yol[p])])
    print(f'{len(teams)} takim, {len(oynadi)} oyuncu, sezonlar {ILK_SEZON}-{son}, eslesmeyen kod: {sorted(bilinmeyen)}')
