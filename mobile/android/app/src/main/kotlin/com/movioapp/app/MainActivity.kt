package com.movioapp.app

import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    // flutter_nfc_kit reports whether NFC hardware exists and is switched on,
    // but NOT whether the phone can *emulate* a card (HCE) — that's a separate
    // Android system feature (android.hardware.nfc.hce), and no method in the
    // plugin exposes it. This small channel surfaces the two Android-only bits
    // the Dart side needs for PSD-104:
    //   hasHce          -> PackageManager.FEATURE_NFC_HOST_CARD_EMULATION
    //   openNfcSettings -> jump straight to the system NFC toggle
    // and the phone's boarding token for MovioHceService (see PhoneTokenStore):
    //   setPhoneToken {token} / clearPhoneToken / phoneTokenHint (last 8 chars or null)
    private val nfcChannel = "movio/nfc"

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, nfcChannel)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "hasHce" -> result.success(
                        packageManager.hasSystemFeature(
                            PackageManager.FEATURE_NFC_HOST_CARD_EMULATION
                        )
                    )
                    "openNfcSettings" -> {
                        // Some no-NFC devices don't ship this settings screen at
                        // all — report failure instead of crashing the app.
                        try {
                            startActivity(Intent(Settings.ACTION_NFC_SETTINGS))
                            result.success(true)
                        } catch (e: Exception) {
                            result.success(false)
                        }
                    }
                    "setPhoneToken" -> {
                        val token = call.argument<String>("token")
                        // Same shape the backend issues: P + 32 uppercase hex.
                        if (token == null || !Regex("^P[0-9A-F]{32}$").matches(token)) {
                            result.error("bad_token", "Not a MovIO phone token", null)
                        } else {
                            PhoneTokenStore.save(this, token)
                            result.success(true)
                        }
                    }
                    "clearPhoneToken" -> {
                        PhoneTokenStore.clear(this)
                        result.success(true)
                    }
                    "phoneTokenHint" -> result.success(PhoneTokenStore.read(this)?.takeLast(8))
                    else -> result.notImplemented()
                }
            }
    }
}
