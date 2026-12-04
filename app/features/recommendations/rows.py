"""
Öneri ekranı için Netflix tarzı satırlar ve kısa gerekçeler (arayüz kompozisyon katmanı).

Önemli: Skorlama `services.get_personalized_recommendations` içinde değişmeden yapılır.
Bu modül yalnızca algoritmanın çıktısını (match_score, seed_sources, matched_genres,
matched_keywords) satırlara dağıtır ve kısa gerekçe metni üretir.

Satırlar:
- "Sana özel": en yüksek uyum skorlu yapımlar
- "Çünkü X yapımını izledin": algoritmanın referans aldığı (seed_sources) yapıma göre gruplanmış öneriler
- "X gibi daha fazlası": kullanıcının "Daha fazla böyle" dediği yapımla tür paylaşan öneriler
- "Keşfet": kullanıcının en sevdiği türlerin dışındaki yüksek puanlı yapımlar (filtre balonunu kırmak için)

Geri bildirim filtresi: "İlgilenmiyorum" ve "Zaten izledim" denen yapımlar skorlamadan SONRA
satırlardan çıkarılır; böylece diğer yapımların skorları hiç değişmez.
"""

from typing import Any, Dict, List, Optional, Set, Tuple

from app.features.catalog.repository import CatalogRepository, extract_genre_names
from app.features.recommendations.feedback_repository import FeedbackRepository
from app.features.recommendations.services import get_personalized_recommendations

ROW_SIZE = 12
MIN_ROW_ITEMS = 3
FULL_RANKING_LIMIT = 100000  # tüm izlenmemiş yapımları skorla (katalog küçük, maliyet düşük)

Key = Tuple[int, str]


def _key(item: Dict[str, Any]) -> Key:
    return int(item.get("tmdb_id", 0)), str(item.get("media_type", "movie"))


def _vote(item: Dict[str, Any]) -> str:
    try:
        return f"{float(item.get('vote_average') or 0):.1f}"
    except (TypeError, ValueError):
        return "–"


def _liked_genres(profile: Dict[str, Any]) -> Set[str]:
    return {g for g, w in (profile.get("genre_weights") or {}).items() if w > 0}


def short_reason(rec: Dict[str, Any], liked: Set[str], use_seeds: bool = True) -> str:
    """Kartın altındaki tek satırlık gerekçe (algoritmanın çıktısından)."""
    if rec.get("is_cold_start"):
        return f"Herkesin sevdiği · ⭐ {_vote(rec)}"
    seeds = [s.get("title") for s in (rec.get("seed_sources") or []) if s.get("title")]
    genres = [g for g in (rec.get("matched_genres") or []) if g in liked]
    keywords = rec.get("matched_keywords") or []
    if seeds and use_seeds:
        # Kısa tutulur (kartta en fazla 2 satır): referans yapım + ayırt edici ortak öğe
        detail = genres[0] if genres else (keywords[0] if keywords else "")
        return f"{seeds[0]} gibi" + (f" · {detail}" if detail else "")
    if genres and keywords:
        return f"{' + '.join(genres[:2])} · ortak tema: {keywords[0]}"
    if genres:
        return f"Sevdiğin türler: {', '.join(genres[:2])}"
    return f"Yüksek puanlı · ⭐ {_vote(rec)}"


def _card(rec: Dict[str, Any], liked: Set[str], reason: Optional[str] = None) -> Dict[str, Any]:
    genres = extract_genre_names(rec.get("genres"))
    real_matched = [g for g in (rec.get("matched_genres") or []) if g in liked]
    return {
        "tmdb_id": int(rec.get("tmdb_id", 0)),
        "media_type": rec.get("media_type", "movie"),
        "title": rec.get("title", ""),
        "poster_path": CatalogRepository.normalize_poster_url(rec.get("poster_path")),
        "release_year": rec.get("release_year") or "",
        "vote_average": rec.get("vote_average"),
        "match_score": rec.get("match_score"),
        "reason": reason or short_reason(rec, liked),
        "why_recommended": rec.get("why_recommended", ""),
        "genres": genres,
        "matched_genres": real_matched,
        "matched_keywords": rec.get("matched_keywords") or [],
        "keywords": rec.get("keywords") or [],
        "seed_sources": rec.get("seed_sources") or [],
    }


def _take(pool: List[Dict[str, Any]], used: Set[Key], n: int = ROW_SIZE, allow_used: bool = False) -> List[Dict[str, Any]]:
    out = []
    for rec in pool:
        k = _key(rec)
        if not allow_used and k in used:
            continue
        out.append(rec)
        if len(out) >= n:
            break
    return out


def build_recommendation_rows(
    watchlist_items: List[Dict[str, Any]],
    user_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Öneri ekranının tüm satırlarını ve özet bilgilerini döndürür."""
    data = get_personalized_recommendations(limit=FULL_RANKING_LIMIT, watchlist_items=watchlist_items)
    profile = data["profile"]
    liked = _liked_genres(profile)
    feedback = FeedbackRepository.load(user_id) if user_id else {"events": [], "genre_prefs": []}
    excluded = FeedbackRepository.excluded_keys(user_id) if user_id else set()
    pool = [r for r in data["recommendations"] if _key(r) not in excluded]

    rows: List[Dict[str, Any]] = []
    used: Set[Key] = set()

    if data.get("is_cold_start"):
        start = _take(pool, used)
        rows.append({
            "id": "cold-start",
            "title": "Başlangıç için popüler yapımlar",
            "subtitle": "Birkaçını işaretle; önerilerin anında sana göre şekillensin.",
            "items": [_card(r, liked) for r in start],
        })
        return {
            "rows": rows,
            "is_cold_start": True,
            "watchlist_count": 0,
            "profile": _profile_summary(profile),
            "more_like_this_keys": [],
        }

    # 1) Sana özel
    for_you = _take(pool, used)
    used.update(_key(r) for r in for_you)
    rows.append({
        "id": "for-you",
        "title": "Sana özel",
        "subtitle": "Zevk profiline en çok uyan yapımlar",
        "items": [_card(r, liked) for r in for_you],
    })

    # 2) "X gibi daha fazlası" (kullanıcının "Daha fazla böyle" sinyali)
    catalog_by_key = {_key(i): i for i in CatalogRepository.get_all()}
    for event in sorted(feedback.get("events", []), key=lambda e: e.get("at", ""), reverse=True):
        if event.get("action") != "more_like_this":
            continue
        source = catalog_by_key.get((int(event["tmdb_id"]), str(event.get("media_type", "movie"))))
        if not source:
            continue
        src_genres = set(extract_genre_names(source.get("genres")))
        similar = [
            r for r in pool
            if _key(r) != _key(source) and len(src_genres & set(extract_genre_names(r.get("genres")))) >= 2
        ]
        picked = _take(similar, used) or _take(similar, used, allow_used=True)
        if len(picked) >= MIN_ROW_ITEMS:
            used.update(_key(r) for r in picked)
            title = source.get("title", "")
            rows.append({
                "id": f"more-{_key(source)[1]}-{_key(source)[0]}",
                "title": f"{title} gibi daha fazlası",
                "subtitle": "“Daha fazla böyle” dediğin için",
                "items": [_card(r, liked, f"{title} ile ortak türler: {', '.join(sorted(src_genres & set(extract_genre_names(r.get('genres'))))[:2])}") for r in picked],
            })
        if sum(1 for row in rows if row["id"].startswith("more-")) >= 1:
            break

    # 3) "Çünkü X yapımını izledin" (algoritmanın referans aldığı yapıma göre)
    by_seed: Dict[str, List[Dict[str, Any]]] = {}
    for rec in pool:
        seeds = rec.get("seed_sources") or []
        if seeds and seeds[0].get("title"):
            by_seed.setdefault(seeds[0]["title"], []).append(rec)
    seed_rows = 0
    for seed_title, recs in sorted(by_seed.items(), key=lambda kv: len(kv[1]), reverse=True):
        picked = _take(recs, used)
        if len(picked) < MIN_ROW_ITEMS:
            picked = _take(recs, used, allow_used=True)
        if len(picked) < MIN_ROW_ITEMS:
            continue
        used.update(_key(r) for r in picked)
        rows.append({
            "id": f"because-{seed_rows}",
            "title": f"Çünkü {seed_title} yapımını izledin",
            "subtitle": "Yüksek puan verdiğin yapıma benzer türler ve temalar",
            # Satır başlığı referans yapımı zaten söylediği için kartta tür/tema gerekçesi gösterilir
            "items": [_card(r, liked, short_reason(r, liked, use_seeds=False)) for r in picked],
        })
        seed_rows += 1
        if seed_rows >= 2:
            break

    # 4) Keşfet: en sevilen 3 türün dışında kalan yüksek puanlı yapımlar
    top_genres = {g["name"] for g in (profile.get("favorite_genres") or [])[:3]}
    explore_pool = [
        r for r in pool
        if not (set(extract_genre_names(r.get("genres"))) & top_genres)
    ]
    explore_pool.sort(key=lambda r: (float(r.get("vote_average") or 0), float(r.get("popularity") or 0)), reverse=True)
    explore = _take(explore_pool, used)
    if len(explore) >= MIN_ROW_ITEMS:
        rows.append({
            "id": "explore",
            "title": "Keşfet: alışkanlıklarının dışından",
            "subtitle": "Az izlediğin türlerden, beğeni toplamış yapımlar",
            "items": [
                _card(r, liked, f"Farklı bir tür: {(extract_genre_names(r.get('genres')) or ['–'])[0]} · ⭐ {_vote(r)}")
                for r in explore
            ],
        })

    return {
        "rows": rows,
        "is_cold_start": False,
        "watchlist_count": len(watchlist_items),
        "profile": _profile_summary(profile),
        # Arayüzde "Daha fazla böyle" düğmesinin basılı görünmesi için
        "more_like_this_keys": [
            f"{e.get('media_type', 'movie')}_{int(e.get('tmdb_id', 0))}"
            for e in feedback.get("events", []) if e.get("action") == "more_like_this"
        ],
    }


def _profile_summary(profile: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "favorite_genres": [g["name"] for g in (profile.get("favorite_genres") or [])[:4]],
        "preferred_format_label": profile.get("preferred_format_label", ""),
    }
