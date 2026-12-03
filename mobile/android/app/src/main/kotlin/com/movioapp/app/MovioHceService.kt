package com.movioapp.app

import android.nfc.cardemulation.HostApduService
import android.os.Bundle

// Lets this phone act as a MovIO card (Android Host Card Emulation).
//
// How a tap works:
//  1. TapTrace finds the phone and sends a SELECT for MovIO's application ID (AID).
//     Android routes it here because res/xml/apduservice.xml registers that AID.
//  2. We answer with this phone's token followed by 90 00 ("OK").
//  3. TapTrace sends the token to the backend in place of a card UID.
//
// The phone's own NFC UID can't be used: Android makes up a new one for every tap.
// Messages to and from a card are called APDUs; the bytes below follow ISO 7816-4.
class MovioHceService : HostApduService() {

    companion object {
        // F0 = a private ("proprietary") AID, then "MOVIO" in ASCII. TapTrace must send
        // exactly these bytes; keep in step with apduservice.xml and the firmware.
        val AID = byteArrayOf(0xF0.toByte(), 0x4D, 0x4F, 0x56, 0x49, 0x4F)

        private val OK = byteArrayOf(0x90.toByte(), 0x00)
        // App installed, phone not linked. Deliberately NOT 6A 82: Android itself answers
        // 6A 82 when no app on the phone has MovIO's AID, and the reader must tell
        // "MovIO user who hasn't linked" (ask them to link) from "not a MovIO phone".
        private val NOT_LINKED = byteArrayOf(0x69, 0x85.toByte()) // conditions not satisfied
        private val NOT_SUPPORTED = byteArrayOf(0x6D, 0x00) // any other command
    }

    override fun processCommandApdu(commandApdu: ByteArray, extras: Bundle?): ByteArray {
        if (!isSelectMovio(commandApdu)) return NOT_SUPPORTED
        val token = PhoneTokenStore.read(this) ?: return NOT_LINKED
        return token.toByteArray(Charsets.US_ASCII) + OK
    }

    // SELECT by name: CLA 00, INS A4, P1 04, P2 00, Lc = AID length, then the AID
    // (an Le byte may follow).
    private fun isSelectMovio(apdu: ByteArray): Boolean {
        if (apdu.size < 5 + AID.size) return false
        if (apdu[0] != 0x00.toByte() || apdu[1] != 0xA4.toByte() ||
            apdu[2] != 0x04.toByte() || apdu[3] != 0x00.toByte()) return false
        if ((apdu[4].toInt() and 0xFF) != AID.size) return false // Lc, read as unsigned
        return apdu.copyOfRange(5, 5 + AID.size).contentEquals(AID)
    }

    // Called when the phone leaves the reader or the reader selects another app.
    // Nothing to clean up: each tap is one SELECT and one answer.
    override fun onDeactivated(reason: Int) {}
}
