package com.disanalyzer

import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Window
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView
import androidx.core.app.ActivityCompat

/**
 * LockActivity - Full-screen lock shown during a temporary hard block.
 * Cannot be backed out of easily. Shows time remaining until block ends.
 */
class LockActivity : Activity() {

    private lateinit var tvTitle: TextView
    private lateinit var tvMessage: TextView
    private lateinit var tvTimer: TextView
    private lateinit var btnRequestRelease: Button

    private var blockEndTime: Long = 0
    private var handler: Handler = Handler(Looper.getMainLooper())
    private var updateRunnable: Runnable? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Keep on top / lock screen
        window.addFlags(
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
            WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
            WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
        )

        requestWindowFeature(Window.FEATURE_NO_TITLE)
        setContentView(R.layout.activity_lock)

        tvTitle = findViewById(R.id.tv_lock_title)
        tvMessage = findViewById(R.id.tv_lock_message)
        tvTimer = findViewById(R.id.tv_lock_timer)
        btnRequestRelease = findViewById(R.id.btn_request_release)

        val blockId = intent.getStringExtra("block_id")
        val message = intent.getStringExtra("message") ?: getString(R.string.lock_message)
        tvTitle.text = getString(R.string.lock_title)
        tvMessage.text = message

        btnRequestRelease.setOnClickListener {
            // Request guardian override - notify backend
            ApiClient.post("${ApiClient.BASE_URL}/api/study-blocks/webhook/distraction-event",
                mapOf("blockId" to blockId, "eventType" to "GUARDIAN_REQUEST_RELEASE"))
            btnRequestRelease.text = "Request sent to guardian"
            btnRequestRelease.isEnabled = false
        }

        // Try to get end time from intent or default to +1 hour
        blockEndTime = System.currentTimeMillis() + (60 * 60 * 1000)
        startTimer()
    }

    private fun startTimer() {
        updateRunnable = object : Runnable {
            override fun run() {
                val remaining = blockEndTime - System.currentTimeMillis()
                if (remaining <= 0) {
                    tvTimer.text = "Block released"
                    handler.postDelayed({ finish() }, 1000)
                } else {
                    val mins = (remaining / (1000 * 60)) % 60
                    val secs = (remaining / 1000) % 60
                    tvTimer.text = "Released in: %02d:%02d".format(mins, secs)
                    handler.postDelayed(this, 1000)
                }
            }
        }
        handler.post(updateRunnable)
    }

    override fun onBackPressed() {
        // Override back press - user cannot exit lock easily
        // Do nothing or show toast
    }

    override fun onUserLeaveHint() {
        // Prevent going home
        moveTaskToBack(false)
    }

    override fun onDestroy() {
        handler.removeCallbacks(updateRunnable)
        super.onDestroy()
    }
}
