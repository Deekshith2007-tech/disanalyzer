package com.disanalyzer

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.view.accessibility.AccessibilityEvent
import android.widget.Toast

/**
 * AccessibilityEnforcementService - Detects app switches in real time and
 * can trigger immediate enforcement when a forbidden app comes to foreground
 * during an active study block.
 */
class AccessibilityEnforcementService : AccessibilityService() {

    override fun onServiceConnected() {
        super.onServiceConnected()
        val info = serviceInfo
        info.eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED or
            AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED
        info.feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC
        info.notificationTimeout = 100
        serviceInfo = info
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val packageName = event?.packageName?.toString()
        if (packageName == null || packageName == "com.disanalyzer") return

        // Report distraction app switch to enforcement service / backend
        EnforcementService.reportDistractionApp(packageName)
    }

    override fun onInterrupt() {}
}
