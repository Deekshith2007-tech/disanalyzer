package com.disanalyzer

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.disanalyzer.firebase.MyFirebaseMessagingService
import com.google.firebase.messaging.FirebaseMessaging

class MainActivity : AppCompatActivity() {

    private lateinit var btnRequestUsageStats: Button
    private lateinit var btnRequestAccessibility: Button
    private lateinit var btnRequestOverlay: Button
    private lateinit var btnRegisterFCM: Button
    private lateinit var tvStatus: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        btnRequestUsageStats = findViewById(R.id.btn_request_usage_stats)
        btnRequestAccessibility = findViewById(R.id.btn_request_accessibility)
        btnRequestOverlay = findViewById(R.id.btn_request_overlay)
        btnRegisterFCM = findViewById(R.id.btn_register_fcm)
        tvStatus = findViewById(R.id.tv_status)

        btnRequestUsageStats.setOnClickListener { requestUsageStats() }
        btnRequestAccessibility.setOnClickListener { requestAccessibility() }
        btnRequestOverlay.setOnClickListener { requestOverlay() }
        btnRegisterFCM.setOnClickListener { registerFCM() }

        updateStatus()
    }

    override fun onResume() {
        super.onResume()
        updateStatus()
    }

    private fun updateStatus() {
        val usage = hasUsageStats()
        val acc = hasAccessibility()
        val overlay = canDrawOverlays()
        tvStatus.text = "Usage Stats: ${if (usage) "Granted" else "Needed"}\n" +
                "Accessibility: ${if (acc) "Granted" else "Needed"}\n" +
                "Overlay: ${if (overlay) "Granted" else "Needed"}"
    }

    private fun hasUsageStats(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as android.app.AppOpsManager
            return appOps.checkOpNoThrow(android.app.AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(), packageName) == android.app.AppOpsManager.MODE_ALLOWED
        }
        return true
    }

    private fun hasAccessibility(): Boolean {
        val manager = context.getSystemService(Context.ACCESSIBILITY_SERVICE) as android.view.accessibility.AccessibilityManager
        return manager.isEnabled && manager.isAccessibilityServiceEnabled(
            ComponentName(context, AccessibilityEnforcementService::class.java))
    }

    private fun canDrawOverlays(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return Settings.canDrawOverlays(this)
        }
        return true
    }

    private fun requestUsageStats() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
            startActivity(intent)
        }
    }

    private fun requestAccessibility() {
        val intent = Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
        startActivity(intent)
    }

    private fun requestOverlay() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName"))
            startActivity(intent)
        }
    }

    private fun registerFCM() {
        FirebaseMessaging.getInstance().getToken().addOnSuccessListener { token ->
            Toast.makeText(this, "FCM Token: $token", Toast.LENGTH_LONG).show()
            // Send token to backend
            ApiClient.sendDeviceToken(token)
        }
    }

    companion object {
        val context: Context
            get() = MainActivity.instance.applicationContext
        private var instance: MainActivity? = null

        init {
            instance = this@MainActivity
        }
    }
}
