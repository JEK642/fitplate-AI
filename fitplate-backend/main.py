"""FitPlate AI - Backend API (FastAPI + Supabase + model AI ONNX)."""
import io
import json
import os
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

import numpy as np
import onnxruntime as ort
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from PIL import Image
from pydantic import BaseModel, Field
from supabase import create_client

# =====================================================================
# KONFIGURASI
# =====================================================================
load_dotenv()

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_SECRET_KEY = os.environ["SUPABASE_SECRET_KEY"]

# Alamat frontend yang boleh memanggil API ini (pisahkan dengan koma).
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")]
# Endpoint /dev/login hanya untuk pengujian. Set ENABLE_DEV_LOGIN=false saat dipublikasikan.
ENABLE_DEV_LOGIN = os.getenv("ENABLE_DEV_LOGIN", "true").lower() == "true"

DEFAULT_TZ = "Asia/Jakarta"
UTC_FMT = "%Y-%m-%dT%H:%M:%SZ"

MODEL_VERSION = "mobilenetv3-v1"
MODEL_DIR = Path(__file__).parent / "model"
IMAGE_TYPES = ("image/jpeg", "image/png", "image/webp")
MAX_IMAGE_BYTES = 5_000_000

supabase = create_client(SUPABASE_URL, SUPABASE_SECRET_KEY)

app = FastAPI(title="FitPlate AI API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

bearer = HTTPBearer()
bearer_optional = HTTPBearer(auto_error=False)


# =====================================================================
# FUNGSI BANTU
# =====================================================================
def get_zone(tz: str) -> ZoneInfo:
    try:
        return ZoneInfo(tz)
    except Exception:
        raise HTTPException(400, "Zona waktu tidak valid")


def local_today() -> str:
    """Tanggal hari ini (WIB) dalam format YYYY-MM-DD."""
    return datetime.now(ZoneInfo(DEFAULT_TZ)).date().isoformat()


def day_start_utc(day: date, zone: ZoneInfo, plus_days: int = 0) -> str:
    """Awal hari (zona pengguna) dalam UTC, siap dipakai untuk filter consumed_at."""
    start = datetime.combine(day, time.min, tzinfo=zone) + timedelta(days=plus_days)
    return start.astimezone(timezone.utc).strftime(UTC_FMT)


def as_utc(dt: datetime) -> datetime:
    """Anggap waktu tanpa zona sebagai UTC."""
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def norm(s: str) -> str:
    """Samakan 'Gado-gado', 'gado_gado', dan 'gado gado' agar bisa dicocokkan."""
    return s.lower().replace("-", " ").replace("_", " ").strip()


# =====================================================================
# AUTENTIKASI
# =====================================================================
def _user_id_from_token(token: str) -> str:
    return supabase.auth.get_user(token).user.id


def get_current_user_id(cred: HTTPAuthorizationCredentials = Depends(bearer)) -> str:
    """Wajib login. user_id selalu diambil dari token, bukan dari data kiriman."""
    try:
        return _user_id_from_token(cred.credentials)
    except Exception:
        raise HTTPException(401, "Token tidak valid atau kedaluwarsa")


def get_optional_user_id(
    cred: HTTPAuthorizationCredentials | None = Depends(bearer_optional),
) -> str | None:
    """Boleh tanpa login (tamu). Mengembalikan None jika tidak ada token valid."""
    if cred is None:
        return None
    try:
        return _user_id_from_token(cred.credentials)
    except Exception:
        return None


# =====================================================================
# PERHITUNGAN NUTRISI
# =====================================================================
def compute_nutrition(food_id: int, grams: float | None, portion_id: int | None) -> dict:
    # Wajib salah satu: grams ATAU portion_id
    if (grams is None) == (portion_id is None):
        raise HTTPException(400, "Isi salah satu: grams atau portion_id")

    food = (
        supabase.table("foods").select("id, name")
        .eq("id", food_id).eq("is_active", True)
        .limit(1).execute().data
    )
    if not food:
        raise HTTPException(404, "Makanan tidak ditemukan")

    if portion_id is not None:
        portion = (
            supabase.table("food_portions").select("weight_grams")
            .eq("id", portion_id)
            .eq("food_id", food_id)  # porsi harus milik makanan ini
            .limit(1).execute().data
        )
        if not portion:
            raise HTTPException(400, "Porsi tidak sesuai dengan makanan")
        grams = float(portion[0]["weight_grams"])

    nutrition = (
        supabase.table("food_nutrition")
        .select("calories, protein, carbs, fat, basis_grams")
        .eq("food_id", food_id).limit(1).execute().data
    )
    if not nutrition:
        raise HTTPException(404, "Data nutrisi belum tersedia")

    n = nutrition[0]
    factor = grams / float(n["basis_grams"])
    return {
        "food": food[0]["name"],
        "weight_grams": grams,
        "calories": round(float(n["calories"]) * factor, 2),
        "protein": round(float(n["protein"]) * factor, 2),
        "carbs": round(float(n["carbs"]) * factor, 2),
        "fat": round(float(n["fat"]) * factor, 2),
    }


# =====================================================================
# UMUM DAN DAFTAR MAKANAN
# =====================================================================
@app.get("/")
def root():
    return {"status": "ok"}


@app.get("/foods")
def list_foods():
    return (
        supabase.table("foods").select("id, name, category")
        .eq("is_active", True).order("name").execute().data
    )


@app.get("/foods/{food_id}/portions")
def list_portions(food_id: int):
    return (
        supabase.table("food_portions")
        .select("id, portion_name, weight_grams")
        .eq("food_id", food_id)
        .order("weight_grams")
        .execute().data
    )


@app.get("/foods/{food_id}/nutrition")
def get_nutrition(
    food_id: int,
    grams: float | None = Query(default=None, gt=0),
    portion_id: int | None = None,
):
    return compute_nutrition(food_id, grams, portion_id)


# =====================================================================
# LOGIN UNTUK PENGUJIAN (matikan di produksi: ENABLE_DEV_LOGIN=false)
# =====================================================================
class LoginBody(BaseModel):
    email: str
    password: str


if ENABLE_DEV_LOGIN:

    @app.post("/dev/login")
    def dev_login(body: LoginBody):
        client = create_client(SUPABASE_URL, SUPABASE_SECRET_KEY)
        try:
            res = client.auth.sign_in_with_password(
                {"email": body.email, "password": body.password}
            )
        except Exception:
            raise HTTPException(401, "Email atau password salah")
        return {"access_token": res.session.access_token}


# =====================================================================
# CATATAN MAKAN
# =====================================================================
class FoodLogIn(BaseModel):
    food_id: int
    grams: float | None = Field(default=None, gt=0)
    portion_id: int | None = None
    prediction_id: UUID | None = None
    consumed_at: datetime | None = None
    client_entry_id: UUID | None = None


class FoodLogUpdate(BaseModel):
    food_id: int | None = None
    grams: float | None = Field(default=None, gt=0)
    portion_id: int | None = None
    consumed_at: datetime | None = None


@app.post("/food-logs", status_code=201)
def create_food_log(body: FoodLogIn, user_id: str = Depends(get_current_user_id)):
    # Cegah data ganda untuk catatan yang sama (penting saat migrasi guest)
    if body.client_entry_id:
        existing = (
            supabase.table("food_logs").select("*")
            .eq("user_id", user_id)
            .eq("client_entry_id", str(body.client_entry_id))
            .limit(1).execute().data
        )
        if existing:
            return existing[0]

    # Prediksi harus milik pengguna yang sama
    if body.prediction_id:
        pred = (
            supabase.table("food_predictions").select("id")
            .eq("id", str(body.prediction_id)).eq("user_id", user_id)
            .limit(1).execute().data
        )
        if not pred:
            raise HTTPException(400, "Prediksi tidak ditemukan")

    n = compute_nutrition(body.food_id, body.grams, body.portion_id)
    consumed_at = body.consumed_at or datetime.now(timezone.utc)

    row = {
        "user_id": user_id,
        "food_id": body.food_id,
        "portion_id": body.portion_id,
        "prediction_id": str(body.prediction_id) if body.prediction_id else None,
        "weight_grams": n["weight_grams"],
        "calories_snapshot": n["calories"],
        "protein_snapshot": n["protein"],
        "carbs_snapshot": n["carbs"],
        "fat_snapshot": n["fat"],
        "consumed_at": as_utc(consumed_at).isoformat(),
        "client_entry_id": str(body.client_entry_id) if body.client_entry_id else None,
    }
    return supabase.table("food_logs").insert(row).execute().data[0]


@app.get("/food-logs")
def list_food_logs(
    limit: int = Query(default=20, ge=1, le=100),
    date_from: date | None = Query(default=None, alias="from"),
    date_to: date | None = Query(default=None, alias="to"),
    tz: str = DEFAULT_TZ,
    user_id: str = Depends(get_current_user_id),
):
    zone = get_zone(tz)
    q = (
        supabase.table("food_logs")
        .select("id, food_id, portion_id, weight_grams, calories_snapshot, "
                "protein_snapshot, carbs_snapshot, fat_snapshot, consumed_at, foods(name)")
        .eq("user_id", user_id)
    )
    if date_from:
        q = q.gte("consumed_at", day_start_utc(date_from, zone))
    if date_to:
        q = q.lt("consumed_at", day_start_utc(date_to, zone, plus_days=1))
    return q.order("consumed_at", desc=True).limit(limit).execute().data


@app.put("/food-logs/{log_id}")
def update_food_log(log_id: UUID, body: FoodLogUpdate, user_id: str = Depends(get_current_user_id)):
    cur = (
        supabase.table("food_logs").select("id, food_id")
        .eq("id", str(log_id)).eq("user_id", user_id)
        .limit(1).execute().data
    )
    if not cur:
        raise HTTPException(404, "Catatan tidak ditemukan")

    food_id = body.food_id or cur[0]["food_id"]
    n = compute_nutrition(food_id, body.grams, body.portion_id)  # hitung ulang snapshot
    row = {
        "food_id": food_id,
        "portion_id": body.portion_id,
        "weight_grams": n["weight_grams"],
        "calories_snapshot": n["calories"],
        "protein_snapshot": n["protein"],
        "carbs_snapshot": n["carbs"],
        "fat_snapshot": n["fat"],
    }
    if body.consumed_at:
        row["consumed_at"] = as_utc(body.consumed_at).isoformat()

    return (
        supabase.table("food_logs").update(row)
        .eq("id", str(log_id)).eq("user_id", user_id)
        .execute().data[0]
    )


@app.delete("/food-logs/{log_id}")
def delete_food_log(log_id: UUID, user_id: str = Depends(get_current_user_id)):
    res = (
        supabase.table("food_logs").delete()
        .eq("id", str(log_id)).eq("user_id", user_id)
        .execute().data
    )
    if not res:
        raise HTTPException(404, "Catatan tidak ditemukan")
    return {"deleted": True}


# =====================================================================
# PROFIL DAN TUJUAN FITNESS
# =====================================================================
class ProfileIn(BaseModel):
    age: int = Field(ge=18, le=100)
    gender: Literal["male", "female", "other"]
    height_cm: float = Field(gt=0, le=250)
    weight_kg: float = Field(gt=0, le=400)
    activity_level: Literal["sedentary", "light", "moderate", "active", "very_active"]


class GoalIn(BaseModel):
    goal_type: Literal["muscle_gain", "fat_loss"]
    target_weight_kg: float | None = Field(default=None, gt=0)


@app.put("/profile")
def save_profile(body: ProfileIn, user_id: str = Depends(get_current_user_id)):
    row = {
        "user_id": user_id,
        **body.model_dump(),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    return (
        supabase.table("profiles")
        .upsert(row, on_conflict="user_id")
        .execute().data[0]
    )


@app.get("/profile")
def get_profile(user_id: str = Depends(get_current_user_id)):
    data = (
        supabase.table("profiles").select("*")
        .eq("user_id", user_id).limit(1).execute().data
    )
    if not data:
        raise HTTPException(404, "Profil belum diisi")
    return data[0]


@app.put("/fitness-goal")
def set_goal(body: GoalIn, user_id: str = Depends(get_current_user_id)):
    today = local_today()
    # Nonaktifkan tujuan lama dulu (hanya boleh 1 tujuan aktif)
    supabase.table("fitness_goals").update(
        {"is_active": False, "end_date": today}
    ).eq("user_id", user_id).eq("is_active", True).execute()

    row = {
        "user_id": user_id,
        "goal_type": body.goal_type,
        "target_weight_kg": body.target_weight_kg,
        "start_date": today,
        "is_active": True,
    }
    return supabase.table("fitness_goals").insert(row).execute().data[0]


@app.get("/fitness-goal")
def get_goal(user_id: str = Depends(get_current_user_id)):
    data = (
        supabase.table("fitness_goals").select("*")
        .eq("user_id", user_id).eq("is_active", True)
        .limit(1).execute().data
    )
    if not data:
        raise HTTPException(404, "Belum ada tujuan fitness aktif")
    return data[0]


# =====================================================================
# TARGET HARIAN DAN RINGKASAN
# =====================================================================
ACTIVITY = {"sedentary": 1.2, "light": 1.375, "moderate": 1.55,
            "active": 1.725, "very_active": 1.9}
GENDER_CONST = {"male": 5, "female": -161, "other": -78}
MIN_CALORIES = {"male": 1500, "female": 1200, "other": 1350}
GOAL_FACTOR = {"fat_loss": 0.85, "muscle_gain": 1.10}


@app.post("/targets/auto")
def auto_target(save: bool = True, user_id: str = Depends(get_current_user_id)):
    prof = (
        supabase.table("profiles").select("*")
        .eq("user_id", user_id).limit(1).execute().data
    )
    if not prof:
        raise HTTPException(400, "Isi profil dulu (PUT /profile)")
    goal = (
        supabase.table("fitness_goals").select("goal_type")
        .eq("user_id", user_id).eq("is_active", True).limit(1).execute().data
    )
    if not goal:
        raise HTTPException(400, "Pilih tujuan fitness dulu (PUT /fitness-goal)")

    p, g = prof[0], goal[0]["goal_type"]
    w, h, age = float(p["weight_kg"]), float(p["height_cm"]), int(p["age"])
    if not (p["gender"] and p["activity_level"]):
        raise HTTPException(400, "Profil belum lengkap (gender dan aktivitas)")

    bmr = 10 * w + 6.25 * h - 5 * age + GENDER_CONST[p["gender"]]
    tdee = bmr * ACTIVITY[p["activity_level"]]
    calories = max(tdee * GOAL_FACTOR[g], MIN_CALORIES[p["gender"]])

    protein = 1.8 * w
    fat = 0.25 * calories / 9
    carbs = max((calories - protein * 4 - fat * 9) / 4, 0)

    target = {
        "calories": round(calories),
        "protein": round(protein),
        "carbs": round(carbs),
        "fat": round(fat),
    }

    if save:
        supabase.table("daily_targets").upsert(
            {"user_id": user_id, "target_date": local_today(), **target},
            on_conflict="user_id,target_date",
        ).execute()

    return {
        "bmr": round(bmr),
        "tdee": round(tdee),
        "goal_type": g,
        "target": target,
        "saved_for_today": save,
    }


@app.get("/summary")
def daily_summary(
    day: date | None = None,
    tz: str = DEFAULT_TZ,
    user_id: str = Depends(get_current_user_id),
):
    zone = get_zone(tz)
    day = day or datetime.now(zone).date()

    logs = (
        supabase.table("food_logs")
        .select("calories_snapshot, protein_snapshot, carbs_snapshot, fat_snapshot")
        .eq("user_id", user_id)
        .gte("consumed_at", day_start_utc(day, zone))
        .lt("consumed_at", day_start_utc(day, zone, plus_days=1))
        .execute().data
    )
    consumed = {
        "calories": round(sum(float(r["calories_snapshot"]) for r in logs), 2),
        "protein": round(sum(float(r["protein_snapshot"]) for r in logs), 2),
        "carbs": round(sum(float(r["carbs_snapshot"]) for r in logs), 2),
        "fat": round(sum(float(r["fat_snapshot"]) for r in logs), 2),
    }

    # Target pada hari itu; jika belum ada, pakai target terbaru sebelumnya
    t = (
        supabase.table("daily_targets")
        .select("target_date, calories, protein, carbs, fat")
        .eq("user_id", user_id)
        .lte("target_date", day.isoformat())
        .order("target_date", desc=True)
        .limit(1).execute().data
    )
    target = remaining = percent = None
    if t:
        target = {k: float(t[0][k]) for k in ("calories", "protein", "carbs", "fat")}
        remaining = {k: round(target[k] - consumed[k], 2) for k in target}
        percent = {
            k: round(consumed[k] / target[k] * 100, 1) if target[k] else None
            for k in target
        }

    return {
        "date": day.isoformat(),
        "timezone": tz,
        "meals_count": len(logs),
        "consumed": consumed,
        "target": target,
        "remaining": remaining,
        "percent": percent,
    }


# =====================================================================
# MIGRASI DATA GUEST KE AKUN
# =====================================================================
class GuestLogIn(BaseModel):
    client_entry_id: UUID
    food_id: int
    grams: float | None = Field(default=None, gt=0)
    portion_id: int | None = None
    consumed_at: datetime


class GuestDataIn(BaseModel):
    profile: ProfileIn | None = None
    goal: GoalIn | None = None
    food_logs: list[GuestLogIn] = Field(default_factory=list, max_length=500)


@app.post("/migrate-guest")
def migrate_guest(body: GuestDataIn, user_id: str = Depends(get_current_user_id)):
    result = {
        "profile": "skipped",
        "goal": "skipped",
        "logs_migrated": 0,
        "logs_already_existed": 0,
        "logs_failed": [],
    }

    # Profil: hanya disimpan jika akun belum punya
    if body.profile:
        has = (
            supabase.table("profiles").select("id")
            .eq("user_id", user_id).limit(1).execute().data
        )
        if has:
            result["profile"] = "already_exists"
        else:
            supabase.table("profiles").insert(
                {"user_id": user_id, **body.profile.model_dump()}
            ).execute()
            result["profile"] = "migrated"

    # Tujuan: hanya disimpan jika belum ada tujuan aktif
    if body.goal:
        has = (
            supabase.table("fitness_goals").select("id")
            .eq("user_id", user_id).eq("is_active", True)
            .limit(1).execute().data
        )
        if has:
            result["goal"] = "already_exists"
        else:
            supabase.table("fitness_goals").insert({
                "user_id": user_id,
                "goal_type": body.goal.goal_type,
                "target_weight_kg": body.goal.target_weight_kg,
                "start_date": local_today(),
                "is_active": True,
            }).execute()
            result["goal"] = "migrated"

    # Riwayat makan: cari yang sudah pernah masuk (satu query)
    ids = [str(log.client_entry_id) for log in body.food_logs]
    existing = set()
    if ids:
        rows = (
            supabase.table("food_logs").select("client_entry_id")
            .eq("user_id", user_id).in_("client_entry_id", ids)
            .execute().data
        )
        existing = {r["client_entry_id"] for r in rows}

    seen = set()
    for log in body.food_logs:
        cid = str(log.client_entry_id)
        if cid in existing or cid in seen:
            result["logs_already_existed"] += 1
            continue
        seen.add(cid)

        # Nilai nutrisi TIDAK diterima dari browser; selalu dihitung ulang di sini.
        try:
            n = compute_nutrition(log.food_id, log.grams, log.portion_id)
        except HTTPException as e:
            result["logs_failed"].append({"client_entry_id": cid, "reason": e.detail})
            continue

        try:
            supabase.table("food_logs").insert({
                "user_id": user_id,
                "food_id": log.food_id,
                "portion_id": log.portion_id,
                "weight_grams": n["weight_grams"],
                "calories_snapshot": n["calories"],
                "protein_snapshot": n["protein"],
                "carbs_snapshot": n["carbs"],
                "fat_snapshot": n["fat"],
                "consumed_at": as_utc(log.consumed_at).isoformat(),
                "client_entry_id": cid,
            }).execute()
            result["logs_migrated"] += 1
        except Exception:
            result["logs_failed"].append({"client_entry_id": cid, "reason": "Gagal menyimpan"})

    # Frontend hanya boleh menghapus Local Storage jika ini true
    result["safe_to_clear_local_storage"] = len(result["logs_failed"]) == 0
    return result


# =====================================================================
# PREDIKSI MAKANAN (AI)
# =====================================================================
# Model dimuat saat server menyala. Jika file model belum ada, server tetap
# berjalan dan /predict mengembalikan 503 (fitur lain tidak terganggu).
ort_session = None
INPUT_NAME = ""
CHANNELS_FIRST = False
CLASSES: list[str] = []

try:
    ort_session = ort.InferenceSession(str(MODEL_DIR / "food_model.onnx"))
    _inp = ort_session.get_inputs()[0]
    INPUT_NAME = _inp.name
    # Bentuk input NHWC [N,224,224,3] (bawaan Keras) atau NCHW [N,3,224,224]
    CHANNELS_FIRST = len(_inp.shape) == 4 and _inp.shape[1] == 3 and _inp.shape[-1] != 3
    CLASSES = json.loads((MODEL_DIR / "classes.json").read_text(encoding="utf-8"))
    print(f"[AI] Model dimuat: {len(CLASSES)} kelas, input {_inp.shape}")
except Exception as e:  # noqa: BLE001
    print(f"[AI] Model belum tersedia, /predict dinonaktifkan: {e!r}")


def load_image(data: bytes) -> np.ndarray:
    img = Image.open(io.BytesIO(data)).convert("RGB").resize((224, 224))
    x = np.asarray(img, dtype=np.float32)[None, ...]  # jangan dibagi 255
    return x.transpose(0, 3, 1, 2) if CHANNELS_FIRST else x


@app.post("/predict")
async def predict(
    file: UploadFile = File(...),
    user_id: str | None = Depends(get_optional_user_id),
):
    if ort_session is None:
        raise HTTPException(503, "Model AI belum tersedia")
    if file.content_type not in IMAGE_TYPES:
        raise HTTPException(400, "Format gambar harus JPG, PNG, atau WEBP")
    data = await file.read()
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(400, "Ukuran gambar maksimal 5 MB")

    try:
        x = load_image(data)
    except Exception:
        raise HTTPException(400, "Gambar tidak dapat dibaca")
    try:
        probs = ort_session.run(None, {INPUT_NAME: x})[0][0]
    except Exception as e:  # noqa: BLE001
        print(f"[AI] Gagal menjalankan model: {e!r}")
        raise HTTPException(500, "Model gagal memproses gambar")

    top = np.argsort(probs)[::-1][:3]
    foods = (
        supabase.table("foods").select("id, name")
        .eq("is_active", True).execute().data
    )
    by_name = {norm(f["name"]): f for f in foods}
    preds = []
    for i in top:
        f = by_name.get(norm(CLASSES[i]))
        if f:
            preds.append({"food_id": f["id"], "food": f["name"], "confidence": round(float(probs[i]), 5)})
    if not preds:
        raise HTTPException(404, "Makanan tidak dikenali")

    # Prediksi disimpan hanya untuk pengguna login (tamu tetap bisa memakai AI)
    prediction_id = None
    if user_id:
        row = supabase.table("food_predictions").insert({
            "user_id": user_id,
            "predicted_food_id": preds[0]["food_id"],
            "confidence": preds[0]["confidence"],
            "model_version": MODEL_VERSION,
        }).execute().data[0]
        prediction_id = row["id"]

    return {"prediction_id": prediction_id, "predictions": preds, "model_version": MODEL_VERSION}