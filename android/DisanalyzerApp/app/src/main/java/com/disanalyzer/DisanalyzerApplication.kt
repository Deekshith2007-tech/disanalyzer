package com.disanalyzer

import android.app.Application
import android.content.Context

class DisanalyzerApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        com.disanalyzer.ApiClient.AppContextHolder.context = applicationContext
    }
}
