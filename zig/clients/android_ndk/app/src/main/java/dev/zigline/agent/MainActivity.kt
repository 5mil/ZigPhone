package dev.zigline.agent

import android.app.Activity
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val status = TextView(this).apply {
            text = "Zigline Mobile Agent (${AndroidCallBridge.zigline_android_sample_rate()} Hz)"
            textSize = 18f
            setPadding(48, 64, 48, 32)
        }

        val muteBtn = Button(this).apply {
            text = "Toggle Mute"
            minHeight = 144 // >= 48dp touch target
            setOnClickListener {
                val muted = AndroidCallBridge.zigline_android_toggle_mute()
                text = if (muted) "Muted (Tap to Unmute)" else "Toggle Mute"
            }
        }

        val holdBtn = Button(this).apply {
            text = "Toggle Hold"
            minHeight = 144
            setOnClickListener {
                val hold = AndroidCallBridge.zigline_android_toggle_hold()
                text = if (hold) "On Hold (Tap to Resume)" else "Toggle Hold"
            }
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(status)
            addView(muteBtn)
            addView(holdBtn)
        }
        setContentView(root)
    }
}
