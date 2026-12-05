"""Notifikasi Telegram (opsional).

Di Vercel (serverless) fungsi dibekukan begitu respons dikirim, jadi pesan Telegram dikirim
langsung (sinkron, timeout pendek) — bukan di thread latar belakang.
Dashboard mendapat alert baru lewat polling ke /api/alerts.
"""
import os
import urllib.parse
import urllib.request

import envloader  # noqa: F401

TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "").strip()


def telegram_enabled() -> bool:
    return bool(TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID)


def _send_telegram(text: str):
    try:
        url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
        body = urllib.parse.urlencode(
            {"chat_id": TELEGRAM_CHAT_ID, "text": text, "parse_mode": "HTML"}
        ).encode()
        urllib.request.urlopen(urllib.request.Request(url, data=body), timeout=5).read()
    except Exception as e:  # notifikasi gagal tidak boleh menjatuhkan server
        print(f"[telegram] gagal mengirim: {e}")


EMOJI = {"NORMAL": "🟢", "WASPADA": "🟡", "SIAGA": "🟠", "AWAS": "🔴"}


def notify(alert: dict):
    """Kirim alert ke Telegram (jika dikonfigurasi)."""
    if telegram_enabled():
        icon = EMOJI.get(alert.get("status"), "⚠️")
        _send_telegram(f"{icon} <b>Flood Monitor – {alert['device_id']}</b>\n{alert['message']}")
