package dev.zigline.agent

object AndroidCallBridge {
    init {
        System.loadLibrary("main")
    }

    external fun zigline_android_toggle_mute(): Boolean
    external fun zigline_android_toggle_hold(): Boolean
    external fun zigline_android_sample_rate(): Int
    external fun zigline_android_cycle_state(): Int
    external fun zigline_android_route_dtmf(digit: Byte): Int

    const val NOTIFICATION_CHANNEL_ID = "zigline_active_call"
}
