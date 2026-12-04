"""Onboarding endpoint'leri: `/baslangic` sayfası ve tür tercihi kaydı."""

from flask import Blueprint, jsonify, render_template, request

from app.features.auth.services import get_current_user, login_required
from app.features.onboarding.services import get_onboarding_grid
from app.features.recommendations.feedback_repository import FeedbackRepository
from app.features.watchlist.repository import WatchlistRepository

onboarding_bp = Blueprint(
    "onboarding",
    __name__,
    template_folder="templates",
)


@onboarding_bp.route("/baslangic")
@login_required
def start():
    """Kayıt sonrası ilk ekran: popüler yapımlardan tek tıkla "izledim" seçimi."""
    user = get_current_user()
    watchlist = WatchlistRepository.get_all(user_id=user["id"])
    grid = get_onboarding_grid(watchlist)
    prefs = FeedbackRepository.load(user["id"]).get("genre_prefs", [])
    next_url = request.args.get("next") or ""
    if not next_url.startswith("/") or next_url.startswith("//"):
        next_url = ""
    return render_template(
        "onboarding/onboarding.html",
        grid=grid,
        genre_prefs=prefs,
        next_url=next_url,
        active_page="onboarding",
    )


@onboarding_bp.route("/api/preferences/genres", methods=["POST"])
@login_required
def save_genre_prefs():
    """Onboarding'deki isteğe bağlı tür seçimini kaydeder."""
    user = get_current_user()
    payload = request.get_json(silent=True) or {}
    genres = payload.get("genres") if isinstance(payload.get("genres"), list) else []
    saved = FeedbackRepository.set_genre_prefs(user["id"], genres)
    return jsonify({"status": "ok", "genre_prefs": saved})
