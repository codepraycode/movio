package com.movioapp.app

import android.content.Context

// Where this phone keeps its boarding token (from POST /users/me/phone).
//
// Why not flutter_secure_storage: Android starts MovioHceService on its own when the
// phone touches a reader, often with the app closed, so the token must be readable from
// plain Kotlin without Flutter running. App-private SharedPreferences are only readable
// by this app (Android's per-app sandbox). The token is no more secret than a card UID,
// which any reader can read off the card.
object PhoneTokenStore {
    private const val PREFS = "movio_hce"
    private const val KEY_TOKEN = "token"

    fun read(context: Context): String? =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TOKEN, null)

    fun save(context: Context, token: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_TOKEN, token).apply()
    }

    fun clear(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().remove(KEY_TOKEN).apply()
    }
}
