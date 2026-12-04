"""Recommendations feature endpoint'leri (Bana Özel Top 10 Öneriler sayfası ve JSON API'si)."""

from flask import Blueprint, jsonify, render_template, request
from app.features.auth.services import get_current_user
from app.features.recommendations.services import (
    TOP_RECOMMENDATIONS_LIMIT,
    get_personalized_recommendations,
    get_time_of_day_movie_showcase,
)
from app.features.watchlist.repository import WatchlistRepository

recommendations_bp = Blueprint(
    "recommendations",
    __name__,
    template_folder="templates",
)


@recommendations_bp.route("/oneriler")
@recommendations_bp.route("/recommendations")
def recommendations_page():
    """
    Bana Özel Öneriler (Top 10) sayfası görünümü.
    - Oturum açmış veya izleme verisi olan kullanıcılar için %65 Kişisel Tür/Format Uyumu + %35 Kalite
      formülüyle henüz izlenmemiş en yüksek uyum skorlu Top 10 yapımı sunar.
    - Henüz hiç izleme/puan verisi olmayan kullanıcılar için Cold-Start kuralıyla katalogdaki
      en yüksek kalite/popülerlik skorlu Top 10 başlangıç önerisini sunar.
    """
    current_user = get_current_user()
    watchlist_items = WatchlistRepository.get_all()
    data = get_personalized_recommendations(limit=TOP_RECOMMENDATIONS_LIMIT, watchlist_items=watchlist_items)
    time_slot_showcase = get_time_of_day_movie_showcase(
        current_user=current_user,
        watchlist_items=watchlist_items,
    )
    watchlist_count = len(watchlist_items)

    return render_template(
        "recommendations/recommendations.html",
        recommendations=data["recommendations"],
        profile=data["profile"],
        watchlist_empty=data["watchlist_empty"],
        is_cold_start=data.get("is_cold_start", False),
        watchlist_count=watchlist_count,
        time_slot_showcase=time_slot_showcase,
        active_page="recommendations",
    )


@recommendations_bp.route("/api/recommendations/time-slot-movie", methods=["GET"])
def api_time_slot_movie():
    """
    Günün Vaktine Özel Film (00:00, 08:00, 16:00) verisini JSON olarak döndürür.
    Üye filmi 'İzledim' olarak işaretlediğinde anında kişisel yedek filme geçiş için kullanılır.
    """
    current_user = get_current_user()
    showcase = get_time_of_day_movie_showcase(current_user=current_user)
    return jsonify(showcase)


@recommendations_bp.route("/api/recommendations", methods=["GET"])
def api_recommendations():
    """Aktif oturumdaki kullanıcının Top 10 önerilerini JSON olarak döndürür."""
    data = get_personalized_recommendations(limit=TOP_RECOMMENDATIONS_LIMIT)
    return jsonify(data)


@recommendations_bp.route("/api/recommendations/preview", methods=["POST"])
def api_recommendations_preview():
    """
    Misafir kullanıcıların bellek içi (client-side JS state) izleme listesiyle
    dinamik Top 10 öneri algoritmasını çalıştırmasını sağlar.
    """
    payload = request.get_json(silent=True) or {}
    guest_watchlist = payload.get("watchlist") or []
    if not isinstance(guest_watchlist, list):
        guest_watchlist = []

    data = get_personalized_recommendations(
        limit=TOP_RECOMMENDATIONS_LIMIT,
        watchlist_items=guest_watchlist,
    )
    return jsonify(data)


# ---------------------------------------------------------------------------
# Satırlı (Netflix tarzı) açıklamalı öneriler ve geri bildirim
# ---------------------------------------------------------------------------
from app.features.recommendations.feedback_repository import VALID_ACTIONS, FeedbackRepository  # noqa: E402
from app.features.recommendations.rows import build_recommendation_rows  # noqa: E402


@recommendations_bp.route("/api/recommendations/rows", methods=["GET", "POST"])
def api_recommendation_rows():
    """
    Öneri ekranının satırlarını döndürür.
    - GET: oturumdaki kullanıcının izleme listesiyle
    - POST {"watchlist": [...]}: misafirin tarayıcıdaki geçici listesiyle (önizleme)
    """
    user = get_current_user()
    if request.method == "POST" and not user:
        payload = request.get_json(silent=True) or {}
        watchlist_items = payload.get("watchlist") if isinstance(payload.get("watchlist"), list) else []
    else:
        watchlist_items = WatchlistRepository.get_all()
    data = build_recommendation_rows(watchlist_items, user_id=user["id"] if user else None)
    data["is_authenticated"] = bool(user)
    return jsonify(data)


@recommendations_bp.route("/api/recommendations/feedback", methods=["POST", "DELETE"])
def api_recommendation_feedback():
    """
    Öneri geri bildirimi kaydeder ("İlgilenmiyorum", "Zaten izledim", "Daha fazla böyle").
    DELETE aynı gövdeyle çağrılırsa geri alır.
    """
    user = get_current_user()
    if not user:
        return jsonify({
            "error": "login_required",
            "message": "Geri bildirimlerin kalıcı olsun diye giriş yapman gerekiyor.",
        }), 401
    payload = request.get_json(silent=True) or {}
    action = str(payload.get("action", ""))
    media_type = str(payload.get("media_type", "movie"))
    try:
        tmdb_id = int(payload.get("tmdb_id"))
    except (TypeError, ValueError):
        return jsonify({"error": "bad_request", "message": "Yapım bilgisi eksik. Sayfayı yenileyip tekrar dene."}), 400
    if action not in VALID_ACTIONS or media_type not in ("movie", "tv"):
        return jsonify({"error": "bad_request", "message": "Geçersiz geri bildirim. Sayfayı yenileyip tekrar dene."}), 400

    if request.method == "DELETE":
        removed = FeedbackRepository.remove_event(user["id"], tmdb_id, media_type, action)
        return jsonify({"status": "ok", "removed": removed})
    event = FeedbackRepository.add_event(user["id"], tmdb_id, media_type, action)
    return jsonify({"status": "ok", "event": event})
