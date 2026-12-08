"""Profile feature endpoint'leri (Aktif oturumdaki kullanıcının profili, istatistikleri ve 3 favori içeriği)."""

from flask import Blueprint, jsonify, render_template, request
from app.features.auth.services import get_current_user, login_required
from app.features.profile.services import (
    build_favorite_candidates,
    compute_user_profile_metrics,
    count_user_comments,
    get_dynamic_user_profile,
    get_user_favorites,
    save_user_favorites,
)
from app.features.watchlist.services import get_user_watchlist, get_watchlist_stats
from app.features.recommendations.services import build_user_interest_profile

profile_bp = Blueprint(
    "profile",
    __name__,
    template_folder="templates",
)


@profile_bp.route("/profil")
@profile_bp.route("/profile")
@login_required
def profil():
    """Giriş yapmış kullanıcının duvar vitrini tasarımlı profil sayfası."""
    current_user = get_current_user()
    kullanici_bilgisi = get_dynamic_user_profile(current_user)
    items = get_user_watchlist()
    stats = get_watchlist_stats()
    profile_metrics = compute_user_profile_metrics(items)
    taste_profile = build_user_interest_profile(items)

    yearly_by_key = profile_metrics["yearly_stats"]["by_key"]
    this_year_data = yearly_by_key.get("2026") or {"total_count": 0, "movie_count": 0, "tv_count": 0}
    all_time_data = yearly_by_key.get("all") or {
        "total_count": len(items),
        "movie_count": stats.get("movie_count", 0),
        "tv_count": stats.get("tv_count", 0),
    }

    comment_count = count_user_comments(current_user.get("username", "") if current_user else "")
    favorites = get_user_favorites(current_user.get("id") if current_user else None)
    # Her zaman soldan doldurulmuş tam 3 slot
    favorite_slots = [favorites[i] if i < len(favorites) else None for i in range(3)]
    favorite_candidates = build_favorite_candidates(items)

    requested_year = (request.args.get("year") or "2026").strip().lower()
    valid_keys = {t["year_key"] for t in profile_metrics["yearly_stats"]["tabs"]}
    selected_year = requested_year if requested_year in valid_keys else "2026"

    return render_template(
        "profile/profil.html",
        kullanici=kullanici_bilgisi,
        stats=stats,
        metrics=profile_metrics,
        this_year_stats=this_year_data,
        all_time_stats=all_time_data,
        comment_count=comment_count,
        favorites=favorites,
        favorite_slots=favorite_slots,
        favorite_candidates=favorite_candidates,
        yearly_stats=profile_metrics["yearly_stats"],
        selected_year=selected_year,
        profile=taste_profile,
        recent_items=items[:6],
        active_page="profile",
    )


@profile_bp.route("/api/profile/favorites", methods=["POST"])
@login_required
def api_save_favorites():
    """Kullanıcının en fazla 3 favori içeriğini soldan sağa sıralı kaydeder."""
    current_user = get_current_user()
    if not current_user:
        return jsonify({"error": "Oturum gerekli"}), 401

    payload = request.get_json(silent=True) or {}
    raw_list = payload.get("favorites")
    if not isinstance(raw_list, list):
        return jsonify({"error": "favorites listesi zorunludur"}), 400

    saved = save_user_favorites(str(current_user["id"]), raw_list)
    slots = [saved[i] if i < len(saved) else None for i in range(3)]
    return jsonify({
        "status": "ok",
        "favorites": saved,
        "slots": slots,
    })
